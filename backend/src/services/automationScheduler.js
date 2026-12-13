import mongoose from 'mongoose';
import Application from '../models/Application.js';
import AutomationSettings from '../models/AutomationSettings.js';
import Reminder from '../models/Reminder.js';
import {
  acquireAutomationLock,
  releaseAutomationLock,
  runAutomatedGmailSyncForUser,
  runReminderChecksForUser,
} from './automationService.js';
import { runWithConcurrency } from './gmailSyncService.js';

const DEFAULT_TICK_INTERVAL_MS = 60_000;
const USER_CONCURRENCY_LIMIT = 3;
const SCHEDULER_LOCK_KEY = 'scheduler:tick';

let intervalHandle = null;
let tickInFlight = false;

/**
 * Executes a single background automation pass across eligible users with DB-backed locking.
 */
export const runAutomationTick = async ({ now = new Date() } = {}) => {
  if (mongoose.connection.readyState !== 1) {
    return { skipped: true, reason: 'db_not_connected' };
  }

  if (tickInFlight) {
    return { skipped: true, reason: 'in_flight' };
  }

  tickInFlight = true;
  let lockOwner = null;

  try {
    lockOwner = await acquireAutomationLock(SCHEDULER_LOCK_KEY, 55_000);
    if (!lockOwner) {
      return { skipped: true, reason: 'locked' };
    }

    // 1. Due Gmail auto-syncs
    const autoSyncSettings = await AutomationSettings.find({ gmailAutoSyncEnabled: true });
    const dueSyncUsers = autoSyncSettings
      .filter((s) => {
        if (!s.lastGmailAutoSyncAt) return true;
        const intervalMs = (Number(s.gmailSyncIntervalMinutes) || 60) * 60_000;
        return now.getTime() - new Date(s.lastGmailAutoSyncAt).getTime() >= intervalMs;
      })
      .map((s) => s.user);

    const gmailSyncResults = await runWithConcurrency(
      dueSyncUsers,
      USER_CONCURRENCY_LIMIT,
      async (userId) => {
        try {
          return await runAutomatedGmailSyncForUser(userId, { trigger: 'scheduled', now });
        } catch (err) {
          return { skipped: false, error: err.message };
        }
      }
    );

    // 2. Reminder & follow-up checks for all users with apps, pending reminders, or enabled settings
    const [settingsUsers, appUsers, pendingReminderUsers] = await Promise.all([
      AutomationSettings.find({
        $or: [
          { interviewReminderEnabled: true },
          { assessmentReminderEnabled: true },
          { followUpReminderEnabled: true },
        ],
      }).distinct('user'),
      Application.distinct('user'),
      Reminder.find({ status: 'pending' }).distinct('user'),
    ]);

    const reminderUserIds = Array.from(
      new Set([...settingsUsers, ...appUsers, ...pendingReminderUsers].map((id) => String(id)))
    );

    const reminderResults = await runWithConcurrency(
      reminderUserIds,
      USER_CONCURRENCY_LIMIT,
      async (userId) => {
        try {
          return await runReminderChecksForUser(userId, { trigger: 'scheduled', now });
        } catch (err) {
          return { skipped: false, error: err.message };
        }
      }
    );

    return {
      skipped: false,
      gmailUsersProcessed: dueSyncUsers.length,
      reminderUsersProcessed: reminderUserIds.length,
      gmailSyncResults,
      reminderResults,
    };
  } finally {
    await releaseAutomationLock(SCHEDULER_LOCK_KEY, lockOwner);
    tickInFlight = false;
  }
};

export const startAutomationScheduler = ({
  intervalMs = Number(process.env.AUTOMATION_TICK_MS) || DEFAULT_TICK_INTERVAL_MS,
} = {}) => {
  if (intervalHandle) return;
  const safeInterval = Math.max(5_000, intervalMs);

  intervalHandle = setInterval(() => {
    runAutomationTick().catch((err) => {
      console.error(`Automation scheduler tick error: ${err.message}`);
    });
  }, safeInterval);

  if (typeof intervalHandle.unref === 'function') {
    intervalHandle.unref();
  }
};

export const stopAutomationScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};
