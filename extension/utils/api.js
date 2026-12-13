(function initExtensionApi(root) {
  const DEFAULT_API_BASE_URL = 'https://your-careertrack-api.onrender.com/api';
  const DEFAULT_WEB_APP_URL = 'https://your-careertrack-app.vercel.app';
  const STORAGE_KEYS = {
    TOKEN: 'extensionToken',
    USER: 'connectedUser',
    API_URL: 'apiBaseUrl',
    WEB_URL: 'webAppUrl',
  };

  const storageGet = (keys, storageArea = chrome.storage.local) =>
    new Promise((resolve) => storageArea.get(keys, resolve));

  const storageSet = (values, storageArea = chrome.storage.local) =>
    new Promise((resolve) => storageArea.set(values, resolve));

  const storageRemove = (keys, storageArea = chrome.storage.local) =>
    new Promise((resolve) => storageArea.remove(keys, resolve));

  const getSession = async (storageArea = chrome.storage.local) => {
    const data = await storageGet(
      [STORAGE_KEYS.TOKEN, STORAGE_KEYS.USER, STORAGE_KEYS.API_URL, STORAGE_KEYS.WEB_URL],
      storageArea
    );
    return {
      token: data?.[STORAGE_KEYS.TOKEN] || '',
      user: data?.[STORAGE_KEYS.USER] || null,
      apiBaseUrl: (data?.[STORAGE_KEYS.API_URL] || DEFAULT_API_BASE_URL).replace(/\/+$/, ''),
      webAppUrl: (data?.[STORAGE_KEYS.WEB_URL] || DEFAULT_WEB_APP_URL).replace(/\/+$/, ''),
    };
  };

  const clearSession = async (storageArea = chrome.storage.local) => {
    await storageRemove([STORAGE_KEYS.TOKEN, STORAGE_KEYS.USER], storageArea);
  };

  const request = async (path, options = {}, { fetchImpl = fetch, storageArea = chrome.storage.local } = {}) => {
    const session = await getSession(storageArea);
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    if (session.token && !options.skipAuth) {
      headers.Authorization = `Bearer ${session.token}`;
    }

    let response;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20000) : null;
    try {
      response = await fetchImpl(`${session.apiBaseUrl}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err) {
      const netErr = new Error(
        err?.name === 'AbortError'
          ? 'CareerTrack server request timed out. Please try again.'
          : 'Cannot reach CareerTrack backend. Verify the server is running.'
      );
      netErr.code = 'BACKEND_UNAVAILABLE';
      throw netErr;
    } finally {
      if (timer) clearTimeout(timer);
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      const invalidErr = new Error('Received an invalid response from CareerTrack.');
      invalidErr.status = response.status;
      throw invalidErr;
    }

    if (!response.ok) {
      if (response.status === 401 && !options.skipAuth) {
        await clearSession(storageArea);
      }
      const err = new Error(data?.message || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  };

  const pairExtension = async ({ code, deviceName = 'Chrome Extension' }, deps = {}) => {
    const storageArea = deps.storageArea || chrome.storage.local;
    const data = await request(
      '/extension/pair',
      {
        method: 'POST',
        body: { code, deviceName },
        skipAuth: true,
      },
      deps
    );
    if (!data?.token || !data?.user) {
      throw new Error('Invalid pairing response received.');
    }
    await storageSet(
      {
        [STORAGE_KEYS.TOKEN]: data.token,
        [STORAGE_KEYS.USER]: data.user,
      },
      storageArea
    );
    return data;
  };

  const checkConnection = async (deps = {}) => {
    const storageArea = deps.storageArea || chrome.storage.local;
    const session = await getSession(storageArea);
    if (!session.token) {
      return { connected: false, user: null };
    }
    const data = await request('/extension/status', { method: 'GET' }, deps);
    if (data?.user) {
      await storageSet({ [STORAGE_KEYS.USER]: data.user }, storageArea);
    }
    return { connected: true, user: data.user, device: data.device };
  };

  const disconnectExtension = async (deps = {}) => {
    const storageArea = deps.storageArea || chrome.storage.local;
    try {
      await request('/extension/disconnect', { method: 'POST' }, deps);
    } finally {
      await clearSession(storageArea);
    }
  };

  const saveJob = async (payload, deps = {}) =>
    request(
      '/saved-jobs',
      {
        method: 'POST',
        body: payload,
      },
      deps
    );

  const api = {
    DEFAULT_API_BASE_URL,
    DEFAULT_WEB_APP_URL,
    STORAGE_KEYS,
    getSession,
    clearSession,
    pairExtension,
    checkConnection,
    disconnectExtension,
    saveJob,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CareerTrackExtensionApi = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
