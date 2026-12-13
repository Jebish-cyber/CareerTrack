import api from './api';

export const getNotifications = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await api.get('/notifications', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.notifications)) {
    throw new Error('Invalid notifications response received from server.');
  }
  return data;
};

export const markNotificationRead = async (id) => {
  const response = await api.patch(`/notifications/${id}/read`);
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to mark notification as read.');
  }
  return data;
};

export const markAllNotificationsRead = async () => {
  const response = await api.patch('/notifications/read-all');
  const data = response.data;
  if (!data || data.success === false) {
    throw new Error('Unable to mark notifications as read.');
  }
  return data;
};
