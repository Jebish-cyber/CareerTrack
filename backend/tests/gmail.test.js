import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import Application from '../src/models/Application.js';
import GmailAccessRequest from '../src/models/GmailAccessRequest.js';
import GmailConnection from '../src/models/GmailConnection.js';
import {
  GMAIL_READONLY_SCOPE,
  setGmailFetchImplementation,
} from '../src/services/gmailService.js';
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

describe('Gmail OAuth, Classification, Sync, Duplicate Protection & Isolation', () => {
  let ctx;
  let userA;
  let userB;
  let userAId;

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

    const regA = await ctx.registerTestUser(userA, { name: 'Gmail User A' });
    await ctx.registerTestUser(userB, { name: 'Gmail User B' });
    userAId = regA.res.data.user.id;
  });

  after(async () => {
    setGmailFetchImplementation(null);
    process.env.GOOGLE_CLIENT_ID = prevGoogleClientId;
    process.env.GOOGLE_CLIENT_SECRET = prevGoogleClientSecret;
    process.env.GOOGLE_REDIRECT_URI = prevGoogleRedirectUri;
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = prevEncKey;
    await ctx.cleanup();
  });

  it('initiates OAuth with gmail.readonly only, validates single-use CSRF state, encrypts refresh token, and connects Gmail', async () => {
    const anon = new CookieClient(ctx.baseUrl);
    assert.equal((await anon.request('GET', '/gmail/auth')).status, 401);

    // Without administrator approval, initiating Gmail OAuth must be blocked
    assert.equal((await userA.request('GET', '/gmail/auth')).status, 403);

    await GmailAccessRequest.create({
      userId: userAId,
      email: 'alice.candidate@gmail.com',
      status: 'APPROVED',
      requestedAt: new Date(),
      reviewedAt: new Date(),
    });

    const authRes = await userA.request('GET', '/gmail/auth');
    assert.equal(authRes.status, 200);
    const parsedUrl = new URL(authRes.data.authUrl);
    assert.equal(parsedUrl.searchParams.get('scope'), GMAIL_READONLY_SCOPE);
    assert.equal(parsedUrl.searchParams.get('scope').includes('gmail.send'), false);
    assert.equal(parsedUrl.searchParams.get('access_type'), 'offline');
    const state = parsedUrl.searchParams.get('state');
    assert.ok(state);

    // Invalid state must fail
    const badCb = await userA.request(
      'GET',
      '/gmail/callback?code=authcode&state=invalid_state_value&format=json'
    );
    assert.equal(badCb.status, 400);

    // Mock Google token + Gmail profile endpoints
    setGmailFetchImplementation(async (url) => {
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'mock-access-token-1',
            refresh_token: 'mock-refresh-token-secret',
            expires_in: 3600,
            scope: GMAIL_READONLY_SCOPE,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/profile')) {
        return new Response(
          JSON.stringify({ emailAddress: 'alice.candidate@gmail.com' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const cbRes = await userA.request(
      'GET',
      `/gmail/callback?code=valid-code-123&state=${encodeURIComponent(state)}&format=json`
    );
    assert.equal(cbRes.status, 200);
    assert.equal(cbRes.data.connection.gmailEmail, 'alice.candidate@gmail.com');
    assert.equal(cbRes.data.connection.encryptedRefreshToken, undefined);

    // Verify refresh token is encrypted at rest in DB (not plaintext)
    const dbConn = await GmailConnection.findOne({ user: userAId }).select(
      '+encryptedRefreshToken +encryptedAccessToken'
    );
    assert.ok(dbConn.encryptedRefreshToken);
    assert.equal(dbConn.encryptedRefreshToken.includes('mock-refresh-token-secret'), false);

    // Reusing the same OAuth state must fail (single-use CSRF protection)
    const reuseCb = await userA.request(
      'GET',
      `/gmail/callback?code=valid-code-123&state=${encodeURIComponent(state)}&format=json`
    );
    assert.equal(reuseCb.status, 400);

    // Status exposes only safe fields
    const statusRes = await userA.request('GET', '/gmail/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.connected, true);
    assert.equal(statusRes.data.gmailEmail, 'alice.candidate@gmail.com');
  });

  it('syncs and classifies emails accurately, prevents duplicate saves/confirmations, and enforces user isolation', async () => {
    const messagesMap = new Map([
      [
        'msg-confirm-1',
        buildGmailMessage({
          id: 'msg-confirm-1',
          threadId: 'thread-stripe-1',
          subject: 'Thank you for applying for Backend Engineer at Stripe',
          from: 'Stripe Recruiting <no-reply@stripe.com>',
          date: 'Fri, 11 Dec 2026 10:00:00 GMT',
          snippet: 'Thank you for applying for Backend Engineer at Stripe. Your application has been received.',
          bodyText: 'Thank you for applying for Backend Engineer at Stripe. Our team will review your resume.',
        }),
      ],
      [
        'msg-interview-1',
        buildGmailMessage({
          id: 'msg-interview-1',
          threadId: 'thread-stripe-1', // Same thread as confirmation to test thread-level duplicate safeguard later
          subject: 'Interview invitation: Backend Engineer at Stripe',
          from: 'Stripe Recruiting <no-reply@stripe.com>',
          date: 'Sat, 12 Dec 2026 14:00:00 GMT',
          snippet: 'We would love to invite you to interview for Backend Engineer at Stripe.',
          bodyText: 'Please share your interview availability for a technical interview.',
        }),
      ],
      [
        'msg-rejection-1',
        buildGmailMessage({
          id: 'msg-rejection-1',
          threadId: 'thread-other-2',
          subject: 'Update on your application at Acme',
          from: 'Acme Talent <jobs@acme.com>',
          date: 'Sat, 12 Dec 2026 16:00:00 GMT',
          snippet: 'Thank you for applying. Unfortunately we will not be moving forward.',
          bodyText: 'Unfortunately we have decided not to proceed with other candidates.',
        }),
      ],
      [
        'msg-alert-1',
        buildGmailMessage({
          id: 'msg-alert-1',
          threadId: 'thread-alert-3',
          subject: 'Job alert: 12 new software application jobs for you',
          from: 'LinkedIn Jobs <jobs-noreply@linkedin.com>',
          date: 'Sat, 12 Dec 2026 18:00:00 GMT',
          snippet: 'Recommended jobs matching your profile. Mobile application roles.',
          bodyText: 'Daily job alert for software application roles.',
        }),
      ],
      [
        'msg-linkedin-richpanel',
        buildGmailMessage({
          id: 'msg-linkedin-richpanel',
          threadId: 'thread-richpanel-4',
          subject: 'Jebish, your application was sent to Richpanel',
          from: 'LinkedIn <jobs-noreply@linkedin.com>',
          date: 'Sat, 12 Dec 2026 11:00:00 GMT',
          snippet: 'Your application was sent to Richpanel',
          bodyText: 'Your application was sent to Richpanel.',
        }),
      ],
    ]);

    let detailFetchCount = 0;
    setGmailFetchImplementation(async (url) => {
      if (url.includes('/users/me/messages?')) {
        return new Response(
          JSON.stringify({
            messages: Array.from(messagesMap.keys()).map((id) => ({ id, threadId: messagesMap.get(id).threadId })),
            nextPageToken: 'next-page-abc',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      for (const [id, payload] of messagesMap.entries()) {
        if (url.includes(`/users/me/messages/${id}`)) {
          detailFetchCount += 1;
          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    // First sync
    const sync1 = await userA.request('POST', '/gmail/sync', { maxResults: 20 });
    assert.equal(sync1.status, 200);
    assert.equal(sync1.data.summary.newlyDetected, 5);
    assert.equal(sync1.data.summary.potentialApplications, 2);
    assert.equal(sync1.data.summary.otherRecruitment, 3);
    assert.equal(sync1.data.summary.nextPageToken, 'next-page-abc');
    assert.equal(detailFetchCount, 5);

    // No Application should have been auto-created without user confirmation
    assert.equal(await Application.countDocuments({ user: userAId }), 0);

    // Second sync should skip already-processed message IDs
    const sync2 = await userA.request('POST', '/gmail/sync', {});
    assert.equal(sync2.status, 200);
    assert.equal(sync2.data.summary.newlyDetected, 0);
    assert.equal(sync2.data.summary.skippedExisting, 5);
    assert.equal(detailFetchCount, 5);

    // Retrieve detected emails
    const detectedRes = await userA.request('GET', '/gmail/detected?reviewStatus=pending');
    assert.equal(detectedRes.status, 200);
    assert.equal(detectedRes.data.emails.length, 5);

    const confirmTarget = detectedRes.data.emails.find(
      (e) => e.gmailMessageId === 'msg-confirm-1'
    );
    const richpanelTarget = detectedRes.data.emails.find(
      (e) => e.gmailMessageId === 'msg-linkedin-richpanel'
    );
    const interviewTarget = detectedRes.data.emails.find(
      (e) => e.gmailMessageId === 'msg-interview-1'
    );
    const rejectionTarget = detectedRes.data.emails.find(
      (e) => e.gmailMessageId === 'msg-rejection-1'
    );
    assert.equal(confirmTarget.classification, 'application_confirmation');
    assert.equal(confirmTarget.companyName, 'Stripe');
    assert.equal(confirmTarget.jobTitle, 'Backend Engineer');
    assert.equal(richpanelTarget.classification, 'application_confirmation');
    assert.equal(richpanelTarget.companyName, 'Richpanel');
    assert.equal(richpanelTarget.jobTitle, '');
    assert.equal(richpanelTarget.confidence, 'medium');
    assert.equal(interviewTarget.classification, 'interview_invitation');
    assert.equal(rejectionTarget.classification, 'rejection');

    // User B isolation checks
    const statusB = await userB.request('GET', '/gmail/status');
    assert.equal(statusB.data.connected, false);
    const detectedB = await userB.request('GET', '/gmail/detected');
    assert.equal(detectedB.data.emails.length, 0);
    assert.equal(
      (await userB.request('POST', `/gmail/detected/${confirmTarget._id}/confirm`, {})).status,
      404
    );
    assert.equal(
      (await userB.request('POST', `/gmail/detected/${confirmTarget._id}/ignore`, {})).status,
      404
    );

    // Non-confirmation email (interview/rejection) cannot be confirmed as a new application
    assert.equal(
      (await userA.request('POST', `/gmail/detected/${interviewTarget._id}/confirm`, {})).status,
      400
    );

    // Confirm detected application with edited title
    const confirmRes = await userA.request(
      'POST',
      `/gmail/detected/${confirmTarget._id}/confirm`,
      {
        companyName: 'Stripe',
        jobTitle: 'Senior Backend Engineer',
        applicationDate: '2026-12-11',
      }
    );
    assert.equal(confirmRes.status, 201);
    assert.equal(confirmRes.data.application.status, 'Applied');
    assert.equal(confirmRes.data.application.source, 'gmail');
    assert.equal(confirmRes.data.application.jobTitle, 'Senior Backend Engineer');

    // Re-confirming same detected email fails with 409
    assert.equal(
      (await userA.request('POST', `/gmail/detected/${confirmTarget._id}/confirm`, {})).status,
      409
    );

    // LinkedIn Richpanel confirmation requires user-provided jobTitle when missing, then saves cleanly
    assert.equal(
      (await userA.request('POST', `/gmail/detected/${richpanelTarget._id}/confirm`, {})).status,
      400
    );
    const richpanelConfirmRes = await userA.request(
      'POST',
      `/gmail/detected/${richpanelTarget._id}/confirm`,
      {
        jobTitle: 'Full Stack Developer',
      }
    );
    assert.equal(richpanelConfirmRes.status, 201);
    assert.equal(richpanelConfirmRes.data.application.companyName, 'Richpanel');
    assert.equal(richpanelConfirmRes.data.application.jobTitle, 'Full Stack Developer');
    assert.equal(richpanelConfirmRes.data.application.source, 'gmail');

    // Ignore rejection notice
    const ignoreRes = await userA.request(
      'POST',
      `/gmail/detected/${rejectionTarget._id}/ignore`,
      {}
    );
    assert.equal(ignoreRes.status, 200);
    assert.equal(ignoreRes.data.detectedEmail.reviewStatus, 'ignored');
  });

  it('handles quota errors (429), token refresh, revoked OAuth tokens, and secure disconnect', async () => {
    // 1. Simulate Gmail API 429 quota error
    setGmailFetchImplementation(async () =>
      new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const quotaRes = await userA.request('POST', '/gmail/sync', {});
    assert.equal(quotaRes.status, 429);

    // 2. Force expired access token -> automatic refresh succeeds
    await GmailConnection.updateOne(
      { user: userAId },
      { $set: { accessTokenExpiresAt: new Date(0) } }
    );
    let refreshed = false;
    setGmailFetchImplementation(async (url) => {
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        refreshed = true;
        return new Response(
          JSON.stringify({ access_token: 'refreshed-access-token', expires_in: 3600 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/users/me/messages?')) {
        return new Response(JSON.stringify({ messages: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    const refreshSync = await userA.request('POST', '/gmail/sync', {});
    assert.equal(refreshSync.status, 200);
    assert.equal(refreshed, true);

    // 3. Simulate revoked Google refresh token (invalid_grant)
    await GmailConnection.updateOne(
      { user: userAId },
      { $set: { accessTokenExpiresAt: new Date(0) } }
    );
    setGmailFetchImplementation(async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const revokedSync = await userA.request('POST', '/gmail/sync', {});
    assert.equal(revokedSync.status, 401);
    const afterRevokeStatus = await userA.request('GET', '/gmail/status');
    assert.equal(afterRevokeStatus.data.connected, false);
    assert.equal(afterRevokeStatus.data.status, 'revoked');

    // 4. Disconnect revokes token and removes connection
    let revokeCalled = false;
    setGmailFetchImplementation(async (url) => {
      if (url.startsWith('https://oauth2.googleapis.com/revoke')) {
        revokeCalled = true;
        return new Response('', { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    const disconnectRes = await userA.request('DELETE', '/gmail/disconnect');
    assert.equal(disconnectRes.status, 200);
    assert.equal(revokeCalled, true);

    const finalStatus = await userA.request('GET', '/gmail/status');
    assert.equal(finalStatus.data.connected, false);
    assert.equal(finalStatus.data.status, 'disconnected');
  });
});
