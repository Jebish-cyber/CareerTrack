import api from './api';

export const getAutomationSettings = async (config = {}) => {
  const response = await api.get('/automation/settings', config);
  const data = response.data;
  if (!data || data.success === false || !data.settings) {
    throw new Error('Invalid automation settings response received from server.');
  }
  return data;
};

export const updateAutomationSettings = async (payload) => {
  const response = await api.put('/automation/settings', payload);
  const data = response.data;
  if (!data || data.success === false || !data.settings) {
    throw new Error('Unable to update automation settings.');
  }
  return data;
};

export const triggerAutomationRun = async (payload = { scope: 'all' }) => {
  const response = await api.post('/automation/run', payload);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to run automation.');
  }
  return data;
};

export const getAutomationLogs = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null && value !== 'all'
    )
  );
  const response = await api.get('/automation/logs', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.logs)) {
    throw new Error('Invalid automation logs response received from server.');
  }
  return data;
};

export const retryAutomationLog = async (logId) => {
  const response = await api.post(`/automation/logs/${logId}/retry`);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to retry automation task.');
  }
  return data;
};

export const getReminders = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([key, value]) => {
      if (value === '' || value === undefined || value === null) return false;
      if (key !== 'status' && value === 'all') return false;
      return true;
    })
  );
  const response = await api.get('/automation/reminders', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.reminders)) {
    throw new Error('Invalid reminders response received from server.');
  }
  return data;
};

export const createCustomReminder = async (payload) => {
  const response = await api.post('/automation/reminders', payload);
  const data = response.data;
  if (!data || data.success === false || !data.reminder) {
    throw new Error('Unable to schedule follow-up reminder.');
  }
  return data;
};

export const completeReminder = async (id) => {
  const response = await api.post(`/automation/reminders/${id}/complete`);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to complete reminder.');
  }
  return data;
};

export const dismissReminder = async (id) => {
  const response = await api.post(`/automation/reminders/${id}/dismiss`);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to dismiss reminder.');
  }
  return data;
};
