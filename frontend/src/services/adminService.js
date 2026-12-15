import api from './api';

export const getAdminGmailAccessRequests = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null && value !== 'all'
    )
  );
  const response = await api.get('/admin/gmail/access-requests', {
    ...config,
    params: cleanParams,
  });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.requests)) {
    throw new Error('Invalid admin Gmail access requests response received from server.');
  }
  return data;
};

export const approveGmailAccessRequest = async (id, payload = {}) => {
  const response = await api.patch(`/admin/gmail/access-requests/${id}/approve`, payload);
  const data = response.data;
  if (!data || data.success === false || !data.request) {
    throw new Error('Unable to approve Gmail access request.');
  }
  return data;
};

export const rejectGmailAccessRequest = async (id, payload = {}) => {
  const response = await api.patch(`/admin/gmail/access-requests/${id}/reject`, payload);
  const data = response.data;
  if (!data || data.success === false || !data.request) {
    throw new Error('Unable to reject Gmail access request.');
  }
  return data;
};
