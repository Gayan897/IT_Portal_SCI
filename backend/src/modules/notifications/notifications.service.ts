import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { NotificationsGateway } from './notifications.gateway';
import { Role } from '../../common/interfaces/types';

export interface SendNotificationDto {
  userId: string;
  title: string;
  message: string;
  type: string;
  referenceId?: string;
  referenceType?: string;
}

interface NotificationCacheEntry {
  at: number;
  items: any[];
  unreadCount: number;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly COLLECTION = 'notifications';
  private readonly CACHE_TTL_MS = 10 * 60_000;
  private readonly notificationCache = new Map<string, NotificationCacheEntry>();

  constructor(
    private firebaseService: FirebaseService,
    private notificationsGateway: NotificationsGateway,
  ) {}

  private async loadUserNotificationCache(
    userId: string,
  ): Promise<NotificationCacheEntry> {
    const cached = this.notificationCache.get(userId);
    if (cached && Date.now() - cached.at < this.CACHE_TTL_MS) {
      return cached;
    }

    try {
      const snap = await this.firebaseService
        .collection(this.COLLECTION)
        .where('userId', '==', userId)
        .get();

      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      all.sort(
        (a: any, b: any) =>
          new Date(b.createdAt || 0).getTime() -
          new Date(a.createdAt || 0).getTime(),
      );
      const entry: NotificationCacheEntry = {
        at: Date.now(),
        items: all.slice(0, 50),
        unreadCount: all.filter((n: any) => !n.isRead).length,
      };
      this.notificationCache.set(userId, entry);
      if (this.notificationCache.size > 1000) {
        const oldestKey = this.notificationCache.keys().next().value;
        if (oldestKey) this.notificationCache.delete(oldestKey);
      }
      return entry;
    } catch (err) {
      // Keep serving the last known notifications during quota/network outages.
      if (cached) return cached;
      throw err;
    }
  }

  private updateCachedNotification(
    userId: string,
    updater: (entry: NotificationCacheEntry) => void,
  ) {
    const cached = this.notificationCache.get(userId);
    if (!cached) return;
    updater(cached);
    cached.at = Date.now();
  }

