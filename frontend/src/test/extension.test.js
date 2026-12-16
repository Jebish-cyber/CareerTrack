import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const extractors = require('../../../extension/utils/extractors.js');
const extensionApi = require('../../../extension/utils/api.js');
const extensionPath = (...segments) =>
  require.resolve(`../../../extension/${segments.join('/')}`);

const createMockStorage = (initial = {}) => {
  const store = { ...initial };
  return {
    store,
    get(keys, cb) {
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) {
        if (k in store) out[k] = store[k];
      }
      cb(out);
    },
    set(values, cb) {
      Object.assign(store, values);
      cb?.();
    },
    remove(keys, cb) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) delete store[k];
      cb?.();
    },
  };
};

describe('Chrome Extension Extractors, API Wrapper & Popup Behavior', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    delete globalThis.chrome;
  });

  it('extracts LinkedIn job details accurately', () => {
    document.body.innerHTML = `
      <div class="job-details-jobs-unified-top-card__job-title"><h1>Staff Software Engineer</h1></div>
      <div class="job-details-jobs-unified-top-card__company-name"><a href="/company/stripe">Stripe</a></div>
      <span class="job-details-jobs-unified-top-card__bullet">Bengaluru, India</span>
      <div id="job-details">Build global payment rails and APIs.</div>
    `;

    const result = extractors.extractJobDetails(
      document,
      'https://www.linkedin.com/jobs/view/123456'
    );

    expect(result.detected).toBe(true);
    expect(result.unsupported).toBe(false);
    expect(result.sourceWebsite).toBe('LinkedIn');
    expect(result.jobTitle).toBe('Staff Software Engineer');
    expect(result.companyName).toBe('Stripe');
    expect(result.location).toBe('Bengaluru, India');
    expect(result.description).toContain('Build global payment rails');
  });

  it('extracts Naukri job details accurately', () => {
    document.body.innerHTML = `
      <h1 class="styles_jd-header-title__rZwM1">React Frontend Developer</h1>
      <div class="styles_jd-header-comp-name__MvqAI"><a href="/company">Razorpay</a></div>
      <span class="styles_jhc__loc___Du2H">Bengaluru, Remote</span>
      <div class="styles_JDC__dang-inner-html__h0K4t">Work on checkout UI components.</div>
    `;

    const result = extractors.extractJobDetails(
      document,
      'https://www.naukri.com/job-listings-react-frontend-developer-123'
    );

    expect(result.detected).toBe(true);
    expect(result.sourceWebsite).toBe('Naukri');
    expect(result.jobTitle).toBe('React Frontend Developer');
    expect(result.companyName).toBe('Razorpay');
    expect(result.location).toBe('Bengaluru, Remote');
  });

  it('extracts structured JobPosting JSON-LD on company career websites and handles missing fields', () => {
    document.head.innerHTML = `
      <script type="application/ld+json">
        {
          "@context": "https://schema.org/",
          "@type": "JobPosting",
          "title": "Platform Security Engineer",
          "hiringOrganization": { "@type": "Organization", "name": "Linear" },
          "jobLocationType": "TELECOMMUTE",
          "description": "<p>Protect customer infrastructure.</p>"
        }
      </script>
    `;

    const jsonLdResult = extractors.extractJobDetails(
      document,
      'https://linear.app/careers/platform-security'
    );
    expect(jsonLdResult.detected).toBe(true);
    expect(jsonLdResult.companyName).toBe('Linear');
    expect(jsonLdResult.jobTitle).toBe('Platform Security Engineer');
    expect(jsonLdResult.location).toBe('Remote');
    expect(jsonLdResult.description).toBe('Protect customer infrastructure.');

    // Missing fields page
    document.head.innerHTML = '';
    document.body.innerHTML = '<div>Welcome to our homepage</div>';
    const emptyResult = extractors.extractJobDetails(document, 'https://example.com/about');
    expect(emptyResult.detected).toBe(false);
    expect(emptyResult.jobTitle).toBe('');

    // Unsupported chrome:// page
    const unsupported = extractors.extractJobDetails(document, 'chrome://extensions');
    expect(unsupported.unsupported).toBe(true);
    expect(unsupported.detected).toBe(false);
  });

  it('handles popup auth, manual editing, save, duplicate (409), and backend failure preserving inputs', async () => {
    const popupHtml = fs.readFileSync(
      extensionPath('popup', 'popup.html'),
      'utf8'
    );
    const bodyMatch = popupHtml.match(/<body>([\s\S]*)<script src="\.\.\/utils\/extractors\.js"><\/script>/i);
    document.body.innerHTML = bodyMatch[1];

    const storageArea = createMockStorage();
    let tabResponse = {
      ok: true,
      data: {
        detected: true,
        unsupported: false,
        companyName: 'Acme Corp',
        jobTitle: 'Full Stack Developer',
        location: 'Remote',
        description: 'Role description',
        jobUrl: 'https://acme.example.com/jobs/1',
        sourceWebsite: 'acme.example.com',
        capturedAt: '2026-12-13T00:00:00.000Z',
      },
    };

    const fetchMock = vi.fn(async (url, opts) => {
      if (url.endsWith('/extension/pair')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            success: true,
            token: 'ct_ext_mocktoken123',
            user: { id: 'u1', name: 'Test User', email: 'test@example.com' },
          }),
        };
      }
      if (url.endsWith('/extension/status')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            connected: true,
            user: { id: 'u1', name: 'Test User', email: 'test@example.com' },
          }),
        };
      }
      if (url.endsWith('/saved-jobs')) {
        const payload = JSON.parse(opts.body);
        if (payload.companyName === 'DuplicateCo') {
          return {
            ok: false,
            status: 409,
            json: async () => ({
              success: false,
              message: 'This job listing has already been saved to CareerTrack.',
            }),
          };
        }
        if (payload.companyName === 'OfflineCo') {
          throw new Error('Network error');
        }
        return {
          ok: true,
          status: 201,
          json: async () => ({
            success: true,
            savedJob: { _id: 'sj-1', ...payload },
          }),
        };
      }
      throw new Error(`Unexpected fetch ${url}`);
    });

    globalThis.fetch = fetchMock;
    globalThis.chrome = {
      storage: { local: storageArea },
      tabs: {
        query: vi.fn(async () => [{ id: 1, url: 'https://acme.example.com/jobs/1' }]),
        sendMessage: vi.fn(async () => tabResponse),
      },
      scripting: {
        executeScript: vi.fn(async () => []),
      },
    };
    globalThis.CareerTrackExtractors = extractors;
    globalThis.CareerTrackExtensionApi = {
      ...extensionApi,
      pairExtension: (args) => extensionApi.pairExtension(args, { fetchImpl: fetchMock, storageArea }),
      checkConnection: () => extensionApi.checkConnection({ fetchImpl: fetchMock, storageArea }),
      disconnectExtension: () =>
        extensionApi.disconnectExtension({ fetchImpl: fetchMock, storageArea }),
      saveJob: (payload) => extensionApi.saveJob(payload, { fetchImpl: fetchMock, storageArea }),
      getSession: () => extensionApi.getSession(storageArea),
    };

    const popupScript = fs.readFileSync(
      extensionPath('popup', 'popup.js'),
      'utf8'
    );
    // Execute popup script in test environment
    new Function(popupScript)();

    await vi.waitFor(() => {
      expect(document.getElementById('auth-badge').textContent).toBe('Not connected');
    });

    // Pair with code
    document.getElementById('pairing-code').value = 'CT-1234-5678';
    document.getElementById('pair-form').dispatchEvent(new Event('submit', { cancelable: true }));

    await vi.waitFor(() => {
      expect(document.getElementById('auth-badge').textContent).toBe('Connected: Test User');
      expect(document.getElementById('company-name').value).toBe('Acme Corp');
      expect(storageArea.store.extensionToken).toBe('ct_ext_mocktoken123');
    });

    // Manual edit & save
    document.getElementById('job-title').value = 'Senior Full Stack Developer';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('global-alert').textContent).toBe(
        'Job saved to CareerTrack Saved Jobs!'
      );
    });

    // Duplicate (409) keeps entered data
    document.getElementById('company-name').value = 'DuplicateCo';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('global-alert').textContent).toContain('already been saved');
    });
    expect(document.getElementById('company-name').value).toBe('DuplicateCo');

    // Backend unavailable keeps entered data
    document.getElementById('company-name').value = 'OfflineCo';
    document.getElementById('capture-form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('global-alert').textContent).toContain(
        'Cannot reach CareerTrack backend'
      );
    });
    expect(document.getElementById('company-name').value).toBe('OfflineCo');
  });

  it('uses minimal MV3 permissions and HTTPS production defaults in manifest and API config', () => {
    const manifest = JSON.parse(
      fs.readFileSync(extensionPath('manifest.json'), 'utf8')
    );
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['activeTab', 'scripting', 'storage']);
    expect(manifest.host_permissions).toEqual(['https://careertrack-yuht.onrender.com/*']);
    expect(extensionApi.DEFAULT_API_BASE_URL).toBe(
      'https://careertrack-yuht.onrender.com/api'
    );
    expect(extensionApi.DEFAULT_WEB_APP_URL).toBe('https://careertrack-lilac.vercel.app');

    const popupHtml = fs.readFileSync(extensionPath('popup', 'popup.html'), 'utf8');
    expect(popupHtml).toContain('https://careertrack-lilac.vercel.app/profile');
    expect(popupHtml).toContain('https://careertrack-lilac.vercel.app/saved-jobs');

    const packageFiles = [
      'manifest.json',
      'background/service-worker.js',
      'utils/api.js',
      'popup/popup.html',
      'popup/popup.js',
      'content/content.js',
      'utils/extractors.js',
    ];
    for (const file of packageFiles) {
      const source = fs.readFileSync(extensionPath(...file.split('/')), 'utf8');
      expect(source).not.toMatch(/localhost:\d+/i);
      expect(source).not.toMatch(/your-careertrack-(?:api|app)\.onrender\.com|your-careertrack-app\.vercel\.app/i);
      expect(source).not.toMatch(/ct_ext_[0-9a-f]{64}/i);
      expect(source).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
    }
  });

  it('initializes production URLs on install, migrates stale development defaults, and preserves custom URLs', async () => {
    const script = fs.readFileSync(extensionPath('background', 'service-worker.js'), 'utf8');

    const runInstall = async (initial) => {
      const storageArea = createMockStorage(initial);
      let installListener;
      globalThis.chrome = {
        storage: { local: storageArea },
        runtime: {
          onInstalled: {
            addListener(listener) {
              installListener = listener;
            },
          },
        },
      };

      new Function(script)();
      installListener({ reason: 'install' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      return storageArea.store;
    };

    await expect(runInstall({})).resolves.toMatchObject({
      apiBaseUrl: 'https://careertrack-yuht.onrender.com/api',
      webAppUrl: 'https://careertrack-lilac.vercel.app',
    });

    await expect(
      runInstall({
        apiBaseUrl: 'http://127.0.0.1:5000/api',
        webAppUrl: 'https://your-careertrack-app.vercel.app',
      })
    ).resolves.toMatchObject({
      apiBaseUrl: 'https://careertrack-yuht.onrender.com/api',
      webAppUrl: 'https://careertrack-lilac.vercel.app',
    });

    await expect(
      runInstall({
        apiBaseUrl: 'https://custom.example/api',
        webAppUrl: 'https://custom.example',
      })
    ).resolves.toMatchObject({
      apiBaseUrl: 'https://custom.example/api',
      webAppUrl: 'https://custom.example',
    });

    expect(script).not.toMatch(/localhost:\d+/i);
    expect(script).not.toContain('http://127.0.0.1');
  });

  it('sends the scoped token on disconnect and clears local extension credentials', async () => {
    const storageArea = createMockStorage({
      extensionToken: 'ct_ext_test-token',
      connectedUser: { id: 'user-1' },
    });
    const fetchMock = vi.fn(async (_url, options) => {
      expect(options.headers.Authorization).toBe('Bearer ct_ext_test-token');
      return { ok: true, status: 200, json: async () => ({ success: true }) };
    });

    await extensionApi.disconnectExtension({ fetchImpl: fetchMock, storageArea });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://careertrack-yuht.onrender.com/api/extension/disconnect',
      expect.objectContaining({ method: 'POST' })
    );
    expect(storageArea.store.extensionToken).toBeUndefined();
    expect(storageArea.store.connectedUser).toBeUndefined();
  });

  it('ships a production-ready CareerTrack-Extension.zip with manifest.json at root and no secrets', () => {
    const zipPath = path.resolve(testDir, '../../public/downloads/CareerTrack-Extension.zip');
    expect(fs.existsSync(zipPath)).toBe(true);

    const zipBuffer = fs.readFileSync(zipPath);
    expect(zipBuffer.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');

    // Parse ZIP central directory entries to verify archive structure
    const eocdSignature = 0x06054b50;
    let eocdOffset = -1;
    for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i -= 1) {
      if (zipBuffer.readUInt32LE(i) === eocdSignature) {
        eocdOffset = i;
        break;
      }
    }
    expect(eocdOffset).toBeGreaterThan(-1);

    const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
    const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

    const entryNames = [];
    let offset = centralDirOffset;
    for (let idx = 0; idx < totalEntries; idx += 1) {
      expect(zipBuffer.readUInt32LE(offset)).toBe(0x02014b50);
      const nameLen = zipBuffer.readUInt16LE(offset + 28);
      const extraLen = zipBuffer.readUInt16LE(offset + 30);
      const commentLen = zipBuffer.readUInt16LE(offset + 32);
      const entryName = zipBuffer.toString('utf8', offset + 46, offset + 46 + nameLen);
      entryNames.push(entryName);
      offset += 46 + nameLen + extraLen + commentLen;
    }

    expect(entryNames).toContain('manifest.json');
    expect(entryNames).toContain('background/service-worker.js');
    expect(entryNames).toContain('content/content.js');
    expect(entryNames).toContain('popup/popup.html');
    expect(entryNames).toContain('popup/popup.js');
    expect(entryNames).toContain('popup/popup.css');
    expect(entryNames).toContain('utils/api.js');
    expect(entryNames).toContain('utils/extractors.js');
    expect(entryNames).toContain('icons/icon16.png');
    expect(entryNames).toContain('icons/icon48.png');
    expect(entryNames).toContain('icons/icon128.png');

    for (const entry of entryNames) {
      expect(entry).not.toContain('\\');
      expect(entry).not.toMatch(/^extension\//);
      expect(entry).not.toMatch(/\.env|node_modules|\.git|\.pem$|\.key$|\.crt$|\.p12$/i);
    }

    const sourceManifest = JSON.parse(fs.readFileSync(extensionPath('manifest.json'), 'utf8'));
    const frontendMeta = JSON.parse(
      fs.readFileSync(path.resolve(testDir, '../constants/extensionMeta.json'), 'utf8')
    );
    expect(frontendMeta.version).toBe(sourceManifest.version);
    expect(frontendMeta.name).toBe(sourceManifest.name);

    const vercelConfig = JSON.parse(
      fs.readFileSync(path.resolve(testDir, '../../vercel.json'), 'utf8')
    );
    expect(vercelConfig.rewrites).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: '/api/(.*)',
          destination: 'https://careertrack-yuht.onrender.com/api/$1',
        }),
        expect.objectContaining({
          source: '/((?!downloads/|api/).*)',
          destination: '/index.html',
        }),
      ])
    );
    expect(vercelConfig.headers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: '/downloads/CareerTrack-Extension.zip',
          headers: expect.arrayContaining([
            { key: 'Content-Type', value: 'application/zip' },
          ]),
        }),
      ])
    );
  });
});
