import api from './api';

export const getSavedJobs = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await api.get('/saved-jobs', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.savedJobs)) {
    throw new Error('Invalid saved jobs response received from server.');
  }
  return data;
};

export const getSavedJobById = async (id) => {
  const response = await api.get(`/saved-jobs/${id}`);
  const data = response.data;
  if (!data || data.success === false || !data.savedJob) {
    throw new Error('Invalid saved job response received from server.');
  }
  return data;
};

export const deleteSavedJob = async (id) => {
  const response = await api.delete(`/saved-jobs/${id}`);
  if (!response.data || response.data.success === false) {
    throw new Error('Invalid delete response received from server.');
  }
  return response.data;
};
