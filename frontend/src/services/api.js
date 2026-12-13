import axios from 'axios';

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api')
).trim();

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler = null;

/**
 * Registers a callback invoked when an authenticated API request fails with 401.
 */
export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
};

const isAuthBootstrapOrLoginRoute = (url = '') =>
  url.includes('/auth/login') ||
  url.includes('/auth/register') ||
  url.includes('/auth/me') ||
  url.includes('/auth/logout');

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

    if (
      status === 401 &&
      unauthorizedHandler &&
      !isAuthBootstrapOrLoginRoute(error.config?.url)
    ) {
      unauthorizedHandler(error);
    }

    return Promise.reject(error);
  }
);

export default api;
