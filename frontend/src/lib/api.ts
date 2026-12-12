import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Interceptor to inject bearer token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('itsm_access_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor: unwrap API envelope and handle token refresh
api.interceptors.response.use(
  (response) => {
    // If backend returns transformed { success, data, timestamp }, unwrap to data
    if (response.data && response.data.data !== undefined) {
      return { ...response, data: response.data.data };
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    // 401 Unauthorized — attempt silent token refresh
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      const refreshToken = localStorage.getItem('itsm_refresh_token');
      if (refreshToken) {
        try {
          const apiBase = (api.defaults.baseURL || '/api').replace(/\/+$/, '');
          const res = await axios.post(`${apiBase}/auth/refresh`, { refreshToken });
          const newAccessToken =
            res.data.data?.accessToken || res.data.accessToken;
          if (newAccessToken) {
            localStorage.setItem('itsm_access_token', newAccessToken);
            originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
            return api(originalRequest);
          }
        } catch {
          // Refresh failed — force logout
          localStorage.removeItem('itsm_access_token');
          localStorage.removeItem('itsm_refresh_token');
          localStorage.removeItem('itsm_user');
          window.location.href = '/login';
        }
      }
    }

    return Promise.reject(error);
  },
);
