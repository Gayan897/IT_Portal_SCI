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

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly COLLECTION = 'notifications';

  constructor(
    private firebaseService: FirebaseService,
    private notificationsGateway: NotificationsGateway,
  ) {}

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
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(notification);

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
      const normalizedRoles = new Set(
        roles.map((r) => String(r || '').trim().toUpperCase()),
      );
      const snap = await this.firebaseService.collection('users').get();

      const targetIds = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((u) => {
          if (u.isActive === false) return false;
          if (excludeUserId && u.id === excludeUserId) return false;
          const uRole = String(u.role || '').trim().toUpperCase();
          return normalizedRoles.has(uRole);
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
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('userId', '==', userId)
      .get();

    const notifs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    notifs.sort(
      (a: any, b: any) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    return notifs.slice(0, 50);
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
      return { deleted: 0 };
    }

    for (let i = 0; i < readDocs.length; i += 450) {
      const batch = this.firebaseService.batch();
      readDocs.slice(i, i + 450).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }

    return { deleted: readDocs.length };
  }

  async deleteAllNotifications(userId: string) {
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('userId', '==', userId)
      .get();

    if (snap.empty) {
      return { deleted: 0 };
    }

    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = this.firebaseService.batch();
      snap.docs.slice(i, i + 450).forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }

    return { deleted: snap.size };
  }

  async getUnreadCount(userId: string) {
    // Single-field query avoids Firestore composite index requirements
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('userId', '==', userId)
      .get();

    const unreadCount = snap.docs.filter((doc) => !doc.data()?.isRead).length;
    return { unreadCount };
  }
}
