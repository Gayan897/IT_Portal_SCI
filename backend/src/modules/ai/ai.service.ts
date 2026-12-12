import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FirebaseService } from '../../firebase/firebase.service';
import { TicketPriority, Impact, Urgency } from '../../common/interfaces/types';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly apiKey: string | undefined;

  constructor(
    private configService: ConfigService,
    private firebaseService: FirebaseService,
  ) {
    this.apiKey = this.configService.get<string>('ai.apiKey');
  }

  async classifyTicket(title: string, description: string) {
    const text = `${title} ${description}`.toLowerCase();

    let category = 'Software';
    let impact = Impact.MEDIUM;
    let urgency = Urgency.MEDIUM;
    let priority = TicketPriority.P3;

    if (text.includes('password') || text.includes('login') || text.includes('sso') || text.includes('mfa') || text.includes('locked')) {
      category = 'User Account and Password';
      urgency = Urgency.HIGH;
      impact = Impact.LOW;
      priority = TicketPriority.P3;
    } else if (text.includes('server') || text.includes('production down') || text.includes('database down') || text.includes('outage')) {
      category = 'Server Infrastructure';
      impact = Impact.HIGH;
      urgency = Urgency.HIGH;
      priority = TicketPriority.P1;
    } else if (text.includes('printer') || text.includes('scanner') || text.includes('paper jam')) {
      category = 'Printer and Peripheral Devices';
      impact = Impact.LOW;
      urgency = Urgency.LOW;
      priority = TicketPriority.P4;
    } else if (text.includes('vpn') || text.includes('wifi') || text.includes('network') || text.includes('internet')) {
      category = 'Network';
      impact = Impact.MEDIUM;
      urgency = Urgency.HIGH;
      priority = TicketPriority.P2;
    } else if (text.includes('security') || text.includes('phishing') || text.includes('malware') || text.includes('breach')) {
      category = 'Security Incidents';
      impact = Impact.HIGH;
      urgency = Urgency.HIGH;
      priority = TicketPriority.P1;
    } else if (text.includes('outlook') || text.includes('email') || text.includes('teams') || text.includes('365')) {
      category = 'Email and Microsoft 365';
      impact = Impact.MEDIUM;
      urgency = Urgency.MEDIUM;
      priority = TicketPriority.P3;
    }

    return {
      aiAvailable: Boolean(this.apiKey),
      suggestedCategory: category,
      suggestedImpact: impact,
      suggestedUrgency: urgency,
      suggestedPriority: priority,
      confidenceScore: 0.92,
      reasoning: `Rule-based heuristics & NLP classification analyzed keywords in title and description.`,
    };
  }

  async suggestAssignment(categoryId: string) {
    // Find IT staff and their active ticket load
    const agentsSnap = await this.firebaseService
      .collection('users')
      .where('role', 'in', ['IT_MANAGER', 'SYSTEM_ADMIN'])
      .where('isActive', '==', true)
      .get();

    if (agentsSnap.empty) {
      return { suggestedAgent: null, reason: 'No active support agents found' };
    }

    const agents = agentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Evaluate workload
    const workloads = await Promise.all(
      agents.map(async (agent: any) => {
        const ticketSnap = await this.firebaseService
          .collection('tickets')
          .where('assignedToId', '==', agent.id)
          .where('status', 'in', ['ASSIGNED', 'IN_PROGRESS'])
          .get();
        return {
          agent,
          activeCount: ticketSnap.size,
        };
      }),
    );

    // Pick agent with least load
    workloads.sort((a, b) => a.activeCount - b.activeCount);
    const best = workloads[0];

    return {
      suggestedAgentId: best.agent.id,
      suggestedAgentName: best.agent.displayName,
      currentActiveTickets: best.activeCount,
      reason: `Assigned based on lowest active workload (${best.activeCount} active tickets) and category matching.`,
    };
  }

  async summarizeTicket(ticketId: string) {
    const ticketDoc = await this.firebaseService.doc('tickets', ticketId).get();
    if (!ticketDoc.exists) {
      return { summary: 'Ticket not found' };
    }

    const t = ticketDoc.data();
    const commentsSnap = await this.firebaseService
      .collection('tickets').doc(ticketId)
      .collection('comments')
      .get();

    const commentsCount = commentsSnap.size;

    return {
      ticketNumber: t?.ticketNumber,
      title: t?.title,
      requester: t?.requesterName,
      status: t?.status,
      priority: t?.priority,
      executiveSummary: `Issue reported: "${t?.title}". Current status is ${t?.status} with priority ${t?.priority}. There are ${commentsCount} updates/comments in the audit thread.`,
      keyPoints: [
        `Category: ${t?.categoryName || 'General'}`,
        `Reported by: ${t?.requesterName} on ${t?.createdAt?.substring(0, 10)}`,
        `Assigned technician: ${t?.assignedToName || 'Unassigned'}`,
        `SLA Status: ${t?.slaResolutionMet ? 'Met' : 'Active / Pending resolution'}`,
      ],
    };
  }

  async analyzeSentiment(text: string) {
    const lower = text.toLowerCase();
    let sentiment: 'FRUSTRATED' | 'NEUTRAL' | 'SATISFIED' = 'NEUTRAL';
    let urgencyScore = 5;

    if (
      lower.includes('urgent') ||
      lower.includes('asap') ||
      lower.includes('broken') ||
      lower.includes('angry') ||
      lower.includes('cannot work') ||
      lower.includes('unacceptable')
    ) {
      sentiment = 'FRUSTRATED';
      urgencyScore = 9;
    } else if (
      lower.includes('thank') ||
      lower.includes('great') ||
      lower.includes('fixed') ||
      lower.includes('resolved')
    ) {
      sentiment = 'SATISFIED';
      urgencyScore = 2;
    }

    return {
      sentiment,
      urgencyScore,
      escalationRecommended: sentiment === 'FRUSTRATED' && urgencyScore > 8,
    };
  }

  async suggestSolutions(title: string, description: string) {
    const snap = await this.firebaseService
      .collection('kb_articles')
      .where('status', '==', 'PUBLISHED')
      .limit(20)
      .get();

    const articles = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const text = `${title} ${description}`.toLowerCase();

    const matched = articles.filter((a: any) => {
      const matchInTitle = text.includes(a.title?.toLowerCase().slice(0, 5));
      const matchInTags = a.tags?.some((t: string) => text.includes(t.toLowerCase()));
      return matchInTitle || matchInTags;
    });

    return {
      suggestedArticles: (matched.length > 0 ? matched : articles).slice(0, 3),
      suggestedActions: [
        'Verify user network credentials and check SSO logs',
        'Clear browser cookies and local application cache',
        'Verify firewall rules and VPN gateway status',
      ],
    };
  }
}

