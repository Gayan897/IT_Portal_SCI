import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { IncidentStatus, IncidentSeverity } from '../../common/interfaces/types';

@Injectable()
export class IncidentsService {
  private readonly COLLECTION = 'incidents';

  constructor(private firebaseService: FirebaseService) {}

  private async generateIncidentNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'incidents');

    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count }, { merge: true });
      return `INC-${year}-${String(count).padStart(5, '0')}`;
    });
  }

  async create(data: any, user: any) {
    const incidentNumber = await this.generateIncidentNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const incident = {
      id,
      incidentNumber,
      title: data.title,
      description: data.description,
      severity: data.severity || IncidentSeverity.MEDIUM,
      status: IncidentStatus.OPEN,
      isMajor: Boolean(data.isMajor),
      impactDescription: data.impactDescription || '',
      rootCause: data.rootCause || '',
      resolution: data.resolution || '',
      commanderId: data.commanderId || user.sub,
      commanderName: data.commanderName || user.displayName,
      affectedServices: data.affectedServices || [],
      relatedTicketIds: data.relatedTicketIds || [],
      problemId: data.problemId || null,
      createdById: user.sub,
      createdByName: user.displayName,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
      closedAt: null,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(incident);
    return incident;
  }

  async findAll(filters?: any) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    if (filters?.severity) {
      query = query.where('severity', '==', filters.severity);
    }
    if (filters?.status) {
      query = query.where('status', '==', filters.status);
    }
    if (filters?.isMajor !== undefined) {
      query = query.where('isMajor', '==', filters.isMajor === 'true' || filters.isMajor === true);
    }

    query = query.orderBy('createdAt', 'desc');
    const snap = await query.get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) throw new NotFoundException('Incident not found');
    return { id: doc.id, ...doc.data() };
  }

  async update(id: string, data: any) {
    await this.findById(id);
    const updates: any = { ...data, updatedAt: new Date().toISOString() };
    if (data.status === IncidentStatus.RESOLVED) {
      updates.resolvedAt = new Date().toISOString();
    } else if (data.status === IncidentStatus.CLOSED) {
      updates.closedAt = new Date().toISOString();
    }
    await this.firebaseService.doc(this.COLLECTION, id).update(updates);
    return this.findById(id);
  }

  async linkTickets(id: string, ticketIds: string[]) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).update({
      relatedTicketIds: FirebaseService.arrayUnion(...ticketIds),
      updatedAt: new Date().toISOString(),
    });
    return this.findById(id);
  }
}

