import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { toast } from 'sonner';
import { useAuthStore } from '../stores/authStore';
import { queryClient } from './queryClient';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

const publicPaths = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/logout',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/resend-verification',
  '/auth/verify-email',
]);

let refreshFailedCallback: (() => void) | null = null;
let pendingRefresh: Promise<unknown> | null = null;

export function onRefreshFailed(callback: () => void) {
  refreshFailedCallback = callback;
  return () => {
    if (refreshFailedCallback === callback) refreshFailedCallback = null;
  };
}

function endSession() {
  queryClient.clear();
  useAuthStore.getState().clearUser();
  useAuthStore.persist.clearStorage();
  refreshFailedCallback?.();
}

type RetryableRequest = InternalAxiosRequestConfig & { retried?: boolean };

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ detail?: unknown }>) => {
    const config: RetryableRequest | undefined = error.config;
    const status = error.response?.status;
    if (config?.url && publicPaths.has(config.url)) throw error;
    if (status === 401 && config) {
      if (config.retried) {
        endSession();
        throw error;
      }
      config.retried = true;
      pendingRefresh ??= api.post('/auth/refresh').catch((refreshError: unknown) => {
        if (axios.isAxiosError(refreshError) && refreshError.response?.status === 401) endSession();
        throw refreshError;
      }).finally(() => { pendingRefresh = null; });
      await pendingRefresh;
      return api(config);
    }
    const detail = error.response?.data?.detail;
    if (!status || status >= 500) toast.error('Не удалось связаться с сервером. Попробуйте позже.');
    else if (status === 403) toast.error('Нет доступа к этому ресурсу.');
    else if (status === 404) toast.error('Ресурс не найден.');
    else if (typeof detail === 'string') toast.error(detail);
    else if (status === 422) toast.error('Проверьте введённые данные.');
    throw error;
  },
);

export default api;
