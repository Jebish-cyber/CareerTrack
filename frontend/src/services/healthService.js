import api from './api';

/**
 * Fetches backend API and database health status.
 */
export const checkApiHealth = async () => {
  const response = await api.get('/health');
  return response.data;
};
