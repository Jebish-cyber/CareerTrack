import api from './api';

export const getGmailAuthUrl = async (params = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await api.get(
    '/gmail/auth',
    Object.keys(cleanParams).length > 0 ? { params: cleanParams } : undefined
  );
  const data = response.data;
  if (!data || data.success === false || !data.authUrl) {
    throw new Error('Unable to initiate Gmail authorization.');
  }
  return data;
};

export const getGmailStatus = async (config = {}) => {
  const response = await api.get('/gmail/status', config);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Invalid Gmail status response received from server.');
  }
  return data;
};

export const requestGmailAccess = async (email) => {
  const response = await api.post('/gmail/access-requests', { email });
  const data = response.data;
  if (!data || data.success === false || !data.request) {
    throw new Error('Unable to submit Gmail synchronization access request.');
  }
  return data;
};

export const getMyGmailAccessRequests = async (config = {}) => {
  const response = await api.get('/gmail/access-requests/my', config);
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.requests)) {
    throw new Error('Invalid Gmail access requests response received from server.');
  }
  return data;
};

export const syncGmailEmails = async (payload = {}) => {
  const { connectionId, ...rest } = payload || {};
  const response = connectionId
    ? await api.post(`/gmail/sync/${connectionId}`, rest)
    : await api.post('/gmail/sync', payload);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to synchronize Gmail messages.');
  }
  return data;
};

export const syncAllGmailAccounts = async (payload = {}) => {
  const response = await api.post('/gmail/sync-all', payload);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to synchronize Gmail accounts.');
  }
  return data;
};

export const getDetectedEmails = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([key, value]) => {
      if (value === '' || value === undefined || value === null) return false;
      if (key !== 'reviewStatus' && value === 'all') return false;
      return true;
    })
  );
  const response = await api.get('/gmail/detected', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.emails)) {
    throw new Error('Invalid detected emails response received from server.');
  }
  return data;
};

export const confirmDetectedEmail = async (id, payload) => {
  const response = await api.post(`/gmail/detected/${id}/confirm`, payload);
  const data = response.data;
  if (!data || data.success === false || !data.application) {
    throw new Error('Unable to confirm detected application.');
  }
  return data;
};

export const ignoreDetectedEmail = async (id) => {
  const response = await api.post(`/gmail/detected/${id}/ignore`);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to ignore detected email.');
  }
  return data;
};

export const disconnectGmail = async (connectionId = '') => {
  const response = connectionId
    ? await api.delete(`/gmail/disconnect/${connectionId}`)
    : await api.delete('/gmail/disconnect');
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to disconnect Gmail.');
  }
  return data;
};

export const disconnectAllGmail = async () => {
  const response = await api.delete('/gmail/disconnect-all');
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to disconnect all Gmail accounts.');
  }
  return data;
};
