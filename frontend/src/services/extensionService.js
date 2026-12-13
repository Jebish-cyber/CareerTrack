import api from './api';

export const createPairingCode = async () => {
  const response = await api.post('/extension/pair-code');
  const data = response.data;
  if (!data || data.success === false || !data.code) {
    throw new Error('Unable to generate extension pairing code.');
  }
  return data;
};

export const getExtensionTokens = async (config = {}) => {
  const response = await api.get('/extension/tokens', config);
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.tokens)) {
    throw new Error('Invalid extension sessions response received from server.');
  }
  return data;
};

export const revokeExtensionToken = async (id) => {
  const response = await api.delete(`/extension/tokens/${id}`);
  if (!response.data || response.data.success === false) {
    throw new Error('Unable to revoke extension access.');
  }
  return response.data;
};
