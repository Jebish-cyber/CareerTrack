import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import env from '../src/config/env.js';
import { CookieClient, startTestServer } from './helpers/testServer.js';

describe('Saved Jobs & Chrome Extension Pairing Security API', () => {
  let ctx;
  let webUserA;
  let webUserB;
  let userAId;
  let userBId;
  let originalExtensionIds;

  before(async () => {
    originalExtensionIds = env.chromeExtensionIds;
    env.chromeExtensionIds = ['abcdefghijklmnopabcdefghijklmnop'];
    ctx = await startTestServer(app);
    webUserA = new CookieClient(ctx.baseUrl);
    webUserB = new CookieClient(ctx.baseUrl);

    const regA = await ctx.registerTestUser(webUserA, { name: 'Ext User A' });
    const regB = await ctx.registerTestUser(webUserB, { name: 'Ext User B' });
    userAId = regA.res.data.user.id;
    userBId = regB.res.data.user.id;
  });

  after(async () => {
    await ctx.cleanup();
    env.chromeExtensionIds = originalExtensionIds;
  });

  it('pairs an extension via one-time code, scopes token to saved-jobs only, and supports revocation', async () => {
    // Unauthenticated pairing code generation must fail
    const anon = new CookieClient(ctx.baseUrl);
    assert.equal((await anon.request('POST', '/extension/pair-code')).status, 401);

    // Web User A generates pairing code
    const codeRes = await webUserA.request('POST', '/extension/pair-code');
    assert.equal(codeRes.status, 201);
    assert.match(codeRes.data.code, /^CT-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    // Extension client (from chrome-extension:// origin, no cookies) exchanges code
    const extensionOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const extClient = new CookieClient(ctx.baseUrl, extensionOrigin);
    const pairRes = await extClient.request('POST', '/extension/pair', {
      code: codeRes.data.code,
      deviceName: 'Test Chrome Browser',
    });
    assert.equal(pairRes.status, 201);
    assert.ok(pairRes.data.token.startsWith('ct_ext_'));
    assert.equal(pairRes.headers.get('access-control-allow-origin'), extensionOrigin);
    assert.equal(pairRes.headers.get('access-control-allow-credentials'), null);

    const extAuthHeader = { Authorization: `Bearer ${pairRes.data.token}` };

    // Reuse of one-time code must fail with 401
    const reuseRes = await extClient.request('POST', '/extension/pair', {
      code: codeRes.data.code,
    });
    assert.equal(reuseRes.status, 401);

    // Extension status works
    const statusRes = await extClient.request('GET', '/extension/status', undefined, extAuthHeader);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.connected, true);
    assert.equal(statusRes.data.user.id, userAId);

    // Least privilege: extension token must NOT work on web-only /auth/me or /applications
    assert.equal(
      (await extClient.request('GET', '/auth/me', undefined, extAuthHeader)).status,
      401
    );
    assert.equal(
      (await extClient.request('GET', '/applications', undefined, extAuthHeader)).status,
      401
    );

    // Chrome-extension origin without extension token must fail even if cookies exist
    assert.equal((await extClient.request('GET', '/saved-jobs')).status, 401);

    // List and revoke extension token from web profile
    const tokensRes = await webUserA.request('GET', '/extension/tokens');
    assert.equal(tokensRes.status, 200);
    assert.equal(tokensRes.data.tokens.length, 1);

    const revokeRes = await webUserA.request(
      'DELETE',
      `/extension/tokens/${tokensRes.data.tokens[0].id}`
    );
    assert.equal(revokeRes.status, 200);

    // Revoked token immediately fails with 401
    assert.equal(
      (await extClient.request('GET', '/extension/status', undefined, extAuthHeader)).status,
      401
    );
    assert.equal(
      (await extClient.request('GET', '/saved-jobs', undefined, extAuthHeader)).status,
      401
    );
  });

  it('creates, retrieves, validates, deduplicates, isolates, and deletes saved jobs', async () => {
    // Pair fresh extension token for User A
    const codeRes = await webUserA.request('POST', '/extension/pair-code');
    const extClient = new CookieClient(ctx.baseUrl, 'chrome-extension://testextensionid');
    const pairRes = await extClient.request('POST', '/extension/pair', {
      code: codeRes.data.code,
    });
    const extHeaders = { Authorization: `Bearer ${pairRes.data.token}` };

    // Create saved job via extension token
    const createRes = await extClient.request(
      'POST',
      '/saved-jobs',
      {
        companyName: 'Stripe',
        jobTitle: 'Staff Engineer',
        location: 'Remote',
        description: 'Build reliable APIs.',
        jobUrl: 'https://www.linkedin.com/jobs/view/987654/?utm_source=share&trk=public',
        sourceWebsite: 'LinkedIn',
        user: userBId, // Attempted user override must be ignored
      },
      extHeaders
    );
    assert.equal(createRes.status, 201);
    const savedJobId = createRes.data.savedJob._id;
    assert.equal(createRes.data.savedJob.user, userAId);

    // Duplicate normalized URL (tracking params stripped) returns 409
    const dupUrlRes = await extClient.request(
      'POST',
      '/saved-jobs',
      {
        companyName: 'Stripe',
        jobTitle: 'Staff Engineer',
        jobUrl: 'https://www.linkedin.com/jobs/view/987654/',
        sourceWebsite: 'LinkedIn',
      },
      extHeaders
    );
    assert.equal(dupUrlRes.status, 409);

    // Missing URL case: first manual save succeeds, duplicate company+title returns 409
    const noUrl1 = await extClient.request(
      'POST',
      '/saved-jobs',
      { companyName: 'ManualCo', jobTitle: 'Backend Dev' },
      extHeaders
    );
    assert.equal(noUrl1.status, 201);

    const noUrlDup = await extClient.request(
      'POST',
      '/saved-jobs',
      { companyName: 'manualco', jobTitle: 'backend dev' },
      extHeaders
    );
    assert.equal(noUrlDup.status, 409);

    // Different manual job without URL succeeds (partial unique index allows multiple '')
    const noUrl2 = await extClient.request(
      'POST',
      '/saved-jobs',
      { companyName: 'ManualCo', jobTitle: 'Frontend Dev' },
      extHeaders
    );
    assert.equal(noUrl2.status, 201);

    // Validation failures
    assert.equal(
      (await extClient.request('POST', '/saved-jobs', { companyName: '' }, extHeaders)).status,
      400
    );
    assert.equal(
      (
        await extClient.request(
          'POST',
          '/saved-jobs',
          { companyName: 'X', jobTitle: 'Y', jobUrl: 'javascript:alert(1)' },
          extHeaders
        )
      ).status,
      400
    );
    assert.equal((await webUserA.request('GET', '/saved-jobs/not-an-id')).status, 400);

    // Retrieve list and single item as User A
    const listA = await webUserA.request('GET', '/saved-jobs');
    assert.equal(listA.status, 200);
    assert.equal(listA.data.savedJobs.length, 3);

    const detailA = await webUserA.request('GET', `/saved-jobs/${savedJobId}`);
    assert.equal(detailA.status, 200);
    assert.equal(detailA.data.savedJob.companyName, 'Stripe');

    // User B isolation
    const listB = await webUserB.request('GET', '/saved-jobs');
    assert.equal(listB.status, 200);
    assert.equal(listB.data.savedJobs.length, 0);
    assert.equal((await webUserB.request('GET', `/saved-jobs/${savedJobId}`)).status, 404);
    assert.equal((await webUserB.request('DELETE', `/saved-jobs/${savedJobId}`)).status, 404);

    // Delete as User A
    const delA = await webUserA.request('DELETE', `/saved-jobs/${savedJobId}`);
    assert.equal(delA.status, 200);
    assert.equal((await webUserA.request('GET', `/saved-jobs/${savedJobId}`)).status, 404);

    // Extension self-disconnect revokes token
    const discRes = await extClient.request('POST', '/extension/disconnect', {}, extHeaders);
    assert.equal(discRes.status, 200);
    assert.equal(
      (await extClient.request('GET', '/saved-jobs', undefined, extHeaders)).status,
      401
    );
  });
});
