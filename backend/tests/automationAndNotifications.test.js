import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import Application from '../src/models/Application.js';
import AutomationLog from '../src/models/AutomationLog.js';
import AutomationSettings from '../src/models/AutomationSettings.js';
import DetectedEmail from '../src/models/DetectedEmail.js';
import GmailConnection from '../src/models/GmailConnection.js';
import Notification from '../src/models/Notification.js';
import Reminder from '../src/models/Reminder.js';
import { runAutomationTick } from '../src/services/automationScheduler.js';
import {
  acquireAutomationLock,
  releaseAutomationLock,
} from '../src/services/automationService.js';
import {
  GMAIL_READONLY_SCOPE,
  setGmailFetchImplementation,
} from '../src/services/gmailService.js';
import { encryptToken } from '../src/utils/tokenCrypto.js';
import { CookieClient, startTestServer } from './helpers/testServer.js';

const encodeB64Url = (str) =>
  Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const buildGmailMessage = ({ id, threadId, subject, from, date, snippet, bodyText }) => ({
  id,
  threadId,
  snippet,
  payload: {
    headers: [
      { name: 'Subject', value: subject },
      { name: 'From', value: from },
      { name: 'Date', value: date },
    ],
    mimeType: 'text/plain',
    body: { data: encodeB64Url(bodyText) },
  },
});

