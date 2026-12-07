import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import api from '../lib/api';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  email_verified: boolean;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  setUser: (user: User) => void;
  clearUser: () => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      setUser: (user) => set({ user, isAuthenticated: true }),
      clearUser: () => set({ user: null, isAuthenticated: false }),
      logout: async () => {
        try {
          await api.post('/auth/logout');
        } catch {
          // ignore — still clear local state
        }
        set({ user: null, isAuthenticated: false });
        localStorage.removeItem('csrf_token');
        useAuthStore.persist.clearStorage();
        window.location.href = '/login';
      },
    }),
    { name: 'auth-storage' },
  ),
);