  async sendNotification(dto: SendNotificationDto) {
    if (!dto.userId) return null;

    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const notification = {
      id,
      userId: dto.userId,
      title: dto.title,
      message: dto.message,
      type: dto.type,
      referenceId: dto.referenceId || null,
      referenceType: dto.referenceType || null,
      isRead: false,
      createdAt: now,
      readAt: null,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(notification);

    this.updateCachedNotification(dto.userId, (entry) => {
      entry.items = [notification, ...entry.items].slice(0, 50);
      entry.unreadCount += 1;
    });

    // Push real-time over WebSocket to the recipient's room
    this.notificationsGateway.emitToUser(dto.userId, 'notification', notification);

    return notification;
  }

  async notifyRoles(
    roles: Role[],
    payload: Omit<SendNotificationDto, 'userId'>,
    excludeUserId?: string,
  ) {
    try {
      const normalizedRoles = Array.from(
        new Set(
          roles
            .map((r) => String(r || '').trim().toUpperCase())
            .filter(Boolean),
        ),
      );
      if (normalizedRoles.length === 0) return [];

      // Targeted single-field `in` query instead of reading the whole users collection.
      const snap = await this.firebaseService
        .collection('users')
        .where('role', 'in', normalizedRoles)
        .get();

      const targetIds = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((u) => {
          if (u.isActive === false) return false;
          if (excludeUserId && u.id === excludeUserId) return false;
          const uRole = String(u.role || '').trim().toUpperCase();
          return normalizedRoles.includes(uRole);
        })
        .map((u) => u.id);

      return Promise.all(
        Array.from(new Set(targetIds)).map((userId) =>
          this.sendNotification({ ...payload, userId }),
        ),
      );
    } catch (err) {
      this.logger.warn(`Failed notifying roles ${roles.join(',')}: ${err}`);
      return [];
    }
  }

  async getUserNotifications(userId: string) {
    const entry = await this.loadUserNotificationCache(userId);
    return entry.items;
  }

  async markAsRead(notificationId: string, userId?: string) {
    const docRef = this.firebaseService.doc(this.COLLECTION, notificationId);
    const doc = await docRef.get();
    if (!doc.exists) {
      throw new NotFoundException('Notification not found');
    }
    const data: any = doc.data();
    if (userId && data?.userId && data.userId !== userId) {
      throw new ForbiddenException('You cannot modify another user notification');
    }

    await docRef.update({
      isRead: true,
      readAt: new Date().toISOString(),
    });

    const ownerId = String(data?.userId || userId || '');
    if (ownerId) {
      this.updateCachedNotification(ownerId, (entry) => {
        const target = entry.items.find((item) => item.id === notificationId);
        if (target && !target.isRead) {
          target.isRead = true;
          entry.unreadCount = Math.max(0, entry.unreadCount - 1);
        } else if (!target && !data?.isRead) {
          entry.unreadCount = Math.max(0, entry.unreadCount - 1);
        }
      });
    }
    return { success: true, id: notificationId };
  }

  async markAllAsRead(userId: string) {
    // Single-field query avoids Firestore composite index requirements
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('userId', '==', userId)
      .get();

    const unreadDocs = snap.docs.filter((doc) => !doc.data()?.isRead);
    if (unreadDocs.length === 0) {
      this.updateCachedNotification(userId, (entry) => {
        entry.items = entry.items.map((item) => ({ ...item, isRead: true }));
        entry.unreadCount = 0;
      });
      return { updated: 0 };
    }

    const now = new Date().toISOString();
    for (let i = 0; i < unreadDocs.length; i += 450) {
      const batch = this.firebaseService.batch();
      unreadDocs.slice(i, i + 450).forEach((doc) => {
        batch.update(doc.ref, { isRead: true, readAt: now });
      });
      await batch.commit();
    }

    this.updateCachedNotification(userId, (entry) => {
      entry.items = entry.items.map((item) => ({ ...item, isRead: true }));
      entry.unreadCount = 0;
    });

    return { updated: unreadDocs.length };
  }

  async deleteNotification(notificationId: string, userId: string) {
    const docRef = this.firebaseService.doc(this.COLLECTION, notificationId);
    const doc = await docRef.get();
    if (!doc.exists) {
      throw new NotFoundException('Notification not found');
    }
    const data: any = doc.data();
    if (data?.userId && data.userId !== userId) {
      throw new ForbiddenException('You cannot delete another user notification');
    }

    await docRef.delete();

    const ownerId = String(data?.userId || userId || '');
    if (ownerId) {
      this.updateCachedNotification(ownerId, (entry) => {
        const existed = entry.items.some((item) => item.id === notificationId);
        entry.items = entry.items.filter((item) => item.id !== notificationId);
        if (!data?.isRead) {
          entry.unreadCount = Math.max(0, entry.unreadCount - 1);
        } else if (!existed) {
          // Nothing else to update for read items outside the visible window.
        }
      });
    }
    return { success: true, id: notificationId };
  }

  async clearReadNotifications(userId: string) {
    // Single-field query avoids Firestore composite index requirements
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('userId', '==', userId)
      .get();

    const readDocs = snap.docs.filter((doc) => Boolean(doc.data()?.isRead));
    if (readDocs.length === 0) {
      this.updateCachedNotification(userId, (entry) => {
        entry.items = entry.items.filter((item) => !item.isRead);
      });
      return { deleted: 0 };
    }

    for (let i = 0; i < readDocs.length; i += 450) {
      const batch = this.firebaseService.batch();
      readDocs.slice(i, i + 450).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }

    this.updateCachedNotification(userId, (entry) => {
      entry.items = entry.items.filter((item) => !item.isRead);
    });

    return { deleted: readDocs.length };
  }

  async deleteAllNotifications(userId: string) {
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('userId', '==', userId)
      .get();

    if (snap.empty) {
      this.updateCachedNotification(userId, (entry) => {
        entry.items = [];
        entry.unreadCount = 0;
      });
      return { deleted: 0 };
    }

    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = this.firebaseService.batch();
      snap.docs.slice(i, i + 450).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }

    this.updateCachedNotification(userId, (entry) => {
      entry.items = [];
      entry.unreadCount = 0;
    });

    return { deleted: snap.size };
  }

  async getUnreadCount(userId: string) {
    const entry = await this.loadUserNotificationCache(userId);
    return { unreadCount: entry.unreadCount };
  }
}
