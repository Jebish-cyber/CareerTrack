import axios from 'axios';

const DEFAULT_RENDER_API_URL = 'https://careertrack-yuht.onrender.com/api';

const resolveApiBaseUrl = () => {
  const configuredUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  const isVercelDeployment =
    import.meta.env.PROD &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.vercel.app');

  // Route through Vercel's same-origin /api proxy when targeting the default Render API
  // so HTTP-only session cookies stay first-party on Mobile Safari (ITP).
  if (isVercelDeployment && (!configuredUrl || configuredUrl === DEFAULT_RENDER_API_URL)) {
    return '/api';
  }

  return configuredUrl || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api');
};

const API_BASE_URL = resolveApiBaseUrl();

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler = null;
let inMemoryAccessToken = '';
let authEpoch = 0;

/**
 * Registers a callback invoked when an authenticated API request fails with 401.
 */
export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
};

/**
 * Stores the active session JWT strictly in JavaScript memory (never browser storage)
 * as a fallback for environments that block cross-site cookies.
 */
export const setAccessToken = (token) => {
  inMemoryAccessToken = typeof token === 'string' ? token.trim() : '';
  authEpoch += 1;
};

/**
 * Clears the in-memory session JWT and advances the session epoch so stale
 * in-flight requests cannot invalidate a newer session.
 */
export const clearAccessToken = () => {
  inMemoryAccessToken = '';
  authEpoch += 1;
};

const isAuthBootstrapOrLoginRoute = (url = '') =>
  url.includes('/auth/login') ||
  url.includes('/auth/register') ||
  url.includes('/auth/me') ||
  url.includes('/auth/logout');

const SESSION_AUTH_ERROR_CODES = new Set([
  'AUTH_REQUIRED',
  'TOKEN_INVALID',
  'TOKEN_EXPIRED',
  'AUTH_USER_NOT_FOUND',
]);

const isSessionExpiration401 = (error) => {
  const { data } = error.response || {};
  const url = String(error.config?.url || '');
  if (isAuthBootstrapOrLoginRoute(url)) {
    return false;
  }

  if (data && typeof data === 'object' && typeof data.code === 'string' && data.code) {
    return SESSION_AUTH_ERROR_CODES.has(data.code);
  }

  // Fallback for unstructured responses: never treat third-party Gmail OAuth 401s
  // as CareerTrack session expiration.
  const message = String(data?.message || '');
  if (/\bgmail\b/i.test(message)) {
    return false;
  }

  return true;
};

api.interceptors.request.use((config) => {
  config._authEpoch = authEpoch;

  if (inMemoryAccessToken && !config.headers?.Authorization) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.data === null || typeof response.data !== 'object') {
      const invalidError = new Error('Received an invalid response from the server.');
      invalidError.userMessage = 'Received an invalid response from the server.';
      return Promise.reject(invalidError);
    }
    return response;
  },
  (error) => {
    if (axios.isCancel(error) || error?.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    if (!error.response) {
      error.userMessage =
        error.code === 'ECONNABORTED'
          ? 'Request timed out. Please check your connection and try again.'
          : 'Unable to connect to the server. Please verify that the backend is running.';
      return Promise.reject(error);
    }

    const { status, data } = error.response;
    if (data === null || typeof data !== 'object') {
      error.userMessage = `Unexpected server response (HTTP ${status}).`;
    } else if (data.message) {
      error.userMessage = data.message;
    }

    const requestEpoch = error.config?._authEpoch;
    const isCurrentSessionEpoch =
      requestEpoch === undefined || requestEpoch === authEpoch;

    if (
      status === 401 &&
      isCurrentSessionEpoch &&
      unauthorizedHandler &&
      isSessionExpiration401(error)
    ) {
      clearAccessToken();
      unauthorizedHandler(error);
    }

    return Promise.reject(error);
  }
);

export default api;
