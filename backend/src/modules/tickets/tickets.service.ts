import {
  Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger, Inject, forwardRef,
} from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import {
  TicketStatus, TicketPriority, Impact, Urgency,
  Role, NotificationType, VALID_TICKET_TRANSITIONS, PRIORITY_MATRIX,
} from '../../common/interfaces/types';
import { SlaService } from '../sla/sla.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { TicketFilterDto } from './dto/ticket-filter.dto';

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);
  private readonly COLLECTION = 'tickets';
  private readonly statsCache = new Map<string, { at: number; data: Record<string, number> }>();
  private staffSlowStatsCache: {
    at: number;
    unassigned: number;
    overdue: number;
    openAssignedByUser: Record<string, number>;
  } | null = null;

  constructor(
    private firebaseService: FirebaseService,
    @Inject(forwardRef(() => SlaService)) private slaService: SlaService,
    @Inject(forwardRef(() => NotificationsService)) private notificationsService: NotificationsService,
  ) {}

  /** Generate ticket number: INC-2026-00001 */
  private async generateTicketNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'tickets');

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

  async create(dto: CreateTicketDto, user: any) {
    const ticketNumber = await this.generateTicketNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    // Auto-calculate priority from impact + urgency
    const priority = dto.priority || PRIORITY_MATRIX[dto.impact][dto.urgency];

    const ticket: any = {
      id,
      ticketNumber,
      title: dto.title,
      description: dto.description,
      requesterId: user.sub,
      requesterName: dto.requesterName || user.displayName || 'Employee',
      requesterEmail: dto.requesterEmail || user.email || '',
      company: dto.company || user.company || '',
      departmentId: dto.departmentId || user.departmentId || '',
      departmentName: dto.departmentName || '',
      categoryId: dto.categoryId,
      categoryName: dto.categoryName || '',
      subcategory: dto.subcategory || '',
      priority,
      impact: dto.impact,
      urgency: dto.urgency,
      status: TicketStatus.NEW,
      supportGroupId: dto.supportGroupId || '',
      supportGroupName: dto.supportGroupName || '',
      assignedToId: '',
      assignedToName: '',
      dueDate: dto.dueDate || null,
      channel: dto.channel || 'web',
      timeSpentMinutes: dto.timeSpentMinutes || 0,
      ccEmails: dto.ccEmails || [],
      slaResponseDeadline: null,
      slaResolutionDeadline: null,
      slaResponseMet: null,
      slaResolutionMet: null,
      slaPaused: false,
      slaPausedAt: null,
      slaTotalPausedMs: 0,
      firstResponseAt: null,
      resolvedAt: null,
      closedAt: null,
      incidentId: '',
      assetIds: dto.assetIds || [],
      tags: dto.tags || [],
      attachments: dto.attachments || [],
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(ticket);

    // Save initial attachments into subcollection if provided
    if (dto.attachments && Array.isArray(dto.attachments) && dto.attachments.length > 0) {
      for (const att of dto.attachments) {
        const attachRef = this.firebaseService
          .collection(this.COLLECTION).doc(id)
          .collection('attachments').doc();
        await attachRef.set({
          id: attachRef.id,
          ticketId: id,
          fileName: att.fileName || att.name || 'photo.jpg',
          fileUrl: att.fileUrl || att.url,
          fileSize: att.fileSize || att.size || 0,
          mimeType: att.mimeType || att.type || 'image/jpeg',
          uploadedById: user.sub,
          uploadedByName: user.displayName,
          createdAt: now,
        });
      }
    }

    // Create SLA record
    try {
      const slaRecord = await this.slaService.createSlaRecord(ticket);
      if (slaRecord) {
        await this.firebaseService.doc(this.COLLECTION, id).update({
          slaResponseDeadline: slaRecord.responseDeadline,
          slaResolutionDeadline: slaRecord.resolutionDeadline,
        });
        ticket.slaResponseDeadline = slaRecord.responseDeadline;
        ticket.slaResolutionDeadline = slaRecord.resolutionDeadline;
      }
    } catch (err) {
      this.logger.warn(`Failed to create SLA record for ticket ${ticketNumber}: ${err.message}`);
    }

    // Log activity
    await this.addActivity(id, {
      action: 'CREATED',
      field: 'status',
      oldValue: '',
      newValue: TicketStatus.NEW,
      performedById: user.sub,
      performedByName: user.displayName,
    });

    // Notify IT Staff (IT Manager & IT Assistant) and SysAdmin immediately
    try {
      const staffSnap = await this.firebaseService.collection('users').get();
      const staffRecipients = staffSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter(
          (u: any) =>
            [Role.IT_MANAGER, Role.IT_ASSISTANT, Role.SYSTEM_ADMIN].includes(u.role) &&
            u.isActive !== false,
        );

      for (const staff of staffRecipients) {
        this.notificationsService
          .sendNotification({
            type: NotificationType.TICKET_CREATED,
            title: `New Ticket: ${ticketNumber}`,
            message: `${user.displayName || dto.requesterName || 'Employee'} submitted: ${dto.title}`,
            referenceId: id,
            referenceType: 'ticket',
            userId: staff.id,
          })
          .catch(() => {});
      }
    } catch (err: any) {
      this.logger.warn(`Failed to broadcast new ticket notification: ${err.message}`);
    }

    // Also notify the submitting employee
    this.notificationsService
      .sendNotification({
        type: NotificationType.TICKET_CREATED,
        title: 'Ticket Submitted',
        message: `Your ticket ${ticketNumber} has been submitted to the IT team.`,
        referenceId: id,
        referenceType: 'ticket',
        userId: user.sub,
      })
      .catch(() => {});

    return ticket;
  }

  async findAll(filters: TicketFilterDto, user: any) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    // Apply RBAC-based filtering
    switch (user.role) {
      case Role.EMPLOYEE:
      case Role.HOD:
        query = query.where('requesterId', '==', user.sub);
        break;
      case Role.IT_MANAGER:
      case Role.IT_ASSISTANT:
      case Role.SYSTEM_ADMIN:
      default:
        // Operational staff see all tickets
        break;
    }

    const snapshot = await query.get();
    const allAccessibleTickets = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    const nowIso = new Date().toISOString();

    // Scope by organization / department / sender before computing queue counts so scoped views have accurate badges
    let scopedTickets = [...allAccessibleTickets];

    if (filters.departmentId) {
      scopedTickets = scopedTickets.filter(
        (t: any) =>
          t.departmentId === filters.departmentId ||
          (t.departmentName || '').toLowerCase() === filters.departmentId!.toLowerCase(),
      );
    }
    if (filters.departmentName) {
      const targetDept = filters.departmentName.trim().toLowerCase();
      scopedTickets = scopedTickets.filter(
        (t: any) => (t.departmentName || 'Unassigned / General').trim().toLowerCase() === targetDept,
      );
    }
    if (filters.company) {
      const targetComp = filters.company.trim().toLowerCase();
      scopedTickets = scopedTickets.filter(
        (t: any) => (t.company || '').trim().toLowerCase() === targetComp,
      );
    }
    if (filters.requesterId || filters.requesterEmail || filters.requesterName) {
      const rId = filters.requesterId?.trim();
      const rEmail = filters.requesterEmail?.trim().toLowerCase();
      const rName = filters.requesterName?.trim().toLowerCase();
      scopedTickets = scopedTickets.filter((t: any) => {
        if (rId && t.requesterId === rId) return true;
        if (rEmail && (t.requesterEmail || '').trim().toLowerCase() === rEmail) return true;
        if (rName && (t.requesterName || '').trim().toLowerCase() === rName) return true;
        return false;
      });
    }

    // Compute Spiceworks queue counts across scoped tickets
    const isClosedStatus = (status: string) => ['RESOLVED', 'CLOSED', 'CANCELLED'].includes(status);
    const counts = {
      open: 0,
      myTickets: 0,
      unassigned: 0,
      waiting: 0,
      overdue: 0,
      closed: 0,
      all: scopedTickets.length,
    };

    scopedTickets.forEach((t: any) => {
      const open = !isClosedStatus(t.status);
      if (open) {
        counts.open++;
        if (t.assignedToId === user.sub) counts.myTickets++;
        if (!t.assignedToId) counts.unassigned++;
        if (t.status === TicketStatus.PENDING) counts.waiting++;
        if (
          t.priority === TicketPriority.P1 ||
          t.status === TicketStatus.ESCALATED ||
          (t.dueDate && t.dueDate < nowIso.slice(0, 10)) ||
          (t.slaResolutionDeadline && t.slaResolutionDeadline < nowIso)
        ) {
          counts.overdue++;
        }
      } else {
        counts.closed++;
      }
    });

    let tickets = [...scopedTickets];

    // View preset filtering (Spiceworks style views)
    const view = filters.view;
    if (view === 'open' || view === 'all_open') {
      tickets = tickets.filter((t: any) => !isClosedStatus(t.status));
    } else if (view === 'my_tickets' || view === 'my_assigned') {
      tickets = tickets.filter(
        (t: any) => !isClosedStatus(t.status) && t.assignedToId === user.sub,
      );
    } else if (view === 'unassigned') {
      tickets = tickets.filter((t: any) => !isClosedStatus(t.status) && !t.assignedToId);
    } else if (view === 'waiting' || view === 'pending') {
      tickets = tickets.filter((t: any) => t.status === TicketStatus.PENDING);
    } else if (view === 'overdue' || view === 'critical') {
      tickets = tickets.filter(
        (t: any) =>
          !isClosedStatus(t.status) &&
          (t.priority === TicketPriority.P1 ||
            t.status === TicketStatus.ESCALATED ||
            (t.dueDate && t.dueDate < nowIso.slice(0, 10)) ||
            (t.slaResolutionDeadline && t.slaResolutionDeadline < nowIso)),
      );
    } else if (view === 'closed' || view === 'resolved') {
      tickets = tickets.filter((t: any) => isClosedStatus(t.status));
    }

    // Explicit attribute filters
    if (filters.status) {
      tickets = tickets.filter((t: any) => t.status === filters.status);
    }
    if (filters.priority) {
      tickets = tickets.filter((t: any) => t.priority === filters.priority);
    }
    if (filters.categoryId) {
      tickets = tickets.filter(
        (t: any) => t.categoryId === filters.categoryId || t.categoryName === filters.categoryId,
      );
    }
    if (filters.assignedToId) {
      tickets = tickets.filter((t: any) => t.assignedToId === filters.assignedToId);
    }
    if (filters.unassigned === 'true') {
      tickets = tickets.filter((t: any) => !t.assignedToId);
    }

    // Search filter across key fields
    if (filters.search) {
      const term = filters.search.toLowerCase();
      tickets = tickets.filter(
        (t: any) =>
          t.ticketNumber?.toLowerCase().includes(term) ||
          t.title?.toLowerCase().includes(term) ||
          t.description?.toLowerCase().includes(term) ||
          t.requesterName?.toLowerCase().includes(term) ||
          t.requesterEmail?.toLowerCase().includes(term) ||
          t.assignedToName?.toLowerCase().includes(term) ||
          t.categoryName?.toLowerCase().includes(term) ||
          t.departmentName?.toLowerCase().includes(term),
      );
    }

    // Date range filter
    if (filters.startDate) {
      tickets = tickets.filter((t: any) => t.createdAt >= filters.startDate!);
    }
    if (filters.endDate) {
      tickets = tickets.filter((t: any) => t.createdAt <= filters.endDate!);
    }

    // Sorting (default: updated_at-desc matching Spiceworks Open Tickets default)
    const sort = filters.sort || 'updated_at-desc';
    const [sortField, sortDirRaw] = sort.split('-');
    const dir = sortDirRaw === 'asc' ? 1 : -1;
    const priorityRank: Record<string, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };

    tickets.sort((a: any, b: any) => {
      switch (sortField) {
        case 'updated_at':
          return (
            (new Date(a.updatedAt || a.createdAt || 0).getTime() -
              new Date(b.updatedAt || b.createdAt || 0).getTime()) *
            dir
          );
        case 'created_at':
          return (
            (new Date(a.createdAt || 0).getTime() -
              new Date(b.createdAt || 0).getTime()) *
            dir
          );
        case 'priority':
          return ((priorityRank[a.priority] || 9) - (priorityRank[b.priority] || 9)) * dir;
        case 'ticketNumber':
          return String(a.ticketNumber || '').localeCompare(String(b.ticketNumber || '')) * dir;
        case 'status':
          return String(a.status || '').localeCompare(String(b.status || '')) * dir;
        case 'assignee':
          return String(a.assignedToName || 'zzz').localeCompare(String(b.assignedToName || 'zzz')) * dir;
        case 'title':
          return String(a.title || '').localeCompare(String(b.title || '')) * dir;
        default:
          return (
            (new Date(a.updatedAt || a.createdAt || 0).getTime() -
              new Date(b.updatedAt || b.createdAt || 0).getTime()) *
            dir
          );
      }
    });

    // Pagination
    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const total = tickets.length;
    const start = (page - 1) * limit;
    const paged = tickets.slice(start, start + limit);

    return {
      data: paged,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      counts,
    };
  }

  async findById(id: string, user?: any) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) throw new NotFoundException('Ticket not found');

    const ticket: any = { id: doc.id, ...doc.data() };

    // RBAC check: Employee & HOD can only view their own tickets
    if (user && (user.role === Role.EMPLOYEE || user.role === Role.HOD) && ticket.requesterId !== user.sub) {
      throw new ForbiddenException('You do not have permission to view this ticket');
    }

    // Get comments
    const commentsSnap = await this.firebaseService
      .collection(this.COLLECTION).doc(id)
      .collection('comments')
      .orderBy('createdAt', 'asc')
      .get();
    let comments = commentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Employees and HODs cannot see internal notes
    if (user && (user.role === Role.EMPLOYEE || user.role === Role.HOD)) {
      comments = comments.filter((c: any) => !c.isInternal);
    }
    ticket.comments = comments;

    // Get attachments
    const attachSnap = await this.firebaseService
      .collection(this.COLLECTION).doc(id)
      .collection('attachments')
      .orderBy('createdAt', 'desc')
      .get();
    ticket.attachments = attachSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Get activities
    const actSnap = await this.firebaseService
      .collection(this.COLLECTION).doc(id)
      .collection('activities')
      .orderBy('createdAt', 'desc')
      .get();
    let activities = actSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (user && (user.role === Role.EMPLOYEE || user.role === Role.HOD)) {
      activities = activities.filter((a: any) => a.action !== 'INTERNAL_NOTE_ADDED');
    }
    ticket.activities = activities;

    return ticket;
  }

  async update(id: string, dto: UpdateTicketDto, user: any) {
    const ticket = await this.findById(id);
    const changes: any[] = [];
    const updates: any = { updatedAt: new Date().toISOString() };

    // Track field changes for audit
    for (const [key, value] of Object.entries(dto)) {
      if (value !== undefined && (ticket as any)[key] !== value) {
        changes.push({ field: key, oldValue: (ticket as any)[key], newValue: value });
        (updates as any)[key] = value;
      }
    }

    if (Object.keys(updates).length <= 1) {
      return ticket; // Only updatedAt, no real changes
    }

    await this.firebaseService.doc(this.COLLECTION, id).update(updates);

    // Log each change as activity
    for (const change of changes) {
      await this.addActivity(id, {
        action: 'UPDATED',
        field: change.field,
        oldValue: String(change.oldValue ?? ''),
        newValue: String(change.newValue ?? ''),
        performedById: user.sub,
        performedByName: user.displayName,
      });
    }

    return this.findById(id);
  }

  async changeStatus(id: string, newStatus: TicketStatus, user: any, reason?: string) {
    const ticket: any = await this.findById(id);
    const currentStatus = ticket.status as TicketStatus;

    // Validate state transition
    const validTransitions = VALID_TICKET_TRANSITIONS[currentStatus];
    if (!validTransitions.includes(newStatus)) {
      throw new BadRequestException(
        `Cannot transition from ${currentStatus} to ${newStatus}. Valid transitions: ${validTransitions.join(', ')}`,
      );
    }

    const updates: any = {
      status: newStatus,
      updatedAt: new Date().toISOString(),
    };

    // Handle specific transitions
    switch (newStatus) {
      case TicketStatus.RESOLVED:
        updates.resolvedAt = new Date().toISOString();
        break;
      case TicketStatus.CLOSED:
        updates.closedAt = new Date().toISOString();
        break;
      case TicketStatus.PENDING:
        updates.slaPaused = true;
        updates.slaPausedAt = new Date().toISOString();
        await this.slaService.pauseSla(id).catch(() => {});
        break;
      case TicketStatus.IN_PROGRESS:
        if (currentStatus === TicketStatus.PENDING) {
          updates.slaPaused = false;
          await this.slaService.resumeSla(id).catch(() => {});
        }
        break;
      case TicketStatus.REOPENED:
        updates.resolvedAt = null;
        updates.closedAt = null;
        break;
    }

    await this.firebaseService.doc(this.COLLECTION, id).update(updates);

    // Log activity
    await this.addActivity(id, {
      action: 'STATUS_CHANGED',
      field: 'status',
      oldValue: currentStatus,
      newValue: newStatus,
      performedById: user.sub,
      performedByName: user.displayName,
    });

    // Notify ticket requester
    this.notificationsService.sendNotification({
      type: 'TICKET_UPDATED',
      title: `Ticket ${ticket.ticketNumber} - Status Changed`,
      message: `Status changed from ${currentStatus} to ${newStatus}${reason ? ': ' + reason : ''}`,
      referenceId: id,
      referenceType: 'ticket',
      userId: ticket.requesterId,
    }).catch(() => {});

    return this.findById(id);
  }

  async assign(id: string, assignedToId: string, assignedToName: string, user: any) {
    const ticket: any = await this.findById(id);
    const now = new Date().toISOString();
    const isUnassign = !assignedToId;

    await this.firebaseService.doc(this.COLLECTION, id).update({
      assignedToId: assignedToId || '',
      assignedToName: assignedToName || '',
      status: isUnassign
        ? (ticket.status === TicketStatus.ASSIGNED ? TicketStatus.NEW : ticket.status)
        : (ticket.status === TicketStatus.NEW ? TicketStatus.ASSIGNED : ticket.status),
      updatedAt: now,
    });

    // Record first response time on first assignment
    if (!isUnassign && !ticket.firstResponseAt) {
      await this.firebaseService.doc(this.COLLECTION, id).update({
        firstResponseAt: now,
      });
      await this.slaService.recordResponse(id).catch(() => {});
    }

    await this.addActivity(id, {
      action: isUnassign ? 'UNASSIGNED' : 'ASSIGNED',
      field: 'assignedTo',
      oldValue: ticket.assignedToName || 'Unassigned',
      newValue: assignedToName || 'Unassigned',
      performedById: user.sub,
      performedByName: user.displayName,
    });

    // Notify assigned agent
    if (!isUnassign && assignedToId !== user.sub) {
      this.notificationsService.sendNotification({
        type: 'TICKET_ASSIGNED',
        title: `Ticket Assigned: ${ticket.ticketNumber}`,
        message: `You have been assigned ticket: ${ticket.title}`,
        referenceId: id,
        referenceType: 'ticket',
        userId: assignedToId,
      }).catch(() => {});
    }

    return this.findById(id);
  }

  async bulkUpdate(
    payload: {
      ticketIds: string[];
      action: 'assign' | 'status' | 'priority';
      assignedToId?: string;
      assignedToName?: string;
      status?: TicketStatus;
      priority?: TicketPriority;
      reason?: string;
    },
    user: any,
  ) {
    const results = { updated: 0, skipped: 0 };
    if (!Array.isArray(payload.ticketIds) || payload.ticketIds.length === 0) {
      return results;
    }

    for (const id of payload.ticketIds) {
      try {
        if (payload.action === 'assign') {
          await this.assign(id, payload.assignedToId || '', payload.assignedToName || '', user);
          results.updated++;
        } else if (payload.action === 'status' && payload.status) {
          await this.changeStatus(id, payload.status, user, payload.reason);
          results.updated++;
        } else if (payload.action === 'priority' && payload.priority) {
          await this.update(id, { priority: payload.priority }, user);
          results.updated++;
        } else {
          results.skipped++;
        }
      } catch {
        results.skipped++;
      }
    }

    return results;
  }

  async escalate(id: string, user: any, reason: string) {
    return this.changeStatus(id, TicketStatus.ESCALATED, user, reason);
  }

  async addComment(
    ticketId: string,
    data: { content: string; isInternal: boolean },
    user: any,
  ) {
    const ticket = await this.findById(ticketId, user); // verify ticket exists and user has access

    // Employees and HODs can never make internal notes
    const isInternal = (user.role === Role.EMPLOYEE || user.role === Role.HOD) ? false : (data.isInternal || false);

    const commentRef = this.firebaseService
      .collection(this.COLLECTION).doc(ticketId)
      .collection('comments').doc();

    const now = new Date().toISOString();
    const comment = {
      id: commentRef.id,
      ticketId,
      authorId: user.sub,
      authorName: user.displayName,
      content: data.content,
      isInternal,
      createdAt: now,
    };

    await commentRef.set(comment);

    const ticketUpdates: any = { updatedAt: now };
    if (!isInternal && !ticket.firstResponseAt && ![Role.EMPLOYEE, Role.HOD].includes(user.role)) {
      ticketUpdates.firstResponseAt = now;
      await this.slaService.recordResponse(ticketId).catch(() => {});
    }
    await this.firebaseService.doc(this.COLLECTION, ticketId).update(ticketUpdates);

    await this.addActivity(ticketId, {
      action: isInternal ? 'INTERNAL_NOTE_ADDED' : 'COMMENT_ADDED',
      field: 'comments',
      oldValue: '',
      newValue: data.content.substring(0, 100),
      performedById: user.sub,
      performedByName: user.displayName,
    });

    // Notify counterpart on public comment
    if (!isInternal) {
      if (user.sub !== ticket.requesterId && ticket.requesterId) {
        this.notificationsService.sendNotification({
          type: NotificationType.TICKET_COMMENTED,
          title: `New Reply on ${ticket.ticketNumber}`,
          message: `${user.displayName}: ${data.content.substring(0, 80)}`,
          referenceId: ticketId,
          referenceType: 'ticket',
          userId: ticket.requesterId,
        }).catch(() => {});
      } else if (ticket.assignedToId && user.sub !== ticket.assignedToId) {
        this.notificationsService.sendNotification({
          type: NotificationType.TICKET_COMMENTED,
          title: `Requester Replied on ${ticket.ticketNumber}`,
          message: `${user.displayName}: ${data.content.substring(0, 80)}`,
          referenceId: ticketId,
          referenceType: 'ticket',
          userId: ticket.assignedToId,
        }).catch(() => {});
      }
    }

    return comment;
  }

  async addAttachment(ticketId: string, fileData: any, user: any) {
    await this.findById(ticketId, user);

    const attachRef = this.firebaseService
      .collection(this.COLLECTION).doc(ticketId)
      .collection('attachments').doc();

    const now = new Date().toISOString();
    const attachment = {
      id: attachRef.id,
      ticketId,
      fileName: fileData.fileName || 'attachment',
      fileUrl: fileData.fileUrl,
      fileSize: fileData.fileSize || 0,
      mimeType: fileData.mimeType || 'application/octet-stream',
      uploadedById: user.sub,
      uploadedByName: user.displayName,
      createdAt: now,
    };

    await attachRef.set(attachment);
    await this.firebaseService.doc(this.COLLECTION, ticketId).update({ updatedAt: now });
    return attachment;
  }

  private async addActivity(ticketId: string, data: any) {
    const actRef = this.firebaseService
      .collection(this.COLLECTION).doc(ticketId)
      .collection('activities').doc();

    await actRef.set({
      id: actRef.id,
      ticketId,
      ...data,
      createdAt: new Date().toISOString(),
    });
  }

  private createEmptyStatusCounts(): Record<string, number> {
    return {
      total: 0,
      NEW: 0,
      ASSIGNED: 0,
      IN_PROGRESS: 0,
      PENDING: 0,
      RESOLVED: 0,
      CLOSED: 0,
      REOPENED: 0,
      ESCALATED: 0,
      CANCELLED: 0,
      overdue: 0,
      unassigned: 0,
      allOpen: 0,
      myAssigned: 0,
    };
  }

  private async getStaffSlowStats() {
    const cached = this.staffSlowStatsCache;
    if (cached && Date.now() - cached.at < 30 * 60_000) {
      return cached;
    }
    try {
      const snapshot = await this.firebaseService.collection(this.COLLECTION).get();
      const now = new Date().toISOString();
      const openAssignedByUser: Record<string, number> = {};
      let unassigned = 0;
      let overdue = 0;

      snapshot.docs.forEach((doc) => {
        const data: any = doc.data();
        const isOpen = !['RESOLVED', 'CLOSED', 'CANCELLED'].includes(data.status);
        if (!isOpen) return;

        if (!data.assignedToId || data.status === TicketStatus.NEW) {
          unassigned++;
        }
        if (data.assignedToId) {
          openAssignedByUser[data.assignedToId] =
            (openAssignedByUser[data.assignedToId] || 0) + 1;
        }
        if (data.slaResolutionDeadline && data.slaResolutionDeadline < now) {
          overdue++;
        }
      });

      const entry = { at: Date.now(), unassigned, overdue, openAssignedByUser };
      this.staffSlowStatsCache = entry;
      return entry;
    } catch (err) {
      if (cached) return cached;
      throw err;
    }
  }

  /** Get ticket counts by status for dashboard and sidebar queues */
  async getStatusCounts(user: any) {
    const isEmployeeScope = user.role === Role.EMPLOYEE || user.role === Role.HOD;
    const cacheKey = `${isEmployeeScope ? 'user' : 'staff'}:${user.sub || 'anonymous'}`;
    const cached = this.statsCache.get(cacheKey);
    const ttlMs = isEmployeeScope ? 2 * 60_000 : 30_000;
    if (cached && Date.now() - cached.at < ttlMs) {
      return cached.data;
    }

    try {
      if (!isEmployeeScope) {
        // Aggregation count queries are billed at ~1 read per 1000 index entries
        // instead of reading every ticket document on each dashboard poll.
        const col = this.firebaseService.collection(this.COLLECTION);
        const statuses = Object.values(TicketStatus);
        const [totalRes, ...statusResults] = await Promise.all([
          col.count().get(),
          ...statuses.map((status) =>
            col.where('status', '==', status).count().get(),
          ),
        ]);

        const counts = this.createEmptyStatusCounts();
        counts.total = Number(totalRes.data().count || 0);
        statuses.forEach((status, index) => {
          counts[status] = Number(statusResults[index].data().count || 0);
        });
        counts.allOpen = Math.max(
          0,
          counts.total - counts.RESOLVED - counts.CLOSED - counts.CANCELLED,
        );

        // These remaining figures need a heavier pass, so refresh them only
        // every 30 minutes (and share the result across all IT staff).
        const slow = await this.getStaffSlowStats();
        counts.unassigned = slow.unassigned;
        counts.overdue = slow.overdue;
        counts.myAssigned = slow.openAssignedByUser[user.sub] || 0;

        this.statsCache.set(cacheKey, { at: Date.now(), data: counts });
        return counts;
      }

      const snapshot = await this.firebaseService
        .collection(this.COLLECTION)
        .where('requesterId', '==', user.sub)
        .get();
      const counts = this.createEmptyStatusCounts();
      const now = new Date().toISOString();
      snapshot.docs.forEach((doc) => {
        const data = doc.data();
        counts.total++;
        counts[data.status] = (counts[data.status] || 0) + 1;

        const isOpen = !['RESOLVED', 'CLOSED', 'CANCELLED'].includes(data.status);
        if (isOpen) {
          counts.allOpen++;
        }
        if (isOpen && (!data.assignedToId || data.status === TicketStatus.NEW)) {
          counts.unassigned++;
        }
        if (isOpen && data.assignedToId === user.sub) {
          counts.myAssigned++;
        }
        if (
          data.slaResolutionDeadline &&
          data.slaResolutionDeadline < now &&
          isOpen
        ) {
          counts.overdue++;
        }
      });

      this.statsCache.set(cacheKey, { at: Date.now(), data: counts });
      return counts;
    } catch (err) {
      // Serve the previous snapshot during transient Firestore/quota issues.
      if (cached) return cached.data;
      throw err;
    }
  }

  /** Get tickets by priority for reports */
  async getByPriority(user: any) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);
    if (user.role === Role.EMPLOYEE || user.role === Role.HOD) {
      query = query.where('requesterId', '==', user.sub);
    }
    const snapshot = await query.get();
    const counts: Record<string, number> = { P1: 0, P2: 0, P3: 0, P4: 0 };
    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      counts[data.priority] = (counts[data.priority] || 0) + 1;
    });
    return counts;
  }

  /** Get tickets by department */
  async getByDepartment() {
    const snapshot = await this.firebaseService.collection(this.COLLECTION).get();
    const isClosedStatus = (status: string) => ['RESOLVED', 'CLOSED', 'CANCELLED'].includes(status);
    const deptCounts: Record<
      string,
      {
        departmentId: string;
        name: string;
        company: string;
        count: number;
        total: number;
        open: number;
        unassigned: number;
        waiting: number;
        critical: number;
        closed: number;
        sendersCount: number;
        topSenders: Array<{
          requesterId: string;
          name: string;
          email: string;
          total: number;
          open: number;
        }>;
        lastUpdatedAt: string | null;
      }
    > = {};
    const deptSendersMap: Record<
      string,
      Record<string, { requesterId: string; name: string; email: string; total: number; open: number }>
    > = {};

    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      const deptName = (data.departmentName || 'Unassigned / General').trim();
      const companyName = (data.company || 'Company Wide').trim();
      const key = `${companyName.toLowerCase()}::${deptName.toLowerCase()}`;

      if (!deptCounts[key]) {
        deptCounts[key] = {
          departmentId: data.departmentId || '',
          name: deptName,
          company: companyName,
          count: 0,
          total: 0,
          open: 0,
          unassigned: 0,
          waiting: 0,
          critical: 0,
          closed: 0,
          sendersCount: 0,
          topSenders: [],
          lastUpdatedAt: null,
        };
        deptSendersMap[key] = {};
      }

      const bucket = deptCounts[key];
      bucket.count++;
      bucket.total++;
      const open = !isClosedStatus(data.status);
      if (open) {
        bucket.open++;
        if (!data.assignedToId) bucket.unassigned++;
        if (data.status === TicketStatus.PENDING) bucket.waiting++;
        if (data.priority === TicketPriority.P1 || data.status === TicketStatus.ESCALATED) {
          bucket.critical++;
        }
      } else {
        bucket.closed++;
      }

      // Track unique sender inside this department
      const senderEmail = (data.requesterEmail || '').trim().toLowerCase();
      const senderName = (data.requesterName || 'Unknown Staff').trim();
      const senderKey = senderEmail || data.requesterId || senderName.toLowerCase();
      if (!deptSendersMap[key][senderKey]) {
        deptSendersMap[key][senderKey] = {
          requesterId: data.requesterId || '',
          name: senderName,
          email: senderEmail,
          total: 0,
          open: 0,
        };
      }
      deptSendersMap[key][senderKey].total++;
      if (open) deptSendersMap[key][senderKey].open++;

      const updated = data.updatedAt || data.createdAt;
      if (updated && (!bucket.lastUpdatedAt || updated > bucket.lastUpdatedAt)) {
        bucket.lastUpdatedAt = updated;
      }
    });

    return Object.entries(deptCounts)
      .map(([key, bucket]) => {
        const senders = Object.values(deptSendersMap[key] || {}).sort((a, b) => b.total - a.total);
        return {
          ...bucket,
          sendersCount: senders.length,
          topSenders: senders,
        };
      })
      .sort((a, b) => {
        if (b.open !== a.open) return b.open - a.open;
        return b.total - a.total;
      });
  }

  /** Get ticket summary & history grouped by sent person (requester) */
  async getByRequester(filters?: { company?: string; departmentName?: string }) {
    const snapshot = await this.firebaseService.collection(this.COLLECTION).get();
    const isClosedStatus = (status: string) => ['RESOLVED', 'CLOSED', 'CANCELLED'].includes(status);

    const senderMap: Record<
      string,
      {
        key: string;
        requesterId: string;
        requesterName: string;
        requesterEmail: string;
        company: string;
        departmentName: string;
        total: number;
        open: number;
        waiting: number;
        critical: number;
        closed: number;
        lastTicketAt: string | null;
        lastTicketNumber: string;
        lastTicketTitle: string;
      }
    > = {};

    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      const comp = (data.company || 'Company Wide').trim();
      const dept = (data.departmentName || 'Unassigned / General').trim();

      if (filters?.company && comp.toLowerCase() !== filters.company.trim().toLowerCase()) {
        return;
      }
      if (filters?.departmentName && dept.toLowerCase() !== filters.departmentName.trim().toLowerCase()) {
        return;
      }

      const email = (data.requesterEmail || '').trim().toLowerCase();
      const name = (data.requesterName || 'Unknown Staff').trim();
      const key = email || data.requesterId || name.toLowerCase();

      if (!senderMap[key]) {
        senderMap[key] = {
          key,
          requesterId: data.requesterId || '',
          requesterName: name,
          requesterEmail: email,
          company: comp,
          departmentName: dept,
          total: 0,
          open: 0,
          waiting: 0,
          critical: 0,
          closed: 0,
          lastTicketAt: null,
          lastTicketNumber: '',
          lastTicketTitle: '',
        };
      }

      const bucket = senderMap[key];
      bucket.total++;
      const open = !isClosedStatus(data.status);
      if (open) {
        bucket.open++;
        if (data.status === TicketStatus.PENDING) bucket.waiting++;
        if (data.priority === TicketPriority.P1 || data.status === TicketStatus.ESCALATED) {
          bucket.critical++;
        }
      } else {
        bucket.closed++;
      }

      const ts = data.updatedAt || data.createdAt;
      if (ts && (!bucket.lastTicketAt || ts > bucket.lastTicketAt)) {
        bucket.lastTicketAt = ts;
        bucket.lastTicketNumber = data.ticketNumber || '';
        bucket.lastTicketTitle = data.title || '';
      }
    });

    return Object.values(senderMap).sort((a, b) => {
      return new Date(b.lastTicketAt || 0).getTime() - new Date(a.lastTicketAt || 0).getTime();
    });
  }

  /** Get ticket trends (daily counts for last N days) */
  async getTrends(days: number = 30) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const snapshot = await this.firebaseService
      .collection(this.COLLECTION)
      .where('createdAt', '>=', startDate.toISOString())
      .orderBy('createdAt', 'asc')
      .get();

    const dailyCounts: Record<string, number> = {};
    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      const date = data.createdAt.substring(0, 10); // YYYY-MM-DD
      dailyCounts[date] = (dailyCounts[date] || 0) + 1;
    });

    // Fill in missing days
    const result: { date: string; count: number }[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(startDate);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().substring(0, 10);
      result.push({ date: dateStr, count: dailyCounts[dateStr] || 0 });
    }

    return result;
  }
}

