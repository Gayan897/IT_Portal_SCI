import { Injectable } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';

@Injectable()
export class AuditService {
  private readonly COLLECTION = 'audit_logs';

  constructor(private firebaseService: FirebaseService) {}

  async findAll(entityType?: string, limit: number = 50) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    if (entityType) {
      query = query.where('entityType', '==', entityType);
    }

    query = query.orderBy('createdAt', 'desc').limit(limit);
    const snap = await query.get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async getEntityHistory(entityId: string) {
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('entityId', '==', entityId)
      .orderBy('createdAt', 'desc')
      .get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
}

