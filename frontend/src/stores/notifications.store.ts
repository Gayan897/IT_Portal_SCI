import { create } from 'zustand';
import { api } from '../lib/api';

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  referenceId?: string | null;
  referenceType?: string | null;
  isRead: boolean;
  createdAt: string;
  readAt?: string;
}

interface NotificationsState {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  toast: AppNotification | null;

  fetchNotifications: () => Promise<void>;
  fetchUnreadCount: () => Promise<void>;
  pushRealtimeNotification: (notification: AppNotification) => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearReadNotifications: () => Promise<void>;
  deleteAllNotifications: () => Promise<void>;
  dismissToast: () => void;
  reset: () => void;
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  loading: false,
  error: null,
  toast: null,

  fetchNotifications: async () => {
    try {
      set({ loading: true, error: null });
      const prevNotifications = get().notifications;
      const hadInitialLoad = prevNotifications.length > 0;
      const prevIds = new Set(prevNotifications.map((n) => n.id));

      const res = await api.get('/notifications');
      if (Array.isArray(res.data)) {
        const list = res.data as AppNotification[];
        const newlyArrived = hadInitialLoad
          ? list.find(
              (n) =>
                !n.isRead &&
                !prevIds.has(n.id) &&
                Date.now() - new Date(n.createdAt || 0).getTime() < 120_000,
            )
          : null;

        set((state) => ({
          notifications: list,
          unreadCount: list.filter((n) => !n.isRead).length,
          ...(newlyArrived && !state.toast ? { toast: newlyArrived } : {}),
        }));
      }
    } catch (err: any) {
      set({ error: err?.response?.data?.message || 'Failed to load notifications' });
    } finally {
      set({ loading: false });
    }
  },

  fetchUnreadCount: async () => {
    try {
      const res = await api.get('/notifications/unread-count');
      if (typeof res.data?.unreadCount === 'number') {
        set({ unreadCount: res.data.unreadCount });
      }
    } catch {
      // ignore
    }
  },

  pushRealtimeNotification: (notification) => {
    if (!notification?.id) return;
    const { notifications } = get();
    if (notifications.some((n) => n.id === notification.id)) return;
    const next = [notification, ...notifications].slice(0, 50);
    set({
      notifications: next,
      unreadCount: next.filter((n) => !n.isRead).length,
      toast: notification,
    });
  },

  markAsRead: async (id) => {
    const prev = get().notifications;
    const target = prev.find((n) => n.id === id);
    if (target?.isRead) return;

    const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
    set({
      notifications: next,
      unreadCount: next.filter((n) => !n.isRead).length,
      error: null,
    });

    try {
      await api.patch(`/notifications/${id}/read`);
    } catch (err: any) {
      set({
        notifications: prev,
        unreadCount: prev.filter((n) => !n.isRead).length,
        error: err?.response?.data?.message || 'Failed to mark notification as read',
      });
    }
  },

  markAllAsRead: async () => {
    const prev = get().notifications;
    const next = prev.map((n) => ({ ...n, isRead: true }));
    set({ notifications: next, unreadCount: 0, error: null });
    try {
      await api.post('/notifications/read-all');
    } catch (err: any) {
      set({
        notifications: prev,
        unreadCount: prev.filter((n) => !n.isRead).length,
        error: err?.response?.data?.message || 'Failed to mark all notifications as read',
      });
    }
  },

  deleteNotification: async (id) => {
    const prev = get().notifications;
    const next = prev.filter((n) => n.id !== id);
    set({
      notifications: next,
      unreadCount: next.filter((n) => !n.isRead).length,
      error: null,
    });
    try {
      await api.delete(`/notifications/${id}`);
    } catch (err: any) {
      set({
        notifications: prev,
        unreadCount: prev.filter((n) => !n.isRead).length,
        error: err?.response?.data?.message || 'Failed to delete notification',
      });
    }
  },

  clearReadNotifications: async () => {
    const prev = get().notifications;
    const next = prev.filter((n) => !n.isRead);
    set({
      notifications: next,
      unreadCount: next.filter((n) => !n.isRead).length,
      error: null,
    });
    try {
      await api.delete('/notifications/clear-read');
    } catch (err: any) {
      set({
        notifications: prev,
        unreadCount: prev.filter((n) => !n.isRead).length,
        error: err?.response?.data?.message || 'Failed to clear read notifications',
      });
    }
  },

  deleteAllNotifications: async () => {
    const prev = get().notifications;
    set({ notifications: [], unreadCount: 0, error: null });
    try {
      await api.delete('/notifications/clear-all');
    } catch (err: any) {
      set({
        notifications: prev,
        unreadCount: prev.filter((n) => !n.isRead).length,
        error: err?.response?.data?.message || 'Failed to delete all notifications',
      });
    }
  },

  dismissToast: () => set({ toast: null }),

  reset: () => set({ notifications: [], unreadCount: 0, loading: false, error: null, toast: null }),
}));
