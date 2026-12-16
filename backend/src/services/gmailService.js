import env from '../config/env.js';
import AppError from '../utils/AppError.js';

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const DEFAULT_RECRUITMENT_QUERY =
  '(application OR applied OR interview OR assessment OR "thank you for applying") newer_than:60d';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

let activeFetch = (...args) => globalThis.fetch(...args);

/**
 * Allows automated tests to inject a mocked fetch implementation for Google/Gmail APIs.
 */
export const setGmailFetchImplementation = (fn) => {
  activeFetch = typeof fn === 'function' ? fn : (...args) => globalThis.fetch(...args);
};

export const getGoogleOAuthConfig = () => {
  const clientId = (process.env.GOOGLE_CLIENT_ID || env.googleClientId || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || env.googleClientSecret || '').trim();
  const redirectUri = (
    process.env.GOOGLE_REDIRECT_URI ||
    env.googleRedirectUri ||
    'http://localhost:5000/api/gmail/callback'
  ).trim();

  return {
    clientId,
    clientSecret,
    redirectUri,
    isConfigured: Boolean(clientId && clientSecret && redirectUri),
  };
};

export const ensureGoogleOAuthConfigured = () => {
  const config = getGoogleOAuthConfig();
  if (!config.isConfigured) {
    throw new AppError(
      'Gmail integration is not configured on the server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.',
      503
    );
  }
  return config;
};

export const buildGoogleAuthUrl = ({ state, config, loginHint = '' }) => {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: GMAIL_READONLY_SCOPE,
    access_type: 'offline',
    prompt: 'select_account consent',
    include_granted_scopes: 'true',
    state,
  });
  if (loginHint) {
    params.set('login_hint', loginHint);
  }
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
};

const safeFetchJson = async (url, options = {}, contextLabel = 'Google API') => {
  let response;
  try {
    response = await activeFetch(url, options);
  } catch {
    throw new AppError(`Unable to reach ${contextLabel}. Please try again later.`, 503);
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  return { response, data };
};

export const exchangeCodeForTokens = async ({ code, config }) => {
  const body = new URLSearchParams({
    code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
  });

  const { response, data } = await safeFetchJson(
    GOOGLE_TOKEN_ENDPOINT,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
    'Google OAuth service'
  );

  if (!response.ok || !data?.access_token) {
    const err = new AppError(
      data?.error_description || 'Failed to exchange Google authorization code.',
      401
    );
    err.code = 'GMAIL_OAUTH_ERROR';
    throw err;
  }

  return data;
};

export const refreshAccessToken = async ({ refreshToken, config }) => {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const { response, data } = await safeFetchJson(
    GOOGLE_TOKEN_ENDPOINT,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
    'Google OAuth service'
  );

  if (!response.ok || !data?.access_token) {
    const err = new AppError(
      'Your Gmail authorization has expired or been revoked. Please reconnect Gmail.',
      401
    );
    if (data?.error === 'invalid_grant' || response.status === 400 || response.status === 401) {
      err.code = 'GMAIL_TOKEN_REVOKED';
    }
    throw err;
  }

  return data;
};

export const revokeGoogleToken = async (token) => {
  if (!token) return;
  const body = new URLSearchParams({ token });
  try {
    await activeFetch(GOOGLE_REVOKE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch {
    // Local disconnect still proceeds even if remote revocation network call fails
  }
};

const handleGmailApiError = (response, data) => {
  const reason = data?.error?.errors?.[0]?.reason || '';
  if (
    response.status === 429 ||
    (response.status === 403 &&
      ['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded'].includes(reason))
  ) {
    throw new AppError(
      'Gmail API quota limit reached. Please wait a moment and try syncing again.',
      429
    );
  }

  if (response.status === 401) {
    const err = new AppError(
      'Gmail access token expired or was revoked. Please reconnect Gmail.',
      401
    );
    err.code = 'GMAIL_ACCESS_UNAUTHORIZED';
    throw err;
  }

  throw new AppError(
    data?.error?.message || 'Gmail API request failed. Please try again.',
    response.status >= 500 ? 502 : 400
  );
};

export const fetchGmailProfile = async (accessToken) => {
  const { response, data } = await safeFetchJson(
    `${GMAIL_API_BASE}/profile`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    'Gmail API'
  );

  if (!response.ok || !data?.emailAddress) {
    handleGmailApiError(response, data);
  }

  return data;
};

export const listGmailMessages = async ({
  accessToken,
  pageToken = '',
  maxResults = 20,
  query = DEFAULT_RECRUITMENT_QUERY,
}) => {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
    q: query,
  });
  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const { response, data } = await safeFetchJson(
    `${GMAIL_API_BASE}/messages?${params.toString()}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    'Gmail API'
  );

  if (!response.ok) {
    handleGmailApiError(response, data);
  }

  return {
    messages: Array.isArray(data?.messages) ? data.messages : [],
    nextPageToken: data?.nextPageToken || '',
  };
};

export const getGmailMessage = async ({ accessToken, messageId }) => {
  const { response, data } = await safeFetchJson(
    `${GMAIL_API_BASE}/messages/${encodeURIComponent(messageId)}?format=full`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    'Gmail API'
  );

  if (!response.ok) {
    handleGmailApiError(response, data);
  }

  return data;
};
