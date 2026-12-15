import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

// Ensure test environment uses an isolated database and never modifies production/dev records.
export const resolveTestMongoUri = () => {
  if (process.env.MONGO_TEST_URI) {
    return process.env.MONGO_TEST_URI;
  }

  const baseUri = process.env.MONGO_URI || '';
  if (!baseUri) {
    throw new Error('MONGO_URI or MONGO_TEST_URI must be configured to run backend tests.');
  }

  const parsed = new URL(baseUri);
  const currentDb = parsed.pathname.replace(/^\//, '');
  const testDb = currentDb && currentDb.endsWith('_test') ? currentDb : `${currentDb || 'careertrack'}_test`;
  parsed.pathname = `/${testDb}`;
  return parsed.toString();
};

export const startTestServer = async (appModule) => {
  const testUri = resolveTestMongoUri();
  if (mongoose.connection.readyState === 0) {
    let lastError;
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        await mongoose.connect(testUri, { serverSelectionTimeoutMS: 20000 });
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (attempt < 4) {
          await new Promise((r) => setTimeout(r, attempt * 1500));
        }
      }
    }
    if (lastError) {
      throw lastError;
    }
  }
  assert.ok(
    mongoose.connection.name.endsWith('_test') || Boolean(process.env.MONGO_TEST_URI),
    `Refusing to run destructive tests on non-test database: ${mongoose.connection.name}`
  );

  const server = await new Promise((resolve) => {
    const s = appModule.listen(0, '127.0.0.1', () => resolve(s));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;
  const createdUserIds = new Set();

  const registerTestUser = async (client, overrides = {}) => {
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      name: overrides.name || `Test User ${unique}`,
      email: overrides.email || `test_${unique}@example.com`,
      password: overrides.password || 'Password123!',
    };
    const res = await client.request('POST', '/auth/register', payload);
    if (res.data?.user?.id) {
      createdUserIds.add(res.data.user.id);
    }
    return { res, credentials: payload };
  };

  const trackUserId = (id) => {
    if (id) createdUserIds.add(String(id));
  };

  const cleanup = async () => {
    if (createdUserIds.size > 0 && mongoose.connection.readyState === 1) {
      const ids = Array.from(createdUserIds).map((id) => new mongoose.Types.ObjectId(id));
      await Promise.all([
        mongoose.connection.db.collection('applications').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('savedjobs').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('extensiontokens').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('extensionpairingcodes').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('gmailconnections').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('gmailaccessrequests').deleteMany({ userId: { $in: ids } }),
        mongoose.connection.db.collection('gmailoauthstates').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('detectedemails').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('automationsettings').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('automationlogs').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('reminders').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('notifications').deleteMany({ user: { $in: ids } }),
        mongoose.connection.db.collection('users').deleteMany({ _id: { $in: ids } }),
      ]);
      createdUserIds.clear();
    }

    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });

    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  };

  return {
    baseUrl,
    server,
    registerTestUser,
    trackUserId,
    cleanup,
  };
};

export class CookieClient {
  constructor(baseUrl, origin = 'http://localhost:5173') {
    this.baseUrl = baseUrl;
    this.origin = origin;
    this.cookies = new Map();
    this.rawSetCookies = [];
  }

  _cookieHeader() {
    if (this.cookies.size === 0) return '';
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  _storeCookies(headers) {
    const setCookies = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
    this.rawSetCookies = setCookies;
    for (const raw of setCookies) {
      const [pair, ...attrs] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const name = pair.slice(0, eqIdx).trim();
      const value = pair.slice(eqIdx + 1).trim();
      const lower = attrs.map((a) => a.trim().toLowerCase());
      const expired =
        lower.some((a) => a === 'max-age=0') ||
        lower.some((a) => a.startsWith('expires=thu, 01 jan 1970'));
      if (!value || expired) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  async request(method, path, body = undefined, extraHeaders = {}) {
    const headers = {
      ...(this.origin ? { Origin: this.origin } : {}),
      ...extraHeaders,
    };

    const cookie = this._cookieHeader();
    if (cookie) headers.Cookie = cookie;

    let serializedBody;
    if (typeof body === 'string') {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      serializedBody = body;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(body);
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: serializedBody,
    });

    this._storeCookies(res.headers);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    return {
      status: res.status,
      headers: res.headers,
      setCookies: this.rawSetCookies,
      data,
    };
  }
}