describe('Phase 10: Automation Settings, Scheduler, Multi-Gmail Auto-Sync, Reminders, Logs & Notifications', () => {
  let ctx;
  let userA;
  let userB;
  let userAId;
  let userBId;

  const prevGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  const prevGoogleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const prevGoogleRedirectUri = process.env.GOOGLE_REDIRECT_URI;
  const prevEncKey = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;

  before(async () => {
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/gmail/callback';
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    ctx = await startTestServer(app);
    userA = new CookieClient(ctx.baseUrl);
    userB = new CookieClient(ctx.baseUrl);

    const regA = await ctx.registerTestUser(userA, { name: 'Automation User A' });
    const regB = await ctx.registerTestUser(userB, { name: 'Automation User B' });
    userAId = regA.res.data.user.id;
    userBId = regB.res.data.user.id;
  });

  after(async () => {
    setGmailFetchImplementation(null);
    process.env.GOOGLE_CLIENT_ID = prevGoogleClientId;
    process.env.GOOGLE_CLIENT_SECRET = prevGoogleClientSecret;
    process.env.GOOGLE_REDIRECT_URI = prevGoogleRedirectUri;
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = prevEncKey;
    await ctx.cleanup();
  });

  it('validates, retrieves, and updates user-specific automation settings', async () => {
    const anon = new CookieClient(ctx.baseUrl);
    assert.equal((await anon.request('GET', '/automation/settings')).status, 401);

    const initialRes = await userA.request('GET', '/automation/settings');
    assert.equal(initialRes.status, 200);
    assert.equal(initialRes.data.settings.gmailAutoSyncEnabled, false);
    assert.equal(initialRes.data.settings.timezone, 'UTC');

    // Invalid timezone and interval rejected
    const invalidTz = await userA.request('PUT', '/automation/settings', {
      timezone: 'Invalid/Zone_XYZ',
    });
    assert.equal(invalidTz.status, 400);

    const invalidInterval = await userA.request('PUT', '/automation/settings', {
      gmailSyncIntervalMinutes: 7,
    });
    assert.equal(invalidInterval.status, 400);

    const updateRes = await userA.request('PUT', '/automation/settings', {
      gmailAutoSyncEnabled: true,
      gmailSyncIntervalMinutes: 30,
      interviewReminderEnabled: true,
      interviewReminderHoursBefore: 48,
      assessmentReminderEnabled: true,
      assessmentReminderHoursBefore: 24,
      followUpReminderEnabled: true,
      followUpIntervalDays: 7,
      includeRejectedOrOfferedFollowUp: false,
      timezone: 'Asia/Kolkata',
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.settings.gmailAutoSyncEnabled, true);
    assert.equal(updateRes.data.settings.gmailSyncIntervalMinutes, 30);
    assert.equal(updateRes.data.settings.interviewReminderHoursBefore, 48);
    assert.equal(updateRes.data.settings.timezone, 'Asia/Kolkata');

    // User B settings remain independent
    const userBSettings = await userB.request('GET', '/automation/settings');
    assert.equal(userBSettings.data.settings.gmailAutoSyncEnabled, false);
    assert.equal(userBSettings.data.settings.timezone, 'UTC');
  });

  it('runs scheduled multi-Gmail auto-sync, handles partial failures & retries safely, prevents duplicate jobs, and never auto-creates applications', async () => {
    const futureExpiry = new Date(Date.now() + 3600_000);
    const conn1 = await GmailConnection.create({
      user: userAId,
      gmailEmail: 'auto1@gmail.com',
      encryptedRefreshToken: encryptToken('auto-ref-1'),
      encryptedAccessToken: encryptToken('auto-acc-1'),
      accessTokenExpiresAt: futureExpiry,
      scope: GMAIL_READONLY_SCOPE,
      status: 'connected',
    });
    const conn2 = await GmailConnection.create({
      user: userAId,
      gmailEmail: 'auto2@gmail.com',
      encryptedRefreshToken: encryptToken('auto-ref-2'),
      encryptedAccessToken: encryptToken('auto-acc-2'),
      accessTokenExpiresAt: futureExpiry,
      scope: GMAIL_READONLY_SCOPE,
      status: 'connected',
    });

    const msgRichpanel = buildGmailMessage({
      id: 'auto-msg-1',
      threadId: 'auto-thr-1',
      subject: 'Jebish, your application was sent to Richpanel',
      from: 'LinkedIn <jobs-noreply@linkedin.com>',
      date: 'Fri, 11 Dec 2026 10:00:00 GMT',
      snippet: 'Your application was sent to Richpanel',
      bodyText: 'Your application was sent to Richpanel.',
    });

    let failConn2 = true;

    setGmailFetchImplementation(async (url, options = {}) => {
      const auth = options.headers?.Authorization || '';
      if (auth.includes('auto-acc-1')) {
        if (url.includes('/users/me/messages?')) {
          return new Response(
            JSON.stringify({ messages: [{ id: 'auto-msg-1' }], nextPageToken: '' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/users/me/messages/auto-msg-1')) {
          return new Response(JSON.stringify(msgRichpanel), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      if (auth.includes('auto-acc-2')) {
        if (failConn2) {
          return new Response(JSON.stringify({ error: { message: 'Temporary Gmail 503 error' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/users/me/messages?')) {
          return new Response(JSON.stringify({ messages: [], nextPageToken: '' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      throw new Error(`Unexpected URL/auth: ${url} (${auth})`);
    });

    // Verify DB lock prevents duplicate scheduler tick
    const heldOwner = await acquireAutomationLock('scheduler:tick', 30_000);
    assert.ok(heldOwner);
    const blockedTick = await runAutomationTick();
    assert.equal(blockedTick.skipped, true);
    assert.equal(blockedTick.reason, 'locked');
    await releaseAutomationLock('scheduler:tick', heldOwner);

    // Run scheduler tick -> conn1 succeeds, conn2 fails without stopping conn1
    const tick1 = await runAutomationTick();
    assert.equal(tick1.skipped, false);
    assert.equal(tick1.gmailUsersProcessed, 1);

    // Detected email created for review, Application NOT auto-created!
    assert.equal(await Application.countDocuments({ user: userAId }), 0);
    const detected = await DetectedEmail.find({ user: userAId });
    assert.equal(detected.length, 1);
    assert.equal(detected[0].classification, 'application_confirmation');
    assert.equal(detected[0].companyName, 'Richpanel');

    // Immediate second tick within 30m interval should NOT re-run Gmail sync
    const tick2 = await runAutomationTick();
    assert.equal(tick2.gmailUsersProcessed, 0);

    // Logs verify 1 success (auto1) and 1 retryable failure (auto2) with no tokens exposed
    const logsRes = await userA.request('GET', '/automation/logs?automationType=gmail_sync');
    assert.equal(logsRes.status, 200);
    assert.equal(logsRes.data.logs.length, 2);
    const failedLog = logsRes.data.logs.find((l) => l.status === 'failed');
    const successLog = logsRes.data.logs.find((l) => l.status === 'success');
    assert.equal(failedLog.gmailAccountEmail, 'auto2@gmail.com');
    assert.equal(failedLog.retryable, true);
    assert.equal(JSON.stringify(logsRes.data.logs).includes('auto-acc-'), false);
    assert.equal(JSON.stringify(logsRes.data.logs).includes('auto-ref-'), false);
    assert.equal(successLog.emailsProcessed, 1);
    assert.equal(successLog.newDetections, 1);

    // Notifications created for both new application confirmation and Gmail sync failure
    const notifsRes = await userA.request('GET', '/notifications');
    assert.equal(notifsRes.status, 200);
    assert.ok(
      notifsRes.data.notifications.some((n) => n.type === 'new_application_confirmation')
    );
    assert.ok(notifsRes.data.notifications.some((n) => n.type === 'gmail_sync_failure'));

    // User B cannot view or retry User A's logs or notifications
    assert.equal(
      (await userB.request('POST', `/automation/logs/${failedLog._id}/retry`, {})).status,
      404
    );
    assert.equal((await userB.request('GET', '/automation/logs')).data.logs.length, 0);
    assert.equal((await userB.request('GET', '/notifications')).data.notifications.length, 0);

    // Recover conn2 and safely retry the failed log
    failConn2 = false;
    const retryRes = await userA.request('POST', `/automation/logs/${failedLog._id}/retry`, {});
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.result.succeededCount, 1);

    const updatedOldLog = await AutomationLog.findById(failedLog._id);
    assert.equal(updatedOldLog.retryable, false);

    // Cleanup connections for clean subsequent test
    await GmailConnection.deleteMany({ user: userAId });
    await AutomationSettings.updateOne(
      { user: userAId },
      { $set: { gmailAutoSyncEnabled: false } }
    );
  });

  it('generates interview, assessment, and follow-up reminders, handles changed/cancelled dates, custom follow-ups, and notifications', async () => {
    const now = new Date('2026-12-13T14:00:00.000Z');
    const tomorrow = new Date('2026-12-14T10:00:00.000Z');
    const dayAfter = new Date('2026-12-15T10:00:00.000Z');
    const tenDaysAgo = new Date('2026-12-03T10:00:00.000Z');

    const interviewApp = await Application.create({
      user: userAId,
      companyName: 'Linear',
      jobTitle: 'Product Engineer',
      status: 'Interview',
      appliedDate: tenDaysAgo,
      interviewDate: tomorrow,
    });

    const assessmentApp = await Application.create({
      user: userAId,
      companyName: 'Cloudflare',
      jobTitle: 'Systems Engineer',
      status: 'Assessment',
      appliedDate: new Date('2026-12-12T10:00:00.000Z'),
      assessmentDate: tomorrow,
    });

    const staleApp = await Application.create({
      user: userAId,
      companyName: 'Stripe',
      jobTitle: 'Backend Engineer',
      status: 'Applied',
      appliedDate: tenDaysAgo,
    });

    const rejectedApp = await Application.create({
      user: userAId,
      companyName: 'Acme',
      jobTitle: 'Old Role',
      status: 'Rejected',
      appliedDate: tenDaysAgo,
    });

    // Run scheduler tick at simulated `now`
    const tickRes = await runAutomationTick({ now });
    assert.equal(tickRes.skipped, false);

    // Re-running tick at same `now` must NOT duplicate reminders or notifications
    await runAutomationTick({ now });

    const pendingRemindersRes = await userA.request('GET', '/automation/reminders?status=pending');
    assert.equal(pendingRemindersRes.status, 200);
    const rems = pendingRemindersRes.data.reminders;

    // Should have interview (Linear), assessment (Cloudflare), and auto-followup (Linear & Stripe, NOT Rejected Acme!)
    assert.ok(
      rems.some((r) => r.type === 'interview' && String(r.application._id) === String(interviewApp._id))
    );
    assert.ok(
      rems.some((r) => r.type === 'assessment' && String(r.application._id) === String(assessmentApp._id))
    );
    const stripeFollowup = rems.find(
      (r) => r.type === 'followup' && String(r.application._id) === String(staleApp._id)
    );
    assert.ok(stripeFollowup);
    assert.equal(
      rems.some((r) => r.type === 'followup' && String(r.application._id) === String(rejectedApp._id)),
      false
    );

    // Test changed & cancelled dates: move Linear interviewDate to dayAfter, clear Cloudflare assessmentDate
    await Application.updateOne(
      { _id: interviewApp._id },
      { $set: { interviewDate: dayAfter } }
    );
    await Application.updateOne(
      { _id: assessmentApp._id },
      { $set: { assessmentDate: null } }
    );

    await runAutomationTick({ now });

    const allReminders = await Reminder.find({ user: userAId });
    const oldLinearInterview = allReminders.find(
      (r) =>
        r.type === 'interview' &&
        String(r.application) === String(interviewApp._id) &&
        r.eventDate.toISOString().slice(0, 10) === '2026-12-14'
    );
    const newLinearInterview = allReminders.find(
      (r) =>
        r.type === 'interview' &&
        String(r.application) === String(interviewApp._id) &&
        r.eventDate.toISOString().slice(0, 10) === '2026-12-15'
    );
    const cancelledAssessment = allReminders.find(
      (r) => r.type === 'assessment' && String(r.application) === String(assessmentApp._id)
    );
    assert.equal(oldLinearInterview.status, 'cancelled');
    assert.equal(newLinearInterview.status, 'pending');
    assert.equal(cancelledAssessment.status, 'cancelled');

    // Create a custom follow-up reminder due immediately and verify notification + complete/dismiss
    const customRes = await userA.request('POST', '/automation/reminders', {
      applicationId: String(staleApp._id),
      dueAt: '2026-12-13',
      message: 'Reach out to hiring manager on LinkedIn',
    });
    assert.equal(customRes.status, 201);
    const customId = customRes.data.reminder._id;

    await runAutomationTick({ now });

    // Complete Stripe auto-followup, dismiss custom follow-up
    const completeRes = await userA.request(
      'POST',
      `/automation/reminders/${stripeFollowup._id}/complete`,
      {}
    );
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.data.reminder.status, 'completed');

    const dismissRes = await userA.request(
      'POST',
      `/automation/reminders/${customId}/dismiss`,
      {}
    );
    assert.equal(dismissRes.status, 200);
    assert.equal(dismissRes.data.reminder.status, 'dismissed');

    // User B isolation on reminders & notifications
    assert.equal(
      (await userB.request('POST', `/automation/reminders/${customId}/complete`, {})).status,
      404
    );
    assert.equal(
      (await userB.request('POST', '/automation/reminders', {
        applicationId: String(staleApp._id),
        dueAt: '2026-12-13',
      })).status,
      404
    );

    // Notification read/unread management & deduplication check
    const notifListRes = await userA.request('GET', '/notifications');
    assert.equal(notifListRes.status, 200);
    assert.ok(notifListRes.data.unreadCount > 0);
    const firstNotif = notifListRes.data.notifications[0];

    const markOneRes = await userA.request('PATCH', `/notifications/${firstNotif._id}/read`, {});
    assert.equal(markOneRes.status, 200);
    assert.equal(markOneRes.data.notification.isRead, true);

    const markAllRes = await userA.request('PATCH', '/notifications/read-all', {});
    assert.equal(markAllRes.status, 200);
    assert.equal(markAllRes.data.unreadCount, 0);

    // Ensure no duplicate notification keys exist per user
    const notifsDb = await Notification.find({ user: userAId });
    const dedupeSet = new Set(notifsDb.map((n) => n.dedupeKey));
    assert.equal(dedupeSet.size, notifsDb.length);

    // Suppress unused variable warning for userBId while confirming isolation
    assert.ok(userBId);
  });
});
