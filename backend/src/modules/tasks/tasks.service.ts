import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  TaskStatus,
  TaskPriority,
  Role,
  NotificationType,
} from '../../common/interfaces/types';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);
  private readonly COLLECTION = 'daily_tasks';

  constructor(
    private firebaseService: FirebaseService,
    private notificationsService: NotificationsService,
  ) {}

  private async generateTaskNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'daily_tasks');

    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count }, { merge: true });
      return `TSK-${year}-${String(count).padStart(5, '0')}`;
    });
  }

  async getAssignees(user: any) {
    // If IT_ASSISTANT, they can only assign tasks to themselves
    if (user.role === Role.IT_ASSISTANT) {
      const userDoc = await this.firebaseService.doc('users', user.sub).get();
      const userData = userDoc.exists ? userDoc.data() : null;
      return [
        {
          id: user.sub,
          displayName: userData?.displayName || user.displayName || 'IT Assistant',
          email: userData?.email || user.email || 'it.assistant@sci.local',
          role: Role.IT_ASSISTANT,
          label: `${userData?.displayName || user.displayName || 'IT Assistant'} (IT Assistant - Myself)`,
          isSelf: true,
        },
      ];
    }

    // For IT_MANAGER or SYSTEM_ADMIN:
    // Query real users from Firestore users collection with roles IT_ASSISTANT or IT_MANAGER
    const snapshot = await this.firebaseService
      .collection('users')
      .where('role', 'in', [Role.IT_ASSISTANT, Role.IT_MANAGER])
      .where('isActive', '==', true)
      .get();

    const assignees = snapshot.docs.map((doc) => {
      const data = doc.data();
      const isSelf = doc.id === user.sub;
      const roleLabel =
        data.role === Role.IT_ASSISTANT ? 'IT Assistant' : 'IT Manager';
      const suffix = isSelf ? ' - Myself' : '';
      return {
        id: doc.id,
        displayName: data.displayName || 'User',
        email: data.email || '',
        role: data.role,
        label: `${data.displayName} (${roleLabel}${suffix})`,
        isSelf,
      };
    });

    // If current user is SYSTEM_ADMIN and not in list, add self
    if (
      user.role === Role.SYSTEM_ADMIN &&
      !assignees.some((a) => a.id === user.sub)
    ) {
      assignees.unshift({
        id: user.sub,
        displayName: user.displayName || 'Administrator',
        email: user.email || '',
        role: user.role,
        label: `${user.displayName || 'Administrator'} (SysAdmin - Myself)`,
        isSelf: true,
      });
    }

    return assignees;
  }

  async create(dto: CreateTaskDto, user: any) {
    const taskNumber = await this.generateTaskNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();
    const todayStr = now.split('T')[0];

    const plainChecklist = (dto.checklist || []).map((item) => ({
      id: String(item.id),
      text: String(item.text),
      done: Boolean(item.done),
    }));

    let assignedToId = user.sub;
    let assignedToName = user.displayName;
    let assignedToEmail = user.email || '';
    let assignedToRole = user.role;

    if (user.role === Role.IT_ASSISTANT) {
      // IT Assistant can ONLY create tasks for themselves
      assignedToId = user.sub;
      assignedToName = user.displayName;
      assignedToEmail = user.email || '';
      assignedToRole = Role.IT_ASSISTANT;
    } else if (user.role === Role.IT_MANAGER || user.role === Role.SYSTEM_ADMIN) {
      // IT Manager can assign to IT Assistant or himself
      if (dto.assignedToId && dto.assignedToId !== user.sub) {
        // Query Firestore users collection for real assignee data
        const targetDoc = await this.firebaseService.doc('users', dto.assignedToId).get();
        if (!targetDoc.exists) {
          throw new NotFoundException(`Assignee with ID ${dto.assignedToId} does not exist in database`);
        }
        const targetData = targetDoc.data() as any;
        if (
          !targetData ||
          (targetData.role !== Role.IT_ASSISTANT &&
            targetData.role !== Role.IT_MANAGER)
        ) {
          throw new ForbiddenException(
            'Daily tasks can only be assigned to IT Assistant or IT Manager',
          );
        }
        assignedToId = targetDoc.id;
        assignedToName = targetData.displayName;
        assignedToEmail = targetData.email || '';
        assignedToRole = targetData.role;
      } else {
        // Assigned to himself
        assignedToId = user.sub;
        assignedToName = user.displayName;
        assignedToEmail = user.email || '';
        assignedToRole = user.role;
      }
    }

    const startDate = dto.startDate || dto.dueDate || todayStr;
    const endDate = dto.endDate || dto.dueDate || startDate;

    if (endDate < startDate) {
      throw new BadRequestException('End date cannot be earlier than start date.');
    }

    const task: any = {
      id,
      taskNumber,
      title: dto.title,
      description: dto.description || '',
      category: dto.category || 'General IT Operations',
      company: dto.company?.trim() || '',
      department: dto.department?.trim() || '',
      priority: dto.priority || TaskPriority.MEDIUM,
      status: dto.status || TaskStatus.TODO,
      assignedToId,
      assignedToName,
      assignedToEmail,
      assignedToRole,
      createdById: user.sub,
      createdByName: user.displayName,
      createdByEmail: user.email || '',
      createdByRole: user.role,
      startDate,
      endDate,
      dueDate: endDate,
      checklist: plainChecklist,
      completionNotes: null,
      blockReason: null,
      completedAt: dto.status === TaskStatus.COMPLETED ? now : null,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(task);

    // If assigned to a different user, send notification
    if (task.assignedToId && task.assignedToId !== user.sub) {
      this.notificationsService
        .sendNotification({
          type: NotificationType.TASK_ASSIGNED,
          title: `Daily Task Assigned: ${task.taskNumber}`,
          message: `${user.displayName} assigned you: ${task.title}`,
          referenceId: id,
          referenceType: 'task',
          userId: task.assignedToId,
        })
        .catch(() => {});
    }

    return task;
  }

  async findAll(
    filters: {
      date?: string;
      status?: string;
      priority?: string;
      category?: string;
      company?: string;
      department?: string;
      assignedToId?: string;
      search?: string;
    },
    user: any,
  ) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    // IT Assistant can ONLY see tasks assigned to them ("doing assigned task only")
    if (user.role === Role.IT_ASSISTANT) {
      query = query.where('assignedToId', '==', user.sub);
    } else {
      // IT Manager or SysAdmin can filter by specific assignee if requested
      if (filters.assignedToId && filters.assignedToId !== 'all') {
        query = query.where('assignedToId', '==', filters.assignedToId);
      }
    }

    if (filters.status && filters.status !== 'all') {
      query = query.where('status', '==', filters.status);
    }
    if (filters.priority && filters.priority !== 'all') {
      query = query.where('priority', '==', filters.priority);
    }
    if (filters.category && filters.category !== 'all') {
      query = query.where('category', '==', filters.category);
    }

    const snapshot = await query.get();
    let tasks = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as any));

    if (filters.date) {
      tasks = tasks.filter((t) => this.isTaskActiveOnDate(t, filters.date!));
    }

    // Sort in-memory to prevent complex composite index requirements
    const priorityWeights: Record<string, number> = {
      [TaskPriority.HIGH]: 3,
      [TaskPriority.MEDIUM]: 2,
      [TaskPriority.LOW]: 1,
    };

    tasks.sort((a, b) => {
      // Priority desc
      const pDiff = (priorityWeights[b.priority] || 0) - (priorityWeights[a.priority] || 0);
      if (pDiff !== 0) return pDiff;
      // Due date desc
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    if (filters.company && filters.company !== 'all') {
      const targetCompany = filters.company.trim().toLowerCase();
      tasks = tasks.filter(
        (t) => (t.company || '').trim().toLowerCase() === targetCompany,
      );
    }

    if (filters.department && filters.department !== 'all') {
      const targetDept = filters.department.trim().toLowerCase();
      tasks = tasks.filter(
        (t) => (t.department || '').trim().toLowerCase() === targetDept,
      );
    }

    if (filters.search) {
      const term = filters.search.toLowerCase();
      tasks = tasks.filter(
        (t) =>
          t.title?.toLowerCase().includes(term) ||
          t.description?.toLowerCase().includes(term) ||
          t.taskNumber?.toLowerCase().includes(term) ||
          t.assignedToName?.toLowerCase().includes(term) ||
          t.company?.toLowerCase().includes(term) ||
          t.department?.toLowerCase().includes(term),
      );
    }

    return tasks;
  }

  async findById(id: string): Promise<any> {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) {
      throw new NotFoundException(`Task with ID ${id} not found`);
    }
    return { id: doc.id, ...doc.data() } as any;
  }

  async update(id: string, dto: UpdateTaskDto, user: any) {
    const existing = await this.findById(id);

    // IT Assistant can only update tasks assigned to them
    if (user.role === Role.IT_ASSISTANT && existing.assignedToId !== user.sub) {
      throw new ForbiddenException('You can only update tasks assigned to you');
    }

    const now = new Date().toISOString();
    const nextStart = dto.startDate ?? existing.startDate ?? existing.dueDate;
    const nextEnd = dto.endDate ?? dto.dueDate ?? existing.endDate ?? existing.dueDate;
    if (nextStart && nextEnd && nextEnd < nextStart) {
      throw new BadRequestException('End date cannot be earlier than start date.');
    }

    const updates: any = {
      ...dto,
      ...(dto.endDate && !dto.dueDate ? { dueDate: dto.endDate } : {}),
      updatedAt: now,
    };

    if (dto.checklist) {
      updates.checklist = dto.checklist.map((item) => ({
        id: String(item.id),
        text: String(item.text),
        done: Boolean(item.done),
      }));
    }

    if (dto.status === TaskStatus.COMPLETED && existing.status !== TaskStatus.COMPLETED) {
      updates.completedAt = now;
    } else if (dto.status && dto.status !== TaskStatus.COMPLETED) {
      updates.completedAt = null;
    }

    await this.firebaseService.doc(this.COLLECTION, id).update(updates);
    return this.findById(id);
  }

  async changeStatus(
    id: string,
    status: TaskStatus,
    notes?: string,
    blockReason?: string,
    user?: any,
  ) {
    const existing = await this.findById(id);

    // IT Assistant can only update tasks assigned to them
    if (user && user.role === Role.IT_ASSISTANT && existing.assignedToId !== user.sub) {
      throw new ForbiddenException('You can only change status of tasks assigned to you');
    }

    const now = new Date().toISOString();
    const updates: any = {
      status,
      updatedAt: now,
    };

    if (status === TaskStatus.COMPLETED) {
      updates.completedAt = now;
      if (notes) updates.completionNotes = notes;
    } else {
      if (status !== existing.status) updates.completedAt = null;
    }

    if (status === TaskStatus.BLOCKED && blockReason) {
      updates.blockReason = blockReason;
    }

    if (notes && status !== TaskStatus.COMPLETED) {
      updates.completionNotes = notes;
    }

    await this.firebaseService.doc(this.COLLECTION, id).update(updates);

    // Notify creator if completed by assignee
    if (
      status === TaskStatus.COMPLETED &&
      existing.createdById &&
      user &&
      existing.createdById !== user.sub
    ) {
      this.notificationsService
        .sendNotification({
          type: NotificationType.TASK_COMPLETED,
          title: `Task Completed: ${existing.taskNumber}`,
          message: `${user.displayName} completed: ${existing.title}`,
          referenceId: id,
          referenceType: 'task',
          userId: existing.createdById,
        })
        .catch(() => {});
    }

    // Notify manager if task blocked
    if (
      status === TaskStatus.BLOCKED &&
      existing.createdById &&
      user &&
      existing.createdById !== user.sub
    ) {
      this.notificationsService
        .sendNotification({
          type: NotificationType.TASK_ASSIGNED,
          title: `Task Blocked: ${existing.taskNumber}`,
          message: `${user.displayName} reported a blocker: ${blockReason || existing.title}`,
          referenceId: id,
          referenceType: 'task',
          userId: existing.createdById,
        })
        .catch(() => {});
    }

    return this.findById(id);
  }

  async toggleChecklistItem(id: string, itemId: string, done: boolean, user: any) {
    const task: any = await this.findById(id);

    // IT Assistant can only toggle checklist on tasks assigned to them
    if (user && user.role === Role.IT_ASSISTANT && task.assignedToId !== user.sub) {
      throw new ForbiddenException('You can only update tasks assigned to you');
    }

    const checklist = (task.checklist || []).map((item: any) =>
      item.id === itemId ? { ...item, done } : item,
    );

    const now = new Date().toISOString();
    await this.firebaseService.doc(this.COLLECTION, id).update({
      checklist,
      updatedAt: now,
    });

    return this.findById(id);
  }

  async delete(id: string, user: any) {
    const task: any = await this.findById(id);

    // IT Assistant can only delete a task if they created it for themselves
    if (user.role === Role.IT_ASSISTANT) {
      if (task.createdById !== user.sub || task.assignedToId !== user.sub) {
        throw new ForbiddenException('You can only delete tasks you created for yourself');
      }
    } else if (
      user.role !== Role.SYSTEM_ADMIN &&
      user.role !== Role.IT_MANAGER
    ) {
      throw new ForbiddenException('You do not have permission to delete this task');
    }

    await this.firebaseService.doc(this.COLLECTION, id).delete();
    return { success: true, message: `Task ${task.taskNumber} deleted successfully` };
  }

  async getStats(user: any) {
    const todayStr = new Date().toISOString().split('T')[0];

    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    // If IT Assistant, compute stats exclusively for their assigned tasks
    if (user.role === Role.IT_ASSISTANT) {
      query = query.where('assignedToId', '==', user.sub);
    }

    const snapshot = await query.get();
    const tasks = snapshot.docs.map((d) => d.data() as any);

    const todayTasks = tasks.filter((t) => this.isTaskActiveOnDate(t, todayStr));

    const totalToday = todayTasks.length;
    const completedToday = todayTasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const inProgressToday = todayTasks.filter((t) => t.status === TaskStatus.IN_PROGRESS).length;
    const blockedToday = todayTasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
    const todoToday = todayTasks.filter((t) => t.status === TaskStatus.TODO).length;
    const highPriorityToday = todayTasks.filter((t) => t.priority === TaskPriority.HIGH).length;

    const overallTotal = tasks.length;
    const overallCompleted = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const overallPending = overallTotal - overallCompleted;

    const completionRate =
      totalToday > 0 ? Math.round((completedToday / totalToday) * 100) : 0;

    return {
      todayDate: todayStr,
      today: {
        total: totalToday,
        completed: completedToday,
        inProgress: inProgressToday,
        blocked: blockedToday,
        todo: todoToday,
        highPriority: highPriorityToday,
        completionRate,
      },
      overall: {
        total: overallTotal,
        completed: overallCompleted,
        pending: overallPending,
      },
    };
  }

  private isTaskActiveOnDate(task: any, targetDate: string): boolean {
    const start = task.startDate || task.dueDate;
    const end = task.endDate || task.dueDate || start;
    if (!start) return false;
    return targetDate >= start && targetDate <= end;
  }
}
