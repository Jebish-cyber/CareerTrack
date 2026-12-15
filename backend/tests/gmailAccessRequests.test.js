import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import GmailAccessRequest from '../src/models/GmailAccessRequest.js';
import GmailConnection from '../src/models/GmailConnection.js';
import User from '../src/models/User.js';
import { setEmailSenderImplementation } from '../src/services/emailService.js';
import {
  GMAIL_READONLY_SCOPE,
  setGmailFetchImplementation,
} from '../src/services/gmailService.js';
import { encryptToken } from '../src/utils/tokenCrypto.js';
import { CookieClient, startTestServer } from './helpers/testServer.js';

describe('Gmail Synchronization Access Request & Admin Approval Workflow', () => {
  let ctx;
  let regularUser;
  let otherUser;
  let adminUser;
  let regularUserId;
  let adminUserId;
  let regularUserCreds;

  const sentEmails = [];

  const prevGoogleClientId = process.env.GOOGLE_CLIENT_ID;
  const prevGoogleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const prevGoogleRedirectUri = process.env.GOOGLE_REDIRECT_URI;
  const prevEncKey = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
  const prevAdminEmails = process.env.ADMIN_EMAILS;
  const prevAdminNotify = process.env.ADMIN_NOTIFICATION_EMAIL;

  before(async () => {
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/gmail/callback';
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.ADMIN_NOTIFICATION_EMAIL = 'jebishj76@gmail.com';
    process.env.ADMIN_EMAILS = 'jebishj76@gmail.com';

    setEmailSenderImplementation(async (payload) => {
      sentEmails.push(payload);
      return { messageId: `mock-msg-${sentEmails.length}` };
    });

    ctx = await startTestServer(app);
    regularUser = new CookieClient(ctx.baseUrl);
    otherUser = new CookieClient(ctx.baseUrl);
    adminUser = new CookieClient(ctx.baseUrl);

    const regA = await ctx.registerTestUser(regularUser, { name: 'Candidate User' });
    await ctx.registerTestUser(otherUser, { name: 'Other User' });
    const regAdmin = await ctx.registerTestUser(adminUser, {
      name: 'CareerTrack Admin',
    });

    regularUserId = regA.res.data.user.id;
    regularUserCreds = regA.credentials;
    adminUserId = regAdmin.res.data.user.id;

    // Promote admin user in DB (also verify client cannot self-promote during registration)
    assert.equal(regA.res.data.user.role, 'user');
    assert.equal(regA.res.data.user.isAdmin, false);
    await User.updateOne({ _id: adminUserId }, { $set: { role: 'admin' } });
  });

  after(async () => {
    setEmailSenderImplementation(null);
    setGmailFetchImplementation(null);
    process.env.GOOGLE_CLIENT_ID = prevGoogleClientId;
    process.env.GOOGLE_CLIENT_SECRET = prevGoogleClientSecret;
    process.env.GOOGLE_REDIRECT_URI = prevGoogleRedirectUri;
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY = prevEncKey;
    process.env.ADMIN_EMAILS = prevAdminEmails;
    process.env.ADMIN_NOTIFICATION_EMAIL = prevAdminNotify;
    await ctx.cleanup();
  });

  it('validates Gmail email addresses, normalizes input, prevents duplicate requests, and notifies admin', async () => {
    const anon = new CookieClient(ctx.baseUrl);
    assert.equal(
      (await anon.request('POST', '/gmail/access-requests', { email: 'user@gmail.com' })).status,
      401
    );

    // Reject non-Gmail and malformed addresses
    for (const badEmail of [
      '',
      'not-an-email',
      'user@yahoo.com',
      'user@outlook.com',
      'user@example.com',
      'user@gmail.co',
      'bad..dots@gmail.com',
    ]) {
      const badRes = await regularUser.request('POST', '/gmail/access-requests', {
        email: badEmail,
      });
      assert.equal(badRes.status, 400, `Expected 400 for "${badEmail}"`);
    }

    sentEmails.length = 0;

    // Valid request with mixed case and surrounding whitespace is normalized
    const createRes = await regularUser.request('POST', '/gmail/access-requests', {
      email: '  Alice.Sync@GMAIL.COM  ',
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.request.email, 'alice.sync@gmail.com');
    assert.equal(createRes.data.request.status, 'PENDING');
    assert.equal(createRes.data.request.userId, regularUserId);
    assert.equal(createRes.data.emailNotification.sent, true);

    // Admin notification email sent to jebishj76@gmail.com with required metadata
    assert.equal(sentEmails.length, 1);
    const adminMail = sentEmails[0];
    assert.equal(adminMail.to, 'jebishj76@gmail.com');
    assert.ok(adminMail.text.includes(regularUserCreds.email));
    assert.ok(adminMail.text.includes('alice.sync@gmail.com'));
    assert.ok(adminMail.text.includes(createRes.data.request.id));
    assert.ok(adminMail.text.includes('/admin'));

    // Duplicate request for same user + same Gmail is blocked with 409
    const dupSameRes = await regularUser.request('POST', '/gmail/access-requests', {
      email: 'alice.sync@gmail.com',
    });
    assert.equal(dupSameRes.status, 409);

    // Duplicate pending request for same user + different Gmail is also blocked while PENDING
    const dupPendingRes = await regularUser.request('POST', '/gmail/access-requests', {
      email: 'alice.second@gmail.com',
    });
    assert.equal(dupPendingRes.status, 409);

    // User status retrieval returns only their own requests
    const myRes = await regularUser.request('GET', '/gmail/access-requests/my');
    assert.equal(myRes.status, 200);
    assert.equal(myRes.data.requests.length, 1);
    assert.equal(myRes.data.latestRequest.status, 'PENDING');

    const otherMyRes = await otherUser.request('GET', '/gmail/access-requests/my');
    assert.equal(otherMyRes.status, 200);
    assert.equal(otherMyRes.data.requests.length, 0);
  });

  it('prevents unauthorized admin access, blocks OAuth while pending, requires Google test-user confirmation, approves, and enforces Gmail account match', async () => {
    const myRes = await regularUser.request('GET', '/gmail/access-requests/my');
    const requestId = myRes.data.latestRequest.id;

    // Non-admin cannot view admin list, approve, or reject
    assert.equal(
      (await regularUser.request('GET', '/admin/gmail/access-requests')).status,
      403
    );
    assert.equal(
      (
        await regularUser.request('PATCH', `/admin/gmail/access-requests/${requestId}/approve`, {
          confirmAddedToGoogleTestUsers: true,
        })
      ).status,
      403
    );
    assert.equal(
      (await regularUser.request('PATCH', `/admin/gmail/access-requests/${requestId}/reject`, {}))
        .status,
      403
    );

    // OAuth initiation is denied while request is PENDING
    const pendingAuth = await regularUser.request('GET', '/gmail/auth');
    assert.equal(pendingAuth.status, 403);

    // Admin views requests queue
    const adminList = await adminUser.request('GET', '/admin/gmail/access-requests?status=PENDING');
    assert.equal(adminList.status, 200);
    const listedReq = adminList.data.requests.find((r) => r.id === requestId);
    assert.ok(listedReq);
    assert.equal(listedReq.userEmail, regularUserCreds.email);
    assert.equal(listedReq.email, 'alice.sync@gmail.com');
    assert.equal(listedReq.status, 'PENDING');

    // Admin cannot approve without confirming manual Google Test User addition
    const missingConfirm = await adminUser.request(
      'PATCH',
      `/admin/gmail/access-requests/${requestId}/approve`,
      { adminNotes: 'Forgot checkbox' }
    );
    assert.equal(missingConfirm.status, 400);

    // Admin cannot approve their own request
    const selfReqRes = await adminUser.request('POST', '/gmail/access-requests', {
      email: 'admin.self@gmail.com',
    });
    assert.equal(selfReqRes.status, 201);
    const selfApproveRes = await adminUser.request(
      'PATCH',
      `/admin/gmail/access-requests/${selfReqRes.data.request.id}/approve`,
      { confirmAddedToGoogleTestUsers: true }
    );
    assert.equal(selfApproveRes.status, 403);

    // Admin approves regularUser's request -> user receives approval email
    sentEmails.length = 0;
    const approveRes = await adminUser.request(
      'PATCH',
      `/admin/gmail/access-requests/${requestId}/approve`,
      {
        confirmAddedToGoogleTestUsers: true,
        adminNotes: 'Added to Google test users.',
      }
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.request.status, 'APPROVED');
    assert.equal(approveRes.data.request.adminNotes, 'Added to Google test users.');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, regularUserCreds.email);
    assert.match(sentEmails[0].subject, /approved/i);

    // OAuth initiation is now allowed and returns login_hint for approved email
    const authRes = await regularUser.request('GET', '/gmail/auth');
    assert.equal(authRes.status, 200);
    const parsedAuth = new URL(authRes.data.authUrl);
    assert.equal(parsedAuth.searchParams.get('login_hint'), 'alice.sync@gmail.com');
    const state1 = parsedAuth.searchParams.get('state');

    // Gmail account mismatch during OAuth callback must fail and NOT connect
    setGmailFetchImplementation(async (url) => {
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'wrong-acc-token',
            refresh_token: 'wrong-ref-token',
            expires_in: 3600,
            scope: GMAIL_READONLY_SCOPE,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/profile')) {
        return new Response(JSON.stringify({ emailAddress: 'someone.else@gmail.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const mismatchCb = await regularUser.request(
      'GET',
      `/gmail/callback?code=code-mismatch&state=${encodeURIComponent(state1)}&format=json`
    );
    assert.equal(mismatchCb.status, 403);
    assert.match(mismatchCb.data.message, /mismatch/i);
    assert.equal(await GmailConnection.countDocuments({ user: regularUserId }), 0);

    // Now authorize with the exact approved Gmail address -> succeeds & transitions request to CONNECTED
    const authRes2 = await regularUser.request('GET', '/gmail/auth');
    assert.equal(authRes2.status, 200);
    const state2 = new URL(authRes2.data.authUrl).searchParams.get('state');

    setGmailFetchImplementation(async (url) => {
      if (url.startsWith('https://oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'valid-acc-token',
            refresh_token: 'valid-ref-token',
            expires_in: 3600,
            scope: GMAIL_READONLY_SCOPE,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/profile')) {
        return new Response(JSON.stringify({ emailAddress: 'alice.sync@gmail.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.startsWith('https://oauth2.googleapis.com/revoke')) {
        return new Response('', { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const validCb = await regularUser.request(
      'GET',
      `/gmail/callback?code=code-valid&state=${encodeURIComponent(state2)}&format=json`
    );
    assert.equal(validCb.status, 200);
    assert.equal(validCb.data.connection.gmailEmail, 'alice.sync@gmail.com');

    const myAfterConnect = await regularUser.request('GET', '/gmail/access-requests/my');
    assert.equal(myAfterConnect.data.latestRequest.status, 'CONNECTED');

    // Disconnecting reverts CONNECTED -> APPROVED so the already-approved user can reconnect later
    const disconnectRes = await regularUser.request('DELETE', '/gmail/disconnect');
    assert.equal(disconnectRes.status, 200);
    const myAfterDisconnect = await regularUser.request('GET', '/gmail/access-requests/my');
    assert.equal(myAfterDisconnect.data.latestRequest.status, 'APPROVED');
  });

  it('handles admin rejection, email notification failures gracefully, grandfathered connections, and rate limiting', async () => {
    // 1. Admin rejection sends rejection email and keeps OAuth blocked
    const reqRes = await otherUser.request('POST', '/gmail/access-requests', {
      email: 'bob.sync@gmail.com',
    });
    assert.equal(reqRes.status, 201);
    const bobReqId = reqRes.data.request.id;

    sentEmails.length = 0;
    const rejectRes = await adminUser.request(
      'PATCH',
      `/admin/gmail/access-requests/${bobReqId}/reject`,
      { adminNotes: 'Test user quota reached for this batch.' }
    );
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.request.status, 'REJECTED');
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0].subject, /update on your gmail/i);
    assert.ok(sentEmails[0].text.includes('Test user quota reached'));
    assert.equal((await otherUser.request('GET', '/gmail/auth')).status, 403);

    // 2. Email notification failures do NOT break request creation or admin review
    setEmailSenderImplementation(async () => {
      throw new Error('Simulated SMTP outage');
    });

    const thirdClient = new CookieClient(ctx.baseUrl);
    await ctx.registerTestUser(thirdClient, { name: 'Third User' });

    const failEmailReq = await thirdClient.request('POST', '/gmail/access-requests', {
      email: 'charlie.sync@gmail.com',
    });
    assert.equal(failEmailReq.status, 201);
    assert.equal(failEmailReq.data.request.status, 'PENDING');
    assert.equal(failEmailReq.data.emailNotification.sent, false);

    const failEmailApprove = await adminUser.request(
      'PATCH',
      `/admin/gmail/access-requests/${failEmailReq.data.request.id}/approve`,
      { confirmAddedToGoogleTestUsers: true }
    );
    assert.equal(failEmailApprove.status, 200);
    assert.equal(failEmailApprove.data.request.status, 'APPROVED');
    assert.equal(failEmailApprove.data.emailNotification.sent, false);

    // 3. Grandfathered existing GmailConnection (no GmailAccessRequest) can still reconnect cleanly
    const legacyClient = new CookieClient(ctx.baseUrl);
    const legacyReg = await ctx.registerTestUser(legacyClient, { name: 'Legacy User' });
    const legacyConn = await GmailConnection.create({
      user: legacyReg.res.data.user.id,
      gmailEmail: 'legacy.connected@gmail.com',
      encryptedRefreshToken: encryptToken('legacy-ref'),
      encryptedAccessToken: encryptToken('legacy-acc'),
      accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      scope: GMAIL_READONLY_SCOPE,
      status: 'revoked',
    });
    const legacyReconnectAuth = await legacyClient.request(
      'GET',
      `/gmail/auth?mode=reconnect&connectionId=${legacyConn._id}`
    );
    assert.equal(legacyReconnectAuth.status, 200);

    // 4. Rate limiting on POST /api/gmail/access-requests blocks spam with 429
    const spamClient = new CookieClient(ctx.baseUrl);
    await ctx.registerTestUser(spamClient, { name: 'Spam User' });
    let hit429 = false;
    for (let i = 0; i < 12; i += 1) {
      const r = await spamClient.request('POST', '/gmail/access-requests', {
        email: 'invalid-still-counted@yahoo.com',
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true);
  });
});
