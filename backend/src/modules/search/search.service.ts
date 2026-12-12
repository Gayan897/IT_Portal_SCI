import { Injectable } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';

@Injectable()
export class SearchService {
  constructor(private firebaseService: FirebaseService) {}

  async globalSearch(term: string) {
    if (!term || term.trim().length === 0) {
      return { tickets: [], kb: [], assets: [], incidents: [] };
    }

    const t = term.toLowerCase().trim();

    // Query collections
    const [ticketsSnap, kbSnap, assetsSnap, incidentsSnap] = await Promise.all([
      this.firebaseService.collection('tickets').limit(50).get(),
      this.firebaseService.collection('kb_articles').where('status', '==', 'PUBLISHED').limit(50).get(),
      this.firebaseService.collection('assets').limit(50).get(),
      this.firebaseService.collection('incidents').limit(50).get(),
    ]);

    const tickets = ticketsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter(
        (item: any) =>
          item.ticketNumber?.toLowerCase().includes(t) ||
          item.title?.toLowerCase().includes(t) ||
          item.requesterName?.toLowerCase().includes(t) ||
          item.assignedToName?.toLowerCase().includes(t),
      )
      .slice(0, 5);

    const kb = kbSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter(
        (item: any) =>
          item.title?.toLowerCase().includes(t) ||
          item.articleNumber?.toLowerCase().includes(t) ||
          item.tags?.some((tag: string) => tag.toLowerCase().includes(t)),
      )
      .slice(0, 5);

    const assets = assetsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter(
        (item: any) =>
          item.assetTag?.toLowerCase().includes(t) ||
          item.name?.toLowerCase().includes(t) ||
          item.serialNumber?.toLowerCase().includes(t) ||
          item.assignedToName?.toLowerCase().includes(t),
      )
      .slice(0, 5);

    const incidents = incidentsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter(
        (item: any) =>
          item.incidentNumber?.toLowerCase().includes(t) ||
          item.title?.toLowerCase().includes(t),
      )
      .slice(0, 5);

    return { tickets, kb, assets, incidents };
  }
}

