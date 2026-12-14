import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import app from '../src/app.js';
import env, { validateProductionEnv } from '../src/config/env.js';
import errorHandler from '../src/middleware/errorHandler.js';
import { createRateLimiter } from '../src/middleware/rateLimiter.js';
import { getAuthCookieOptions } from '../src/utils/jwt.js';

describe('Backend Security Hardening (Headers, CORS, Rate Limiter, Error Masking & Prod Config)', () => {
  let mainServer;
  let mainBaseUrl;
  let rateServer;
  let rateBaseUrl;
  let originalExtensionIds;

  before(async () => {
    originalExtensionIds = env.chromeExtensionIds;
    env.chromeExtensionIds = ['abcdefghijklmnopabcdefghijklmnop'];

    mainServer = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    mainBaseUrl = `http://127.0.0.1:${mainServer.address().port}`;

    // Isolated Express app to verify rate-limiting & production error masking cleanly
    const testApp = express();
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Too many authentication attempts. Please try again later.',
    });
    testApp.post('/limited', limiter, (_req, res) => res.status(200).json({ ok: true }));
    testApp.get('/boom', (_req, _res, next) => {
      next(new Error('mongodb+srv://admin:supersecret@cluster0.mongodb.net/careertrack failed'));
    });
    testApp.get('/bearer-boom', (_req, _res, next) => {
      const err = new Error('Upstream failed with Bearer secret_token_123');
      err.statusCode = 400;
      err.isOperational = true;
      next(err);
    });
    testApp.use(errorHandler);

    rateServer = await new Promise((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    rateBaseUrl = `http://127.0.0.1:${rateServer.address().port}`;
  });

  after(async () => {
    env.chromeExtensionIds = originalExtensionIds;
    await Promise.all([
      new Promise((resolve) => mainServer.close(resolve)),
      new Promise((resolve) => rateServer.close(resolve)),
    ]);
  });

  it('sets defensive security headers, HSTS in production, and omits X-Powered-By', async () => {
    const res = await fetch(`${mainBaseUrl}/api/health`);
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('x-dns-prefetch-control'), 'off');

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodRes = await fetch(`${mainBaseUrl}/api/health`);
      assert.ok(prodRes.headers.get('strict-transport-security')?.includes('max-age=31536000'));
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('does not grant Access-Control-Allow-Origin to untrusted origins', async () => {
    const res = await fetch(`${mainBaseUrl}/api/health`, {
      headers: { Origin: 'https://evil-attacker.example.com' },
    });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  it('allows only the configured extension ID on the extension API paths without credentials', async () => {
    const extensionOrigin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
    const allowed = await fetch(`${mainBaseUrl}/api/saved-jobs`, {
      method: 'OPTIONS',
      headers: {
        Origin: extensionOrigin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    assert.equal(allowed.headers.get('access-control-allow-origin'), extensionOrigin);
    assert.equal(allowed.headers.get('access-control-allow-credentials'), null);

    const unlisted = await fetch(`${mainBaseUrl}/api/saved-jobs`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(unlisted.headers.get('access-control-allow-origin'), null);

    const wrongPath = await fetch(`${mainBaseUrl}/api/applications`, {
      method: 'OPTIONS',
      headers: {
        Origin: extensionOrigin,
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert.equal(wrongPath.headers.get('access-control-allow-origin'), null);
  });

  it('enforces rate limiting with 429 and Retry-After headers when limit is exceeded', async () => {
    const r1 = await fetch(`${rateBaseUrl}/limited`, { method: 'POST' });
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('ratelimit-remaining'), '1');

    const r2 = await fetch(`${rateBaseUrl}/limited`, { method: 'POST' });
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get('ratelimit-remaining'), '0');

    const r3 = await fetch(`${rateBaseUrl}/limited`, { method: 'POST' });
    assert.equal(r3.status, 429);
    assert.ok(r3.headers.get('retry-after'));
    const body = await r3.json();
    assert.equal(body.success, false);
    assert.match(body.message, /too many/i);
  });

  it('masks internal error details, credentials, Bearer tokens, and stack traces when NODE_ENV is production', async () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await fetch(`${rateBaseUrl}/boom`);
      assert.equal(res.status, 500);
      const body = await res.json();
      assert.equal(body.message, 'Internal Server Error');
      assert.equal(body.stack, undefined);
      assert.equal(JSON.stringify(body).includes('supersecret'), false);

      const bearerRes = await fetch(`${rateBaseUrl}/bearer-boom`);
      const bearerBody = await bearerRes.json();
      assert.equal(bearerBody.message.includes('secret_token_123'), false);
      assert.equal(bearerBody.message.includes('Bearer [REDACTED]'), true);
    } finally {
      process.env.NODE_ENV = previousEnv;
    }
  });

  it('configures secure cross-site HTTP-only cookies in production and validates required production env vars', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevMongo = process.env.MONGO_URI;
    const prevJwt = process.env.JWT_SECRET;
    const prevEnc = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
    const prevClient = process.env.CLIENT_URL;
    const prevGoogleId = process.env.GOOGLE_CLIENT_ID;
    const prevGoogleSecret = process.env.GOOGLE_CLIENT_SECRET;
    const prevGoogleRedirect = process.env.GOOGLE_REDIRECT_URI;

    try {
      process.env.NODE_ENV = 'development';
      const devCookie = getAuthCookieOptions();
      assert.equal(devCookie.httpOnly, true);
      assert.equal(devCookie.secure, false);
      assert.equal(devCookie.sameSite, 'lax');

      process.env.NODE_ENV = 'production';
      const prodCookie = getAuthCookieOptions();
      assert.equal(prodCookie.httpOnly, true);
      assert.equal(prodCookie.secure, true);
      assert.equal(prodCookie.sameSite, 'none');

      // Missing/placeholder production config fails safely
      process.env.JWT_SECRET = 'your_jwt_secret_here';
      process.env.CLIENT_URL = 'http://localhost:5173';
      assert.throws(() => validateProductionEnv(), /Production environment validation failed/);

      // Valid production config (without Google OAuth) passes
      process.env.MONGO_URI = 'mongodb+srv://produser:prodpass@cluster.mongodb.net/careertrack';
      process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      process.env.GMAIL_TOKEN_ENCRYPTION_KEY =
        'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
      process.env.CLIENT_URL = 'https://careertrack.vercel.app';
      process.env.GOOGLE_CLIENT_ID = '';
      process.env.GOOGLE_CLIENT_SECRET = '';
      process.env.GOOGLE_REDIRECT_URI = '';
      assert.doesNotThrow(() => validateProductionEnv());

      // Google OAuth enabled with HTTP redirect fails; HTTPS redirect passes
      process.env.GOOGLE_CLIENT_ID = 'google-client-id-prod';
      process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret-prod';
      process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/gmail/callback';
      assert.throws(() => validateProductionEnv(), /GOOGLE_REDIRECT_URI must use HTTPS/);

      process.env.GOOGLE_REDIRECT_URI = 'https://careertrack-api.onrender.com/api/gmail/callback';
      assert.doesNotThrow(() => validateProductionEnv());
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.MONGO_URI = prevMongo;
      process.env.JWT_SECRET = prevJwt;
      process.env.GMAIL_TOKEN_ENCRYPTION_KEY = prevEnc;
      process.env.CLIENT_URL = prevClient;
      process.env.GOOGLE_CLIENT_ID = prevGoogleId;
      process.env.GOOGLE_CLIENT_SECRET = prevGoogleSecret;
      process.env.GOOGLE_REDIRECT_URI = prevGoogleRedirect;
    }
  });
});
