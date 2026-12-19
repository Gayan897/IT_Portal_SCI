import { create } from 'zustand';
import { User } from '../types';
import { api } from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';
import { sendRmmSessionOffline } from '../lib/rmm-session';
import { useNotificationsStore } from './notifications.store';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (userData: any, accessToken: string, refreshToken: string) => void;
  logout: () => Promise<void>;
  initialize: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,

  initialize: () => {
    const token = localStorage.getItem('itsm_access_token');
    const storedUser = localStorage.getItem('itsm_user');
    if (token && storedUser) {
      try {
        const user = JSON.parse(storedUser);
        set({ user, token, isAuthenticated: true, isLoading: false });
        connectSocket(user.id);
        return;
      } catch (e) {
        // invalid JSON
      }
    }
    set({ user: null, token: null, isAuthenticated: false, isLoading: false });
  },

  login: (userData: any, accessToken: string, refreshToken: string) => {
    localStorage.setItem('itsm_access_token', accessToken);
    localStorage.setItem('itsm_refresh_token', refreshToken);
    localStorage.setItem('itsm_user', JSON.stringify(userData));
    set({ user: userData, token: accessToken, isAuthenticated: true, isLoading: false });
    connectSocket(userData.id);
  },

  logout: async () => {
    try {
      await sendRmmSessionOffline('User signed out of IT Portal', false);
      await api.post('/auth/logout');
    } catch (e) {
      // ignore
    } finally {
      localStorage.removeItem('itsm_access_token');
      localStorage.removeItem('itsm_refresh_token');
      localStorage.removeItem('itsm_user');
      disconnectSocket();
      useNotificationsStore.getState().reset();
      set({ user: null, token: null, isAuthenticated: false, isLoading: false });
      window.location.href = '/login';
    }
  },
}));

