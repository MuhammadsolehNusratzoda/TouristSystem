import axios from 'axios';
import { useAuthStore } from '../app/store';
import { getLanguageMeta } from '../app/locale/types';

// Configured per environment in .env.development / .env.production (see .env.example)
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5010/api';

// Server origin without "/api" — used to build URLs of uploaded files (images, documents)
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request Interceptor: Attach JWT Token
api.interceptors.request.use(
  (config) => {
    const { token, lang } = useAuthStore.getState();
    // Tell the backend the user's language (standard header; 'tj' is sent as the BCP-47 code 'tg')
    config.headers['Accept-Language'] = getLanguageMeta(lang).htmlLang;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Clear authentication on 401 Unauthorized
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().clearAuth();
    }
    return Promise.reject(error);
  }
);
