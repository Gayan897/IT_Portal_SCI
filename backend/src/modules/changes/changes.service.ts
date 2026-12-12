import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { ChangeStatus, ChangeType, RiskLevel } from '../../common/interfaces/types';

@Injectable()
export class ChangesService {
  private readonly COLLECTION = 'change_requests';

  constructor(private firebaseService: FirebaseService) {}

  private async generateChangeNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'changes');

    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count }, { merge: true });
      return `CHG-${year}-${String(count).padStart(5, '0')}`;
    });
  }

  async create(data: any, user: any) {
    const changeNumber = await this.generateChangeNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const change = {
      id,
      changeNumber,
      title: data.title,
      description: data.description,
      type: data.type || ChangeType.NORMAL,
      status: ChangeStatus.SUBMITTED,
      priority: data.priority || 'P3',
      risk: data.risk || RiskLevel.MEDIUM,
      impact: data.impact || '',
      businessJustification: data.businessJustification || '',
      implementationPlan: data.implementationPlan || '',
      rollbackPlan: data.rollbackPlan || '',
      scheduledStartDate: data.scheduledStartDate || null,
      scheduledEndDate: data.scheduledEndDate || null,
      actualStartDate: null,
      actualEndDate: null,
      relatedTicketIds: data.relatedTicketIds || [],
      relatedIncidentIds: data.relatedIncidentIds || [],
      requestedById: user.sub,
      requestedByName: user.displayName,
      approvals: [],
      cabRequired: data.type !== ChangeType.STANDARD,
      cabApproval: null,
      postReviewNotes: '',
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(change);
    return change;
  }

  async findAll(status?: string) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);
    if (status) query = query.where('status', '==', status);
    query = query.orderBy('createdAt', 'desc');
    const snap = await query.get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) throw new NotFoundException('Change request not found');
    return { id: doc.id, ...doc.data() };
  }

  async approve(id: string, user: any, notes?: string) {
    const chg: any = await this.findById(id);
    const approval = {
      approverId: user.sub,
      approverName: user.displayName,
      status: 'APPROVED',
      comments: notes || '',
      decidedAt: new Date().toISOString(),
    };

    const newApprovals = [...(chg.approvals || []), approval];
    await this.firebaseService.doc(this.COLLECTION, id).update({
      approvals: newApprovals,
      status: ChangeStatus.APPROVED,
      updatedAt: new Date().toISOString(),
    });

    return this.findById(id);
  }

  async reject(id: string, user: any, notes?: string) {
    const chg: any = await this.findById(id);
    const approval = {
      approverId: user.sub,
      approverName: user.displayName,
      status: 'REJECTED',
      comments: notes || '',
      decidedAt: new Date().toISOString(),
    };

    const newApprovals = [...(chg.approvals || []), approval];
    await this.firebaseService.doc(this.COLLECTION, id).update({
      approvals: newApprovals,
      status: ChangeStatus.REJECTED,
      updatedAt: new Date().toISOString(),
    });

    return this.findById(id);
  }

  async updateStatus(id: string, newStatus: ChangeStatus) {
    await this.findById(id);
    const updates: any = { status: newStatus, updatedAt: new Date().toISOString() };
    if (newStatus === ChangeStatus.IMPLEMENTING) {
      updates.actualStartDate = new Date().toISOString();
    } else if (newStatus === ChangeStatus.COMPLETED) {
      updates.actualEndDate = new Date().toISOString();
    }
    await this.firebaseService.doc(this.COLLECTION, id).update(updates);
    return this.findById(id);
  }
}

