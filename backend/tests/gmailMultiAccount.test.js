import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import Application from '../src/models/Application.js';
import DetectedEmail from '../src/models/DetectedEmail.js';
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

describe('Multiple Gmail Accounts Integration (OAuth, Sync, Isolation, Duplicate Protection & Disconnect)', () => {
  let ctx;
  let userA;
  let userB;
  let userAId;

  const prevGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  const prevGoogleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const prevGoogleRedirectUri = process.env.GOOGLE_REDIRECT_URI;
  const prevEncKey = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;

  const connectGoogleAccount = async (client, { email, code, accessToken, refreshToken, mode = 'connect', connectionId = '', userId = userAId }) => {
    if (mode !== 'reconnect') {
      await GmailAccessRequest.findOneAndUpdate(
        { userId, email: email.toLowerCase() },
        {
          $set: {
            userId,
            email: email.toLowerCase(),
            status: 'APPROVED',
            requestedAt: new Date(),
            reviewedAt: new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    }
    const query = new URLSearchParams({ mode });
    if (connectionId) query.set('connectionId', connectionId);
    if (mode !== 'reconnect') query.set('email', email.toLowerCase());
    const authRes = await client.request('GET', `/gmail/auth?${query.toString()}`);
    assert.equal(authRes.status, 200);
    const parsedUrl = new URL(authRes.data.authUrl);
    assert.equal(parsedUrl.searchParams.get('scope'), GMAIL_READONLY_SCOPE);
    assert.ok(parsedUrl.searchParams.get('prompt')?.includes('select_account'));
    const state = parsedUrl.searchParams.get('state');
    assert.ok(state);

    setGmailFetchImplementation(async (url) => {
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: accessToken,
            refresh_token: refreshToken,
            expires_in: 3600,
            scope: GMAIL_READONLY_SCOPE,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/profile')) {
        return new Response(JSON.stringify({ emailAddress: email }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected OAuth fetch URL: ${url}`);
    });

    const cbRes = await client.request(
      'GET',
      `/gmail/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}&format=json`
    );
    return cbRes;
  };

  before(async () => {
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/gmail/callback';
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

    ctx = await startTestServer(app);
    userA = new CookieClient(ctx.baseUrl);
    userB = new CookieClient(ctx.baseUrl);

    const regA = await ctx.registerTestUser(userA, { name: 'Multi Gmail User A' });
    await ctx.registerTestUser(userB, { name: 'Multi Gmail User B' });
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

  it('connects 3 Gmail accounts for one user, preserves existing accounts, validates OAuth reconnect, and prevents cross-user access', async () => {
    const conn1Res = await connectGoogleAccount(userA, {
      email: 'jebishj76@gmail.com',
      code: 'code-1',
      accessToken: 'acc-token-1',
      refreshToken: 'ref-token-1',
      mode: 'connect',
    });
    assert.equal(conn1Res.status, 200);
    const conn1Id = conn1Res.data.connection.id;

    const conn2Res = await connectGoogleAccount(userA, {
      email: 'jebishj77@gmail.com',
      code: 'code-2',
      accessToken: 'acc-token-2',
      refreshToken: 'ref-token-2',
      mode: 'add',
    });
    assert.equal(conn2Res.status, 200);
    const conn2Id = conn2Res.data.connection.id;
    assert.notEqual(conn2Id, conn1Id);

    const conn3Res = await connectGoogleAccount(userA, {
      email: 'jebish.work@gmail.com',
      code: 'code-3',
      accessToken: 'acc-token-3',
      refreshToken: 'ref-token-3',
      mode: 'add',
    });
    assert.equal(conn3Res.status, 200);
    const conn3Id = conn3Res.data.connection.id;
    assert.notEqual(conn3Id, conn1Id);
    assert.notEqual(conn3Id, conn2Id);

    // Status lists all 3 independent connections with no credentials exposed
    const statusRes = await userA.request('GET', '/gmail/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.connected, true);
    assert.equal(statusRes.data.totalAccounts, 3);
    assert.equal(statusRes.data.connectedCount, 3);
    assert.deepEqual(
      statusRes.data.accounts.map((a) => a.gmailEmail),
      ['jebishj76@gmail.com', 'jebishj77@gmail.com', 'jebish.work@gmail.com']
    );
    for (const acc of statusRes.data.accounts) {
      assert.equal(acc.encryptedRefreshToken, undefined);
      assert.equal(acc.encryptedAccessToken, undefined);
    }

    // Reconnecting an existing account via mode=reconnect updates it in-place without creating a 4th connection
    const reconnectRes = await connectGoogleAccount(userA, {
      email: 'jebishj77@gmail.com',
      code: 'code-2-reconnect',
      accessToken: 'acc-token-2-new',
      refreshToken: 'ref-token-2-new',
      mode: 'reconnect',
      connectionId: conn2Id,
    });
    assert.equal(reconnectRes.status, 200);
    assert.equal(reconnectRes.data.isReconnect, true);
    assert.equal(reconnectRes.data.connection.id, conn2Id);
    assert.equal(await GmailConnection.countDocuments({ user: userAId }), 3);

    // Reconnecting with a mismatched Google account must fail and NOT overwrite target connection
    const mismatchRes = await connectGoogleAccount(userA, {
      email: 'wrong.account@gmail.com',
      code: 'code-wrong',
      accessToken: 'acc-wrong',
      refreshToken: 'ref-wrong',
      mode: 'reconnect',
      connectionId: conn2Id,
    });
    assert.equal(mismatchRes.status, 400);
    assert.equal(await GmailConnection.countDocuments({ user: userAId }), 3);

    // Re-adding an already connected email refreshes it without duplicating
    const reAddRes = await connectGoogleAccount(userA, {
      email: 'jebishj76@gmail.com',
      code: 'code-1-again',
      accessToken: 'acc-token-1-new',
      refreshToken: 'ref-token-1-new',
      mode: 'add',
    });
    assert.equal(reAddRes.status, 200);
    assert.equal(reAddRes.data.connection.id, conn1Id);
    assert.equal(await GmailConnection.countDocuments({ user: userAId }), 3);

    // User B isolation: cannot reconnect, sync, or disconnect User A's connection IDs
    const userBReconnect = await userB.request(
      'GET',
      `/gmail/auth?mode=reconnect&connectionId=${conn1Id}`
    );
    assert.equal(userBReconnect.status, 404);
    assert.equal((await userB.request('POST', `/gmail/sync/${conn1Id}`, {})).status, 404);
    assert.equal((await userB.request('DELETE', `/gmail/disconnect/${conn1Id}`)).status, 404);
    assert.equal((await userB.request('GET', '/gmail/status')).data.totalAccounts, 0);
  });

  it('supports single-account sync, independent pagination, independent token refresh, sync-all resilience, and cross-account duplicate protection', async () => {
    const connections = await GmailConnection.find({ user: userAId }).sort({ createdAt: 1 });
    assert.equal(connections.length, 3);
    const [conn1, conn2, conn3] = connections;

    // Force conn1 access token expired so it refreshes independently during sync
    await GmailConnection.updateOne(
      { _id: conn1._id },
      { $set: { accessTokenExpiresAt: new Date(0) } }
    );

    const conn1Page1Msg = buildGmailMessage({
      id: 'shared-msg-100',
      threadId: 'shared-thread-100',
      subject: 'Jebish, your application was sent to Richpanel',
      from: 'LinkedIn <jobs-noreply@linkedin.com>',
      date: 'Fri, 11 Dec 2026 10:00:00 GMT',
      snippet: 'Your application was sent to Richpanel',
      bodyText: 'Your application was sent to Richpanel.',
    });
    const conn1Page2Msg = buildGmailMessage({
      id: 'conn1-page2-msg',
      threadId: 'conn1-page2-thread',
      subject: 'Thank you for applying for Backend Engineer at Stripe',
      from: 'Stripe <no-reply@stripe.com>',
      date: 'Fri, 11 Dec 2026 12:00:00 GMT',
      snippet: 'Thank you for applying for Backend Engineer at Stripe.',
      bodyText: 'Your application has been received.',
    });
    // Same gmailMessageId ('shared-msg-100') on conn2 with a different role/company!
    const conn2Msg = buildGmailMessage({
      id: 'shared-msg-100',
      threadId: 'shared-thread-100',
      subject: 'Thank you for applying for Frontend Engineer at Vercel',
      from: 'Vercel <careers@vercel.com>',
      date: 'Sat, 12 Dec 2026 09:00:00 GMT',
      snippet: 'Thank you for applying for Frontend Engineer at Vercel.',
      bodyText: 'We received your application for Frontend Engineer at Vercel.',
    });

    let conn1Refreshed = false;
    let conn2FailMode = false;

    setGmailFetchImplementation(async (url, options = {}) => {
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        conn1Refreshed = true;
        return new Response(
          JSON.stringify({ access_token: 'conn1-refreshed-token', expires_in: 3600 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const authHeader = options.headers?.Authorization || '';

      // Route mock responses by which account's access token is being used
      if (authHeader.includes('conn1-refreshed-token')) {
        if (url.includes('/users/me/messages?')) {
          if (url.includes('pageToken=c1-page-2')) {
            return new Response(
              JSON.stringify({ messages: [{ id: 'conn1-page2-msg' }], nextPageToken: '' }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(
            JSON.stringify({
              messages: [{ id: 'shared-msg-100' }],
              nextPageToken: 'c1-page-2',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/users/me/messages/shared-msg-100')) {
          return new Response(JSON.stringify(conn1Page1Msg), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/users/me/messages/conn1-page2-msg')) {
          return new Response(JSON.stringify(conn1Page2Msg), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      if (authHeader.includes('acc-token-2-new')) {
        if (conn2FailMode) {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded for account 2' } }), {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('/users/me/messages?')) {
          return new Response(
            JSON.stringify({
              messages: [{ id: 'shared-msg-100' }],
              nextPageToken: 'c2-page-2',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/users/me/messages/shared-msg-100')) {
          return new Response(JSON.stringify(conn2Msg), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      if (authHeader.includes('acc-token-3')) {
        if (url.includes('/users/me/messages?')) {
          return new Response(JSON.stringify({ messages: [], nextPageToken: '' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      throw new Error(`Unexpected fetch URL/token: ${url} (${authHeader})`);
    });

    // 1. Sync only conn1 -> refreshes conn1 token, leaves conn2 & conn3 untouched
    const sync1 = await userA.request('POST', `/gmail/sync/${conn1._id}`, {});
    assert.equal(sync1.status, 200);
    assert.equal(conn1Refreshed, true);
    assert.equal(sync1.data.summary.gmailEmail, 'jebishj76@gmail.com');
    assert.equal(sync1.data.summary.newlyDetected, 1);
    assert.equal(sync1.data.summary.nextPageToken, 'c1-page-2');

    // Sync conn1 next page independently
    const sync1Page2 = await userA.request('POST', `/gmail/sync/${conn1._id}`, {
      pageToken: 'c1-page-2',
    });
    assert.equal(sync1Page2.status, 200);
    assert.equal(sync1Page2.data.summary.newlyDetected, 1);
    assert.equal(sync1Page2.data.summary.nextPageToken, '');

    // Verify conn1 pageToken cleared while conn2 & conn3 still have null lastSyncedAt
    const statusAfterSingle = await userA.request('GET', '/gmail/status');
    const acc1AfterSingle = statusAfterSingle.data.accounts.find((a) => a.id === String(conn1._id));
    const acc2Before = statusAfterSingle.data.accounts.find((a) => a.id === String(conn2._id));
    const acc3Before = statusAfterSingle.data.accounts.find((a) => a.id === String(conn3._id));
    assert.equal(acc1AfterSingle.nextPageToken, '');
    assert.equal(acc2Before.lastSyncedAt, null);
    assert.equal(acc3Before.lastSyncedAt, null);

    // 2. Duplicate sync lock prevents concurrent duplicate jobs for same connection
    await GmailConnection.updateOne(
      { _id: conn1._id },
      { $set: { syncInProgress: true, syncStartedAt: new Date() } }
    );
    const lockedSync = await userA.request('POST', `/gmail/sync/${conn1._id}`, {});
    assert.equal(lockedSync.status, 409);
    await GmailConnection.updateOne(
      { _id: conn1._id },
      { $set: { syncInProgress: false, syncStartedAt: null } }
    );

    // 3. Sync All while conn2 fails (429) -> conn1 and conn3 still succeed, conn2 records per-account error
    conn2FailMode = true;
    const partialSyncAll = await userA.request('POST', '/gmail/sync-all', {});
    assert.equal(partialSyncAll.status, 200);
    assert.equal(partialSyncAll.data.summary.succeededCount, 2);
    assert.equal(partialSyncAll.data.summary.failedCount, 1);
    const conn2FailResult = partialSyncAll.data.results.find(
      (r) => r.connectionId === String(conn2._id)
    );
    assert.equal(conn2FailResult.status, 'failed');

    const statusAfterPartial = await userA.request('GET', '/gmail/status');
    const acc2Err = statusAfterPartial.data.accounts.find((a) => a.id === String(conn2._id));
    assert.ok(acc2Err.lastSyncError.includes('quota'));

    // 4. Sync All succeeds when conn2 recovers -> detects conn2's 'shared-msg-100' without conflicting with conn1's 'shared-msg-100'
    conn2FailMode = false;
    const fullSyncAll = await userA.request('POST', '/gmail/sync-all', {});
    assert.equal(fullSyncAll.status, 200);
    assert.equal(fullSyncAll.data.summary.succeededCount, 3);
    assert.equal(fullSyncAll.data.summary.failedCount, 0);
    assert.equal(fullSyncAll.data.summary.newlyDetected, 1);

    // Verify independent pagination tokens per account
    const statusAfterAll = await userA.request('GET', '/gmail/status');
    const acc1After = statusAfterAll.data.accounts.find((a) => a.id === String(conn1._id));
    const acc2After = statusAfterAll.data.accounts.find((a) => a.id === String(conn2._id));
    assert.equal(acc1After.nextPageToken, 'c1-page-2');
    assert.equal(acc2After.nextPageToken, 'c2-page-2');
    assert.equal(acc2After.lastSyncError, '');

    // Verify detected emails carry originating gmailAccountEmail & filter by connectionId
    const allDetected = await userA.request('GET', '/gmail/detected?reviewStatus=pending');
    assert.equal(allDetected.status, 200);
    assert.equal(allDetected.data.emails.length, 3);

    const conn2Detected = await userA.request(
      'GET',
      `/gmail/detected?reviewStatus=pending&connectionId=${conn2._id}`
    );
    assert.equal(conn2Detected.status, 200);
    assert.equal(conn2Detected.data.emails.length, 1);
    assert.equal(conn2Detected.data.emails[0].gmailAccountEmail, 'jebishj77@gmail.com');
    assert.equal(conn2Detected.data.emails[0].companyName, 'Vercel');

    // Confirm both Richpanel (from conn1, shared-msg-100) and Vercel (from conn2, shared-msg-100)
    const conn1Richpanel = allDetected.data.emails.find(
      (e) => e.gmailAccountEmail === 'jebishj76@gmail.com' && e.companyName === 'Richpanel'
    );
    const conn2Vercel = conn2Detected.data.emails[0];

    const confirm1 = await userA.request('POST', `/gmail/detected/${conn1Richpanel._id}/confirm`, {
      jobTitle: 'Full Stack Developer',
    });
    assert.equal(confirm1.status, 201);
    assert.equal(confirm1.data.application.gmailAccountEmail, 'jebishj76@gmail.com');

    const confirm2 = await userA.request('POST', `/gmail/detected/${conn2Vercel._id}/confirm`, {});
    assert.equal(confirm2.status, 201);
    assert.equal(confirm2.data.application.gmailAccountEmail, 'jebishj77@gmail.com');
    assert.equal(await Application.countDocuments({ user: userAId }), 2);

    // User B cannot view User A's detected emails
    const userBDetected = await userB.request('GET', '/gmail/detected?reviewStatus=all');
    assert.equal(userBDetected.status, 200);
    assert.equal(userBDetected.data.emails.length, 0);
  });

  it('disconnects one Gmail account safely while preserving others, and supports disconnecting all accounts', async () => {
    const connections = await GmailConnection.find({ user: userAId }).sort({ createdAt: 1 });
    assert.equal(connections.length, 3);
    const [conn1, conn2, conn3] = connections;

    // Simulate remote Google revocation failure on conn2 -> local disconnect must still succeed
    const revokedTokens = [];
    setGmailFetchImplementation(async (url, options = {}) => {
      if (url.startsWith('https://oauth2.googleapis.com/revoke')) {
        const body = String(options.body || '');
        revokedTokens.push(body);
        if (body.includes('ref-token-2-new')) {
          throw new Error('Simulated Google revoke network error');
        }
        return new Response('', { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const disconnectOne = await userA.request('DELETE', `/gmail/disconnect/${conn2._id}`);
    assert.equal(disconnectOne.status, 200);
    assert.equal(disconnectOne.data.gmailEmail, 'jebishj77@gmail.com');

    const statusAfterOne = await userA.request('GET', '/gmail/status');
    assert.equal(statusAfterOne.data.totalAccounts, 2);
    assert.deepEqual(
      statusAfterOne.data.accounts.map((a) => a.id),
      [String(conn1._id), String(conn3._id)]
    );

    // Disconnect remaining accounts via disconnect-all
    const disconnectAll = await userA.request('DELETE', '/gmail/disconnect-all');
    assert.equal(disconnectAll.status, 200);
    assert.equal(disconnectAll.data.disconnectedCount, 2);
    assert.equal(revokedTokens.length, 3);

    const finalStatus = await userA.request('GET', '/gmail/status');
    assert.equal(finalStatus.data.totalAccounts, 0);
    assert.equal(finalStatus.data.connected, false);
    assert.equal(finalStatus.data.status, 'disconnected');
    assert.equal(await DetectedEmail.countDocuments({ user: userAId }), 3);
  });
});
