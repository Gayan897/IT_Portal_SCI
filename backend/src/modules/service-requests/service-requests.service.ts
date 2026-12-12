import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { ServiceRequestStatus } from '../../common/interfaces/types';

@Injectable()
export class ServiceRequestsService {
  private readonly CATALOG = 'service_catalog';
  private readonly REQUESTS = 'service_requests';

  constructor(private firebaseService: FirebaseService) {}

  private async generateRequestNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'requests');

    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count }, { merge: true });
      return `SRQ-${year}-${String(count).padStart(5, '0')}`;
    });
  }

  // Catalog items
  async getCatalog() {
    const snap = await this.firebaseService
      .collection(this.CATALOG)
      .where('isActive', '==', true)
      .get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async createCatalogItem(data: any) {
    const id = this.firebaseService.generateId(this.CATALOG);
    const item = {
      id,
      ...data,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    await this.firebaseService.doc(this.CATALOG, id).set(item);
    return item;
  }

  // Service requests
  async createRequest(data: any, user: any) {
    const requestNumber = await this.generateRequestNumber();
    const id = this.firebaseService.generateId(this.REQUESTS);
    const now = new Date().toISOString();

    const request = {
      id,
      requestNumber,
      catalogItemId: data.catalogItemId,
      catalogItemName: data.catalogItemName,
      status: data.approvalRequired ? ServiceRequestStatus.PENDING_APPROVAL : ServiceRequestStatus.APPROVED,
      requesterId: user.sub,
      requesterName: user.displayName,
      departmentId: user.departmentId || '',
      formData: data.formData || {},
      approvals: [],
      assignedToId: null,
      assignedToName: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };

    await this.firebaseService.doc(this.REQUESTS, id).set(request);
    return request;
  }

  async findAll(user: any) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.REQUESTS);

    if (user.role === 'EMPLOYEE') {
      query = query.where('requesterId', '==', user.sub);
    }

    const snap = await query.get();
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    items.sort(
      (a: any, b: any) =>
        new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    return items;
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.REQUESTS, id).get();
    if (!doc.exists) throw new NotFoundException('Service request not found');
    return { id: doc.id, ...doc.data() };
  }

  async approve(id: string, user: any) {
    await this.findById(id);
    const now = new Date().toISOString();
    await this.firebaseService.doc(this.REQUESTS, id).update({
      status: ServiceRequestStatus.APPROVED,
      updatedAt: now,
      approvals: FirebaseService.arrayUnion({
        approverId: user.sub,
        approverName: user.displayName,
        status: 'APPROVED',
        decidedAt: now,
      }),
    });
    return this.findById(id);
  }

  async updateStatus(id: string, status: ServiceRequestStatus) {
    await this.findById(id);
    const updates: any = { status, updatedAt: new Date().toISOString() };
    if (status === ServiceRequestStatus.COMPLETED) {
      updates.completedAt = new Date().toISOString();
    }
    await this.firebaseService.doc(this.REQUESTS, id).update(updates);
    return this.findById(id);
  }
}

