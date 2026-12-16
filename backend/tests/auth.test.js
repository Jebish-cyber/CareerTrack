import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import env from '../src/config/env.js';
import User from '../src/models/User.js';
import { CookieClient, startTestServer } from './helpers/testServer.js';

describe('Authentication & Authorization API', () => {
  let ctx;

  before(async () => {
    ctx = await startTestServer(app);
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('registers a new user, hashes password with bcryptjs, sets HttpOnly SameSite cookie, and omits password', async () => {
    const client = new CookieClient(ctx.baseUrl);
    const { res, credentials } = await ctx.registerTestUser(client, {
      name: 'Auth Register User',
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.success, true);
    assert.equal(res.data.user.email, credentials.email.toLowerCase());
    assert.equal(res.data.user.password, undefined);
    assert.ok(client.cookies.has('token'));

    const cookieStr = res.setCookies.find((c) => c.startsWith('token='));
    assert.ok(cookieStr, 'Set-Cookie header should contain token');
    assert.match(cookieStr, /HttpOnly/i);
    assert.match(cookieStr, /SameSite=Lax/i);

    const dbUser = await User.findById(res.data.user.id).select('+password');
    assert.ok(dbUser);
    assert.notEqual(dbUser.password, credentials.password);
    assert.match(dbUser.password, /^\$2[aby]\$/);
  });

  it('rejects duplicate email registration with 409', async () => {
    const clientA = new CookieClient(ctx.baseUrl);
    const { credentials } = await ctx.registerTestUser(clientA);

    const clientB = new CookieClient(ctx.baseUrl);
    const dup = await clientB.request('POST', '/auth/register', credentials);
    assert.equal(dup.status, 409);
    assert.equal(dup.data.success, false);
  });

  it('logs in with valid credentials and rejects incorrect credentials with 401', async () => {
    const regClient = new CookieClient(ctx.baseUrl);
    const { credentials } = await ctx.registerTestUser(regClient);

    const badClient = new CookieClient(ctx.baseUrl);
    const invalidRes = await badClient.request('POST', '/auth/login', {
      email: credentials.email,
      password: 'WrongPassword123',
    });
    assert.equal(invalidRes.status, 401);
    assert.match(invalidRes.data.message, /invalid email or password/i);
    assert.equal(badClient.cookies.has('token'), false);

    const goodClient = new CookieClient(ctx.baseUrl);
    const validRes = await goodClient.request('POST', '/auth/login', {
      email: credentials.email,
      password: credentials.password,
    });
    assert.equal(validRes.status, 200);
    assert.equal(validRes.data.success, true);
    assert.equal(validRes.data.user.password, undefined);
    assert.ok(goodClient.cookies.has('token'));
    assert.ok(validRes.headers.get('ratelimit-limit'));
  });

  it('retrieves current user on GET /api/auth/me and updates profile on PUT /api/auth/profile', async () => {
    const client = new CookieClient(ctx.baseUrl);
    const { credentials } = await ctx.registerTestUser(client, { name: 'Before Update' });

    const meRes = await client.request('GET', '/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.name, 'Before Update');
    assert.equal(meRes.data.user.password, undefined);

    const updateRes = await client.request('PUT', '/auth/profile', {
      name: 'After Update',
      email: credentials.email,
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.user.name, 'After Update');
  });

  it('blocks unauthenticated, invalid JWT, malformed-id JWT, and expired JWT requests with 401', async () => {
    const anon = new CookieClient(ctx.baseUrl);
    const noAuthMe = await anon.request('GET', '/auth/me');
    assert.equal(noAuthMe.status, 401);
    assert.equal(noAuthMe.data.code, 'AUTH_REQUIRED');

    const noAuthApps = await anon.request('GET', '/applications');
    assert.equal(noAuthApps.status, 401);
    assert.equal(noAuthApps.data.code, 'AUTH_REQUIRED');

    const invalidClient = new CookieClient(ctx.baseUrl);
    invalidClient.cookies.set('token', 'not.a.valid.jwt');
    const invalidRes = await invalidClient.request('GET', '/auth/me');
    assert.equal(invalidRes.status, 401);
    assert.equal(invalidRes.data.code, 'TOKEN_INVALID');

    const malformedIdToken = jwt.sign({ id: 'not-an-objectid' }, env.jwtSecret, {
      expiresIn: '1h',
    });
    const malformedClient = new CookieClient(ctx.baseUrl);
    malformedClient.cookies.set('token', malformedIdToken);
    const malformedRes = await malformedClient.request('GET', '/auth/me');
    assert.equal(malformedRes.status, 401);
    assert.equal(malformedRes.data.code, 'TOKEN_INVALID');

    const expiredToken = jwt.sign(
      { id: '507f1f77bcf86cd799439011' },
      env.jwtSecret,
      { expiresIn: -10 }
    );
    const expiredClient = new CookieClient(ctx.baseUrl);
    expiredClient.cookies.set('token', expiredToken);
    const expiredRes = await expiredClient.request('GET', '/applications');
    assert.equal(expiredRes.status, 401);
    assert.equal(expiredRes.data.code, 'TOKEN_EXPIRED');
    assert.match(expiredRes.data.message, /expired/i);
  });

  it('authenticates via Authorization Bearer even when cookies are blocked or stale', async () => {
    const regClient = new CookieClient(ctx.baseUrl);
    const { res } = await ctx.registerTestUser(regClient, { name: 'Bearer User' });
    const accessToken = res.data.token;
    assert.ok(accessToken);

    // Client with no cookies (simulating Mobile Safari cross-site cookie blocking)
    const bearerOnlyClient = new CookieClient(ctx.baseUrl);
    const meRes = await bearerOnlyClient.request('GET', '/auth/me', undefined, {
      Authorization: `Bearer ${accessToken}`,
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.name, 'Bearer User');

    // Client with an expired cookie AND a fresh Bearer token
    const staleCookieClient = new CookieClient(ctx.baseUrl);
    const expiredToken = jwt.sign(
      { id: res.data.user.id },
      env.jwtSecret,
      { expiresIn: -10 }
    );
    staleCookieClient.cookies.set('token', expiredToken);
    const freshRes = await staleCookieClient.request('GET', '/auth/me', undefined, {
      Authorization: `Bearer ${accessToken}`,
    });
    assert.equal(freshRes.status, 200);
    assert.equal(freshRes.data.user.name, 'Bearer User');
  });

  it('clears authentication cookie on logout and denies subsequent protected requests', async () => {
    const client = new CookieClient(ctx.baseUrl);
    await ctx.registerTestUser(client);

    const logoutRes = await client.request('POST', '/auth/logout');
    assert.equal(logoutRes.status, 200);
    assert.equal(client.cookies.has('token'), false);

    const afterMe = await client.request('GET', '/auth/me');
    assert.equal(afterMe.status, 401);
  });
});
