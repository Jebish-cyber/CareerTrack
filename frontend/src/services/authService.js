import api, { clearAccessToken, setAccessToken } from './api';

const ensureUserResponse = (data) => {
  if (!data || data.success === false || !data.user || typeof data.user !== 'object') {
    throw new Error('Invalid authentication response received from server.');
  }
  return data;
};

export const loginUser = async ({ email, password }) => {
  const response = await api.post('/auth/login', { email, password });
  const data = ensureUserResponse(response.data);
  if (data.token) {
    setAccessToken(data.token);
  }
  return data;
};

export const registerUser = async ({ name, email, password }) => {
  const response = await api.post('/auth/register', { name, email, password });
  const data = ensureUserResponse(response.data);
  if (data.token) {
    setAccessToken(data.token);
  }
  return data;
};

export const logoutUser = async () => {
  clearAccessToken();
  const response = await api.post('/auth/logout');
  return response.data;
};

export const getCurrentUser = async () => {
  const response = await api.get('/auth/me');
  return ensureUserResponse(response.data);
};

export const updateProfile = async ({ name, email }) => {
  const response = await api.put('/auth/profile', { name, email });
  return ensureUserResponse(response.data);
};
