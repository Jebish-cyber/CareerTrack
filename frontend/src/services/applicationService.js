import api from './api';

const ensureApplicationObject = (data) => {
  if (!data || data.success === false || !data.application || typeof data.application !== 'object') {
    throw new Error('Invalid application response received from server.');
  }
  return data;
};

export const getApplications = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await api.get('/applications', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !Array.isArray(data.applications)) {
    throw new Error('Invalid applications list received from server.');
  }
  return data;
};

export const getApplicationStats = async (params = {}, config = {}) => {
  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
  );
  const response = await api.get('/applications/stats', { ...config, params: cleanParams });
  const data = response.data;
  if (!data || data.success === false || !data.statusCounts || typeof data.statusCounts !== 'object') {
    throw new Error('Invalid application statistics received from server.');
  }
  return {
    ...data,
    activity: Array.isArray(data.activity) ? data.activity : [],
    upcomingInterviews: Array.isArray(data.upcomingInterviews) ? data.upcomingInterviews : [],
    upcomingAssessments: Array.isArray(data.upcomingAssessments) ? data.upcomingAssessments : [],
  };
};

export const getApplicationById = async (id) => {
  const response = await api.get(`/applications/${id}`);
  return ensureApplicationObject(response.data);
};

export const createApplication = async (payload) => {
  const response = await api.post('/applications', payload);
  return ensureApplicationObject(response.data);
};

export const updateApplication = async (id, payload) => {
  const response = await api.put(`/applications/${id}`, payload);
  return ensureApplicationObject(response.data);
};

export const deleteApplication = async (id) => {
  const response = await api.delete(`/applications/${id}`);
  if (!response.data || response.data.success === false) {
    throw new Error('Invalid delete response received from server.');
  }
  return response.data;
};
