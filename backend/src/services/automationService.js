import crypto from 'node:crypto';
import Application from '../models/Application.js';
import AutomationLock from '../models/AutomationLock.js';
import AutomationLog from '../models/AutomationLog.js';
import AutomationSettings from '../models/AutomationSettings.js';
import GmailConnection from '../models/GmailConnection.js';
import Notification from '../models/Notification.js';
import Reminder from '../models/Reminder.js';
import AppError from '../utils/AppError.js';
import { getGoogleOAuthConfig } from './gmailService.js';
import {
  ensureGmailIndexes,
  runWithConcurrency,
  SYNC_CONCURRENCY_LIMIT,
  syncSingleConnection,
} from './gmailSyncService.js';

const LOCK_TTL_MS = 2 * 60 * 1000;

export const isValidTimezone = (tz) => {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
};

export const formatDateInTimezone = (date, timezone = 'UTC') => {
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: safeTz,
  }).format(new Date(date));
};

const getDayKeyInTimezone = (date, timezone = 'UTC') => {
  const safeTz = isValidTimezone(timezone) ? timezone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: safeTz,
  }).formatToParts(new Date(date));
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
};

const sanitizeErrorText = (err) =>
  String(err?.message || 'Automation execution failed.')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 500);

export const acquireAutomationLock = async (key, ttlMs = LOCK_TTL_MS) => {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + ttlMs);
  const expiresAt = new Date(now.getTime() + ttlMs + 60_000);
  const owner = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`;

  try {
    const doc = await AutomationLock.findOneAndUpdate(
      {
        key,
        $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: { $exists: false } }],
      },
      {
        $set: {
          key,
          owner,
          lockedUntil,
          expiresAt,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return doc && doc.owner === owner ? owner : null;
  } catch (err) {
    if (err?.code === 11000) {
      return null;
    }
    throw err;
  }
};

export const releaseAutomationLock = async (key, owner) => {
  if (!key || !owner) return;
  await AutomationLock.deleteOne({ key, owner });
};

export const getOrCreateAutomationSettings = async (userId) => {
  try {
    return await AutomationSettings.findOneAndUpdate(
      { user: userId },
      { $setOnInsert: { user: userId } },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    if (err?.code === 11000) {
      return AutomationSettings.findOne({ user: userId });
    }
    throw err;
  }
};

export const createNotificationSafely = async (payload) => {
  try {
    const notification = await Notification.create(payload);
    return { created: true, notification };
  } catch (err) {
    if (err?.code === 11000) {
      return { created: false, notification: null };
    }
    throw err;
  }
};

const createReminderSafely = async (payload) => {
  try {
    const reminder = await Reminder.create(payload);
    return { created: true, reminder };
  } catch (err) {
    if (err?.code === 11000) {
      const existing = await Reminder.findOne({
        user: payload.user,
        dedupeKey: payload.dedupeKey,
      });
      return { created: false, reminder: existing };
    }
    throw err;
  }
};

/**
 * Runs automated Gmail synchronization across all (or a target) Gmail connection for one user.
 */
export const runAutomatedGmailSyncForUser = async (
  userId,
  {
    trigger = 'scheduled',
    connectionId = null,
    retriedFromLog = null,
    now = new Date(),
  } = {}
) => {
  await ensureGmailIndexes();

  const lockKey = connectionId
    ? `user:${userId}:gmail_sync:${connectionId}`
    : `user:${userId}:gmail_sync`;
  const lockOwner = await acquireAutomationLock(lockKey, 180_000);

  if (!lockOwner) {
    return {
      skipped: true,
      reason: 'locked',
      totalAccounts: 0,
      succeededCount: 0,
      failedCount: 0,
      logs: [],
    };
  }

  try {
    const oauthConfig = getGoogleOAuthConfig();
    if (!oauthConfig.isConfigured) {
      return {
        skipped: true,
        reason: 'oauth_not_configured',
        totalAccounts: 0,
        succeededCount: 0,
        failedCount: 0,
        logs: [],
      };
    }

    const query = { user: userId };
    if (connectionId) {
      query._id = connectionId;
    }

    const connections = await GmailConnection.find(query).sort({ createdAt: 1 });
    if (connections.length === 0) {
      if (connectionId) {
        throw new AppError('Gmail connection not found for retry.', 404);
      }
      return {
        skipped: false,
        totalAccounts: 0,
        succeededCount: 0,
        failedCount: 0,
        logs: [],
      };
    }

    const settings = await getOrCreateAutomationSettings(userId);
    const dayKey = getDayKeyInTimezone(now, settings.timezone);

    const results = await runWithConcurrency(connections, SYNC_CONCURRENCY_LIMIT, async (conn) => {
      const startedAt = new Date();
      try {
        const { summary, newConfirmations } = await syncSingleConnection(
          conn._id,
          userId,
          oauthConfig,
          {
            pageToken: '',
            maxResults: 20,
            includeConfirmationDetails: true,
          }
        );

        let notificationsCreated = 0;
        for (const det of newConfirmations) {
          const title = 'New application confirmation detected';
          const company = det.companyName || 'Unknown company';
          const rolePart = det.jobTitle ? ` — ${det.jobTitle}` : '';
          const { created } = await createNotificationSafely({
            user: userId,
            type: 'new_application_confirmation',
            title,
            message: `${company}${rolePart} (${conn.gmailEmail})`.slice(0, 500),
            relatedDetectedEmail: det._id,
            relatedConnection: conn._id,
            link: '/gmail',
            dedupeKey: `confirm:${det._id}`,
          });
          if (created) notificationsCreated += 1;
        }

        const completedAt = new Date();
        const log = await AutomationLog.create({
          user: userId,
          automationType: 'gmail_sync',
          trigger,
          status: 'success',
          gmailConnection: conn._id,
          gmailAccountEmail: conn.gmailEmail,
          emailsProcessed: summary.fetched,
          newDetections: summary.newlyDetected,
          notificationsCreated,
          message: `Synced ${summary.fetched} email${summary.fetched === 1 ? '' : 's'} (${summary.newlyDetected} new) from ${conn.gmailEmail}.`,
          retryable: false,
          retriedFromLog,
          startedAt,
          completedAt,
          durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
        });

        return { status: 'success', summary, log };
      } catch (err) {
        const completedAt = new Date();
        const safeError = sanitizeErrorText(err);
        const isSkipped = err.code === 'SYNC_ALREADY_IN_PROGRESS';
        const retryable =
          !isSkipped && err.code !== 'GMAIL_TOKEN_REVOKED' && conn.status !== 'revoked';

        let notificationsCreated = 0;
        if (!isSkipped) {
          const { created } = await createNotificationSafely({
            user: userId,
            type: 'gmail_sync_failure',
            title: `Gmail sync failed (${conn.gmailEmail})`,
            message: safeError,
            relatedConnection: conn._id,
            link: '/gmail',
            dedupeKey: `sync_fail:${conn._id}:${dayKey}`,
          });
          if (created) notificationsCreated += 1;
        }

        const log = await AutomationLog.create({
          user: userId,
          automationType: 'gmail_sync',
          trigger,
          status: isSkipped ? 'skipped' : 'failed',
          gmailConnection: conn._id,
          gmailAccountEmail: conn.gmailEmail,
          emailsProcessed: 0,
          newDetections: 0,
          notificationsCreated,
          message: isSkipped
            ? `Skipped overlapping sync for ${conn.gmailEmail}.`
            : `Failed to sync ${conn.gmailEmail}.`,
          errorMessage: safeError,
          retryable,
          retriedFromLog,
          startedAt,
          completedAt,
          durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
        });

        return { status: isSkipped ? 'skipped' : 'failed', error: safeError, log };
      }
    });

    if (!connectionId) {
      await AutomationSettings.updateOne(
        { user: userId },
        { $set: { lastGmailAutoSyncAt: now } }
      );
    }

    const succeededCount = results.filter((r) => r.status === 'success').length;
    const failedCount = results.filter((r) => r.status === 'failed').length;

    return {
      skipped: false,
      totalAccounts: connections.length,
      succeededCount,
      failedCount,
      logs: results.map((r) => r.log),
    };
  } finally {
    await releaseAutomationLock(lockKey, lockOwner);
  }
};

/**
 * Evaluates interview, assessment, and application follow-up reminders for one user.
 */
export const runReminderChecksForUser = async (
  userId,
  { trigger = 'scheduled', now = new Date() } = {}
) => {
  const lockKey = `user:${userId}:reminders`;
  const lockOwner = await acquireAutomationLock(lockKey, 120_000);

  if (!lockOwner) {
    return {
      skipped: true,
      remindersCreated: 0,
      notificationsCreated: 0,
    };
  }

  const startedAt = new Date();
  try {
    const settings = await getOrCreateAutomationSettings(userId);
    const [applications, pendingAutoReminders, recentFollowups, pendingCustomFollowups] =
      await Promise.all([
        Application.find({ user: userId }),
        Reminder.find({ user: userId, source: 'auto', status: 'pending' }),
        Reminder.find({ user: userId, type: 'followup' }),
        Reminder.find({
          user: userId,
          type: 'followup',
          source: 'custom',
          status: 'pending',
          notifiedAt: null,
          dueAt: { $lte: now },
        }),
      ]);

    const appMap = new Map(applications.map((app) => [String(app._id), app]));

    // 1. Cancel stale interview/assessment/auto-followup reminders if dates changed/cleared or status transitioned
    for (const rem of pendingAutoReminders) {
      const app = appMap.get(String(rem.application));
      if (!app) {
        rem.status = 'cancelled';
        await rem.save();
        continue;
      }

      if (rem.type === 'interview') {
        const expected = app.interviewDate ? new Date(app.interviewDate).getTime() : null;
        const current = rem.eventDate ? new Date(rem.eventDate).getTime() : null;
        if (
          !settings.interviewReminderEnabled ||
          app.status === 'Rejected' ||
          expected === null ||
          expected !== current
        ) {
          rem.status = 'cancelled';
          await rem.save();
        }
      } else if (rem.type === 'assessment') {
        const expected = app.assessmentDate ? new Date(app.assessmentDate).getTime() : null;
        const current = rem.eventDate ? new Date(rem.eventDate).getTime() : null;
        if (
          !settings.assessmentReminderEnabled ||
          app.status === 'Rejected' ||
          expected === null ||
          expected !== current
        ) {
          rem.status = 'cancelled';
          await rem.save();
        }
      } else if (rem.type === 'followup') {
        if (
          !settings.followUpReminderEnabled ||
          (['Rejected', 'Offer'].includes(app.status) &&
            !settings.includeRejectedOrOfferedFollowUp)
        ) {
          rem.status = 'cancelled';
          await rem.save();
        }
      }
    }

    const startOfTodayUtc = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
    );

    let interviewRemindersCreated = 0;
    let interviewNotifsCreated = 0;
    let assessmentRemindersCreated = 0;
    let assessmentNotifsCreated = 0;
    let followupRemindersCreated = 0;
    let followupNotifsCreated = 0;

    // 2. Interview & Assessment reminders
    for (const app of applications) {
      if (app.status === 'Rejected') continue;

      if (settings.interviewReminderEnabled && app.interviewDate) {
        const eventDate = new Date(app.interviewDate);
        if (eventDate >= startOfTodayUtc) {
          const leadMs = settings.interviewReminderHoursBefore * 3600_000;
          const dueAt = new Date(eventDate.getTime() - leadMs);
          const dateKey = eventDate.toISOString().slice(0, 10);
          const formattedDate = formatDateInTimezone(eventDate, settings.timezone);
          const title = `Interview reminder: ${app.companyName} (${app.jobTitle})`;
          const message = `Upcoming interview on ${formattedDate} for ${app.jobTitle} at ${app.companyName}.`;

          const { created, reminder } = await createReminderSafely({
            user: userId,
            application: app._id,
            type: 'interview',
            source: 'auto',
            title: title.slice(0, 200),
            message: message.slice(0, 500),
            eventDate,
            dueAt,
            timezone: settings.timezone,
            status: 'pending',
            dedupeKey: `interview:${app._id}:${dateKey}`,
          });

          if (created) interviewRemindersCreated += 1;

          if (reminder && reminder.status === 'pending' && now >= dueAt && !reminder.notifiedAt) {
            const { created: notifCreated } = await createNotificationSafely({
              user: userId,
              type: 'upcoming_interview',
              title: title.slice(0, 200),
              message: message.slice(0, 500),
              relatedApplication: app._id,
              relatedReminder: reminder._id,
              link: `/applications/${app._id}`,
              dedupeKey: `notif:interview:${app._id}:${dateKey}`,
            });
            if (notifCreated) interviewNotifsCreated += 1;
            reminder.notifiedAt = now;
            await reminder.save();
          }
        }
      }

      if (settings.assessmentReminderEnabled && app.assessmentDate) {
        const eventDate = new Date(app.assessmentDate);
        if (eventDate >= startOfTodayUtc) {
          const leadMs = settings.assessmentReminderHoursBefore * 3600_000;
          const dueAt = new Date(eventDate.getTime() - leadMs);
          const dateKey = eventDate.toISOString().slice(0, 10);
          const formattedDate = formatDateInTimezone(eventDate, settings.timezone);
          const title = `Assessment reminder: ${app.companyName} (${app.jobTitle})`;
          const message = `Upcoming assessment on ${formattedDate} for ${app.jobTitle} at ${app.companyName}.`;

          const { created, reminder } = await createReminderSafely({
            user: userId,
            application: app._id,
            type: 'assessment',
            source: 'auto',
            title: title.slice(0, 200),
            message: message.slice(0, 500),
            eventDate,
            dueAt,
            timezone: settings.timezone,
            status: 'pending',
            dedupeKey: `assessment:${app._id}:${dateKey}`,
          });

          if (created) assessmentRemindersCreated += 1;

          if (reminder && reminder.status === 'pending' && now >= dueAt && !reminder.notifiedAt) {
            const { created: notifCreated } = await createNotificationSafely({
              user: userId,
              type: 'upcoming_assessment',
              title: title.slice(0, 200),
              message: message.slice(0, 500),
              relatedApplication: app._id,
              relatedReminder: reminder._id,
              link: `/applications/${app._id}`,
              dedupeKey: `notif:assessment:${app._id}:${dateKey}`,
            });
            if (notifCreated) assessmentNotifsCreated += 1;
            reminder.notifiedAt = now;
            await reminder.save();
          }
        }
      }
    }

    // 3. Automatic interval-based application follow-up reminders
    if (settings.followUpReminderEnabled) {
      const intervalMs = settings.followUpIntervalDays * 24 * 3600_000;
      const activityCutoff = new Date(now.getTime() - intervalMs);

      for (const app of applications) {
        if (
          ['Rejected', 'Offer'].includes(app.status) &&
          !settings.includeRejectedOrOfferedFollowUp
        ) {
          continue;
        }

        const wasEdited =
          app.updatedAt &&
          app.createdAt &&
          app.updatedAt.getTime() - app.createdAt.getTime() > 60_000;
        const lastActivity = wasEdited
          ? new Date(app.updatedAt)
          : app.appliedDate && new Date(app.appliedDate) < new Date(app.createdAt)
          ? new Date(app.appliedDate)
          : new Date(app.updatedAt || app.appliedDate);

        if (lastActivity > activityCutoff) continue;

        const hasActiveOrRecentFollowup = recentFollowups.some((rem) => {
          if (String(rem.application) !== String(app._id)) return false;
          if (rem.status === 'pending') return true;
          const actionDate = rem.completedAt || rem.dismissedAt;
          return actionDate && new Date(actionDate) > activityCutoff;
        });

        if (hasActiveOrRecentFollowup) continue;

        const dayKey = getDayKeyInTimezone(now, settings.timezone);
        const title = `Follow-up due: ${app.companyName} (${app.jobTitle})`;
        const message = `No status update in ${settings.followUpIntervalDays} days (current status: ${app.status}). Consider sending a polite follow-up.`;

        const { created, reminder } = await createReminderSafely({
          user: userId,
          application: app._id,
          type: 'followup',
          source: 'auto',
          title: title.slice(0, 200),
          message: message.slice(0, 500),
          eventDate: null,
          dueAt: now,
          timezone: settings.timezone,
          status: 'pending',
          dedupeKey: `auto-followup:${app._id}:${dayKey}`,
        });

        if (created) {
          followupRemindersCreated += 1;
          recentFollowups.push(reminder);
        }

        if (reminder && reminder.status === 'pending' && !reminder.notifiedAt) {
          const { created: notifCreated } = await createNotificationSafely({
            user: userId,
            type: 'followup_reminder',
            title: title.slice(0, 200),
            message: message.slice(0, 500),
            relatedApplication: app._id,
            relatedReminder: reminder._id,
            link: `/applications/${app._id}`,
            dedupeKey: `notif:followup:${reminder._id}`,
          });
          if (notifCreated) followupNotifsCreated += 1;
          reminder.notifiedAt = now;
          await reminder.save();
        }
      }
    }

    // 4. Trigger notifications for due custom follow-up reminders
    for (const customRem of pendingCustomFollowups) {
      const app = appMap.get(String(customRem.application));
      if (!app) {
        customRem.status = 'cancelled';
        await customRem.save();
        continue;
      }

      const { created: notifCreated } = await createNotificationSafely({
        user: userId,
        type: 'followup_reminder',
        title: customRem.title,
        message:
          customRem.message ||
          `Scheduled follow-up for ${app.jobTitle} at ${app.companyName}.`,
        relatedApplication: app._id,
        relatedReminder: customRem._id,
        link: `/applications/${app._id}`,
        dedupeKey: `notif:followup:${customRem._id}`,
      });
      if (notifCreated) followupNotifsCreated += 1;
      customRem.notifiedAt = now;
      await customRem.save();
    }

    const completedAt = new Date();
    const durationMs = Math.max(0, completedAt.getTime() - startedAt.getTime());

    const logIfActivity = async (type, remindersCount, notifsCount, label) => {
      if (remindersCount === 0 && notifsCount === 0 && trigger !== 'manual') return;
      await AutomationLog.create({
        user: userId,
        automationType: type,
        trigger,
        status: 'success',
        remindersCreated: remindersCount,
        notificationsCreated: notifsCount,
        message: `${label}: ${remindersCount} reminder${remindersCount === 1 ? '' : 's'} created, ${notifsCount} notification${notifsCount === 1 ? '' : 's'} sent.`,
        startedAt,
        completedAt,
        durationMs,
      });
    };

    await Promise.all([
      logIfActivity(
        'interview_reminder',
        interviewRemindersCreated,
        interviewNotifsCreated,
        'Interview reminder check'
      ),
      logIfActivity(
        'assessment_reminder',
        assessmentRemindersCreated,
        assessmentNotifsCreated,
        'Assessment reminder check'
      ),
      logIfActivity(
        'followup_reminder',
        followupRemindersCreated,
        followupNotifsCreated,
        'Follow-up reminder check'
      ),
    ]);

    return {
      skipped: false,
      remindersCreated:
        interviewRemindersCreated + assessmentRemindersCreated + followupRemindersCreated,
      notificationsCreated:
        interviewNotifsCreated + assessmentNotifsCreated + followupNotifsCreated,
    };
  } finally {
    await releaseAutomationLock(lockKey, lockOwner);
  }
};

/**
 * Executes a full automation cycle (Gmail sync + reminders) for a single user.
 */
export const runAutomationForUser = async (
  userId,
  { scope = 'all', trigger = 'manual', now = new Date() } = {}
) => {
  const result = {
    gmailSync: null,
    reminders: null,
  };

  if (scope === 'all' || scope === 'gmail') {
    result.gmailSync = await runAutomatedGmailSyncForUser(userId, { trigger, now });
  }
  if (scope === 'all' || scope === 'reminders') {
    result.reminders = await runReminderChecksForUser(userId, { trigger, now });
  }

  return result;
};
