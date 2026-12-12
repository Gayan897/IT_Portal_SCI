import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { ProblemStatus, TicketPriority } from '../../common/interfaces/types';

@Injectable()
export class ProblemsService {
  private readonly COLLECTION = 'problems';
  private readonly KNOWN_ERRORS = 'known_errors';

  constructor(private firebaseService: FirebaseService) {}

  private async generateProblemNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'problems');

    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count }, { merge: true });
      return `PRB-${year}-${String(count).padStart(5, '0')}`;
    });
  }

  async create(data: any, user: any) {
    const problemNumber = await this.generateProblemNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const problem = {
      id,
      problemNumber,
      title: data.title,
      description: data.description,
      status: ProblemStatus.OPEN,
      priority: data.priority || TicketPriority.P3,
      rootCause: data.rootCause || '',
      workaround: data.workaround || '',
      permanentFix: data.permanentFix || '',
      relatedIncidentIds: data.relatedIncidentIds || [],
      relatedTicketIds: data.relatedTicketIds || [],
      assignedToId: data.assignedToId || user.sub,
      assignedToName: data.assignedToName || user.displayName,
      createdById: user.sub,
      createdByName: user.displayName,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(problem);
    return problem;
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
    if (!doc.exists) throw new NotFoundException('Problem record not found');
    return { id: doc.id, ...doc.data() };
  }

  async update(id: string, data: any) {
    await this.findById(id);
    const updates: any = { ...data, updatedAt: new Date().toISOString() };
    if (data.status === ProblemStatus.RESOLVED) {
      updates.resolvedAt = new Date().toISOString();
    }
    await this.firebaseService.doc(this.COLLECTION, id).update(updates);

    // If marked as KNOWN_ERROR, sync to known errors collection
    if (data.status === ProblemStatus.KNOWN_ERROR && data.workaround) {
      const keId = this.firebaseService.generateId(this.KNOWN_ERRORS);
      await this.firebaseService.doc(this.KNOWN_ERRORS, keId).set({
        id: keId,
        problemId: id,
        title: data.title,
        description: data.description,
        workaround: data.workaround,
        status: 'PUBLISHED',
        createdAt: new Date().toISOString(),
      });
    }

    return this.findById(id);
  }

  async getKnownErrors() {
    const snap = await this.firebaseService
      .collection(this.KNOWN_ERRORS)
      .orderBy('createdAt', 'desc')
      .get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
}

