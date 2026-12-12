import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { Role } from '../../common/interfaces/types';
import { MailService } from '../mail/mail.service';
import * as argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly COLLECTION = 'users';

  constructor(private firebaseService: FirebaseService, private mailService: MailService) { }

  async findById(id: string): Promise<any | null> {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  }

  async findByEmail(email: string): Promise<any | null> {
    const cleanEmail = (email || '').trim().toLowerCase();
    const snapshot = await this.firebaseService
      .collection(this.COLLECTION)
      .where('email', '==', cleanEmail)
      .get();

    if (snapshot.empty) return null;

    // Prefer active user account if multiple records exist
    const activeDoc = snapshot.docs.find((d) => d.data()?.isActive === true);
    const doc = activeDoc || snapshot.docs[0];
    return { id: doc.id, ...doc.data() };
  }

  async findAll(filters?: {
    role?: Role;
    departmentId?: string;
    isActive?: boolean;
    page?: number;
    limit?: number;
  }) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    if (filters?.role) {
      query = query.where('role', '==', filters.role);
    }
    if (filters?.departmentId) {
      query = query.where('departmentId', '==', filters.departmentId);
    }
    if (filters?.isActive !== undefined) {
      query = query.where('isActive', '==', filters.isActive);
    }

    const snapshot = await query.get();
    const users = snapshot.docs
      .map((doc) => {
        const data = doc.data();
        const { passwordHash, ...userWithoutPassword } = data;
        return { id: doc.id, ...userWithoutPassword };
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      );

    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const start = (page - 1) * limit;
    const paged = users.slice(start, start + limit);

    return {
      data: paged,
      total: users.length,
      page,
      limit,
      totalPages: Math.ceil(users.length / limit),
    };
  }

  async findSupportAgents(supportGroupId?: string) {
    let query: FirebaseFirestore.Query = this.firebaseService
      .collection(this.COLLECTION)
      .where('role', 'in', [Role.IT_MANAGER, Role.SYSTEM_ADMIN, Role.IT_ASSISTANT])
      .where('isActive', '==', true);

    if (supportGroupId) {
      query = query.where('supportGroupId', '==', supportGroupId);
    }

    const snapshot = await query.get();
    return snapshot.docs.map((doc) => {
      const data = doc.data();
      const { passwordHash, ...rest } = data;
      return { id: doc.id, ...rest };
    });
  }

  async update(id: string, updateData: Partial<any>) {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('User not found');

    const { passwordHash, id: _ignoredId, ...safeData } = updateData;
    const nextData: Record<string, any> = { ...safeData };

    if (nextData.email !== undefined) {
      const cleanEmail = String(nextData.email || '').trim().toLowerCase();
      if (!cleanEmail) {
        throw new BadRequestException('Email cannot be empty.');
      }
      if (cleanEmail !== (user.email || '').toLowerCase()) {
        const dup = await this.findByEmail(cleanEmail);
        if (dup && dup.id !== id) {
          throw new BadRequestException(`An account with email ${cleanEmail} already exists.`);
        }
      }
      nextData.email = cleanEmail;
    }

    if (nextData.displayName && (!nextData.firstName || !nextData.lastName)) {
      const parts = String(nextData.displayName).trim().split(/\s+/).filter(Boolean);
      if (parts.length > 1) {
        nextData.firstName = nextData.firstName ?? parts.slice(0, -1).join(' ');
        nextData.lastName = nextData.lastName ?? parts[parts.length - 1];
      } else if (parts.length === 1) {
        nextData.firstName = nextData.firstName ?? parts[0];
        nextData.lastName = nextData.lastName ?? '';
      }
    } else if ((nextData.firstName !== undefined || nextData.lastName !== undefined) && !nextData.displayName) {
      const f = (nextData.firstName ?? user.firstName ?? '').trim();
      const l = (nextData.lastName ?? user.lastName ?? '').trim();
      nextData.displayName = `${f} ${l}`.trim();
    }

    const nextCompany = nextData.company ?? user.company;
    const nextDept = nextData.departmentName ?? user.departmentName;
    if (nextCompany && nextDept && (nextData.company !== undefined || nextData.departmentName !== undefined)) {
      nextData.departmentId = `${String(nextCompany).toLowerCase().replace(/[^a-z0-9]/g, '-')}-${String(nextDept).toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
    }

    await this.firebaseService.doc(this.COLLECTION, id).update({
      ...nextData,
      updatedAt: new Date().toISOString(),
    });

    return this.findById(id);
  }

  private async unassignAssetsForDeletedEmployee(userId?: string | null, userName?: string | null) {
    try {
      const snap = await this.firebaseService.collection('assets').get();
      if (snap.empty) return;

      const norm = (s?: string | null) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const targetNorm = norm(userName);
      const now = new Date().toISOString();

      const matchingDocs = snap.docs.filter((d) => {
        const a = d.data() || {};
        if (userId && a.assignedToId && a.assignedToId === userId) return true;
        if (targetNorm && a.assignedToName && norm(a.assignedToName) === targetNorm) return true;
        return false;
      });

      for (let i = 0; i < matchingDocs.length; i += 400) {
        const batch = this.firebaseService.batch();
        matchingDocs.slice(i, i + 400).forEach((d) => {
          const data = d.data() || {};
          batch.set(
            d.ref,
            {
              status: 'AVAILABLE',
              allocationStatus: 'IT_POOL',
              assignedToId: null,
              assignedToName: null,
              assignedToEmail: null,
              formerUser: data.assignedToName ? `${data.assignedToName} (Removed)` : null,
              updatedAt: now,
            },
            { merge: true },
          );
        });
        await batch.commit();
      }
    } catch (err: any) {
      this.logger.warn(`Failed to unassign assets on employee removal: ${err?.message || err}`);
    }
  }

  async deleteUser(id: string) {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('User not found');

    const userName = user.displayName || `${user.firstName || ''} ${user.lastName || ''}`.trim();
    await this.firebaseService.doc(this.COLLECTION, id).delete();
    await this.unassignAssetsForDeletedEmployee(id, userName);

    // If user also had a directory override entry linked to them, mark it deleted
    try {
      const rosterSnap = await this.firebaseService
        .collection('staff_roster_entries')
        .where('linkedUserId', '==', id)
        .get();
      if (!rosterSnap.empty) {
        const batch = this.firebaseService.batch();
        rosterSnap.docs.forEach((doc) =>
          batch.set(doc.ref, { deleted: true, updatedAt: new Date().toISOString() }, { merge: true }),
        );
        await batch.commit();
      }
    } catch (e) {
      this.logger.warn(`Roster cleanup skipped for user ${id}: ${e}`);
    }

    return { deleted: true, id };
  }

  async getDirectoryOverrides() {
    try {
      const snap = await this.firebaseService.collection('staff_roster_entries').get();
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err: any) {
      this.logger.warn(`Failed to fetch directory overrides: ${err?.message || err}`);
      return [];
    }
  }

  async createDirectoryEmployee(data: any) {
    const name = String(data?.name || '').trim();
    if (!name) {
      throw new BadRequestException('Employee full name is required.');
    }

    const id = `staff-custom-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    const entry = {
      id,
      name,
      ...(data?.shortName ? { shortName: String(data.shortName).trim() } : {}),
      epfNo: String(data?.epfNo || '').trim(),
      company: String(data?.company || '').trim() || 'SCI',
      department: String(data?.department || '').trim() || 'General',
      designation: String(data?.designation || '').trim() || 'Staff Member',
      gender: String(data?.gender || '').trim() || '—',
      joinedDate: String(data?.joinedDate || '').trim(),
      nic: String(data?.nic || '').trim(),
      immediateSupervisor: String(data?.immediateSupervisor || '').trim(),
      assignedHod: String(data?.assignedHod || '').trim() || '-',
      email: String(data?.email || '').trim().toLowerCase(),
      ...(data?.phone ? { phone: String(data.phone).trim() } : {}),
      ...(data?.workLocation ? { workLocation: String(data.workLocation).trim() } : {}),
      ...(data?.onboardingSubmissionId
        ? { onboardingSubmissionId: String(data.onboardingSubmissionId).trim() }
        : {}),
      source: String(data?.source || '').trim() || 'CUSTOM_DIRECTORY',
      deleted: false,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc('staff_roster_entries', id).set(entry);
    return entry;
  }

  async updateDirectoryEmployee(rosterId: string, data: any, currentUserId?: string) {
    const name = String(data?.name || '').trim();
    if (!name) {
      throw new BadRequestException('Employee full name is required.');
    }

    const now = new Date().toISOString();
    const linkedUserId = data?.linkedUserId ? String(data.linkedUserId).trim() : '';

    if (linkedUserId) {
      if (currentUserId && linkedUserId === currentUserId && data?.isActive === false) {
        throw new BadRequestException('You cannot deactivate your own currently active account.');
      }

      const existingUser = await this.findById(linkedUserId);
      if (existingUser) {
        const parts = name.split(/\s+/).filter(Boolean);
        const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || name;
        const lastName = parts.length > 1 ? parts[parts.length - 1] : '';

        const userUpdate: Record<string, any> = {
          displayName: name,
          firstName,
          lastName,
          company: String(data?.company ?? existingUser.company ?? '').trim(),
          departmentName: String(data?.department ?? existingUser.departmentName ?? '').trim(),
          designation: String(data?.designation ?? existingUser.designation ?? '').trim(),
          epfNo: String(data?.epfNo ?? existingUser.epfNo ?? '').trim(),
          hodName: String(data?.assignedHod ?? existingUser.hodName ?? '').trim(),
          nic: String(data?.nic ?? existingUser.nic ?? '').trim(),
          gender: String(data?.gender ?? existingUser.gender ?? '').trim(),
        };
        if (data?.email !== undefined && String(data.email).trim()) {
          userUpdate.email = String(data.email).trim().toLowerCase();
        }
        if (data?.role) {
          userUpdate.role = data.role;
        }
        if (typeof data?.isActive === 'boolean') {
          userUpdate.isActive = data.isActive;
        }

        await this.update(linkedUserId, userUpdate);
      }
    }

    const entry = {
      id: rosterId,
      name,
      epfNo: String(data?.epfNo || '').trim(),
      company: String(data?.company || '').trim(),
      department: String(data?.department || '').trim(),
      designation: String(data?.designation || '').trim(),
      gender: String(data?.gender || '').trim() || '—',
      joinedDate: String(data?.joinedDate || '').trim(),
      nic: String(data?.nic || '').trim(),
      immediateSupervisor: String(data?.immediateSupervisor || '').trim(),
      assignedHod: String(data?.assignedHod || '').trim() || '-',
      email: String(data?.email || '').trim().toLowerCase(),
      ...(linkedUserId ? { linkedUserId } : {}),
      deleted: false,
      updatedAt: now,
    };

    await this.firebaseService.doc('staff_roster_entries', rosterId).set(entry, { merge: true });
    return entry;
  }

  async deleteDirectoryEmployee(
    rosterId: string,
    opts?: { linkedUserId?: string; name?: string; currentUserId?: string },
  ) {
    const linkedUserId = opts?.linkedUserId?.trim();
    if (linkedUserId && opts?.currentUserId && linkedUserId === opts.currentUserId) {
      throw new BadRequestException('You cannot delete your own currently active account.');
    }

    const existingDoc = await this.firebaseService.doc('staff_roster_entries', rosterId).get();
    const existingData = existingDoc.exists ? existingDoc.data() : null;
    const targetName = opts?.name || existingData?.name || null;

    if (rosterId.startsWith('staff-custom-') && existingDoc.exists) {
      await this.firebaseService.doc('staff_roster_entries', rosterId).delete();
    } else {
      await this.firebaseService.doc('staff_roster_entries', rosterId).set(
        {
          id: rosterId,
          deleted: true,
          ...(linkedUserId ? { linkedUserId } : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
    }

    if (linkedUserId) {
      const u = await this.findById(linkedUserId);
      if (u) {
        await this.firebaseService.doc(this.COLLECTION, linkedUserId).delete();
      }
    }

    await this.unassignAssetsForDeletedEmployee(linkedUserId || null, targetName);
    return { deleted: true, id: rosterId };
  }

  async deactivate(id: string) {
    return this.update(id, { isActive: false });
  }

  async activate(id: string) {
    return this.update(id, { isActive: true });
  }

  async getAgentWorkload(): Promise<any[]> {
    const agents = await this.findSupportAgents();
    const workloads = await Promise.all(
      agents.map(async (agent: any) => {
        const ticketSnapshot = await this.firebaseService
          .collection('tickets')
          .where('assignedToId', '==', agent.id)
          .where('status', 'in', ['ASSIGNED', 'IN_PROGRESS', 'PENDING'])
          .get();
        return {
          agentId: agent.id,
          agentName: agent.displayName,
          activeTickets: ticketSnapshot.size,
        };
      }),
    );
    return workloads.sort((a, b) => a.activeTickets - b.activeTickets);
  }

  async registerHod(data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    company: string;
    departmentName: string;
    departmentId?: string;
    replaceExisting?: boolean;
  }) {
    if (
      !data.email ||
      !data.password ||
      !data.firstName ||
      !data.lastName ||
      !data.company ||
      !data.departmentName
    ) {
      throw new BadRequestException(
        'First name, last name, company email, password, company, and department are required.',
      );
    }

    if (data.password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long.');
    }

    const email = data.email.trim().toLowerCase();
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new BadRequestException(`An account with email ${email} already exists.`);
    }

    // Check if an active HOD is already assigned to this company & department
    const existingHodsSnap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('role', '==', Role.HOD)
      .where('company', '==', data.company)
      .where('departmentName', '==', data.departmentName)
      .where('isActive', '==', true)
      .get();

    if (!existingHodsSnap.empty && !data.replaceExisting) {
      const currentHod = existingHodsSnap.docs[0].data();
      throw new BadRequestException(
        `Department "${data.departmentName}" in ${data.company} already has an active HOD (${currentHod.displayName} - ${currentHod.email}). Enable "Replace Existing HOD" or edit the existing HOD instead.`,
      );
    }

    if (!existingHodsSnap.empty && data.replaceExisting) {
      const batch = this.firebaseService.batch();
      existingHodsSnap.docs.forEach((d) =>
        batch.set(d.ref, { isActive: false, updatedAt: new Date().toISOString() }, { merge: true }),
      );
      await batch.commit();
    }

    const id = uuidv4();
    const now = new Date().toISOString();
    const passwordHash = await argon2.hash(data.password);
    const displayName = `${data.firstName.trim()} ${data.lastName.trim()}`;
    const departmentId =
      data.departmentId ||
      `${data.company.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${data.departmentName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

    const hodUser = {
      id,
      email,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      displayName,
      passwordHash,
      role: Role.HOD,
      company: data.company,
      departmentName: data.departmentName,
      departmentId,
      hodName: displayName,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(hodUser);

    // Sync department_hods directory record so company/department view updates immediately
    const assignmentKey = this.buildDepartmentHodKey(data.company, data.departmentName);
    await this.firebaseService.doc('department_hods', assignmentKey).set(
      {
        id: assignmentKey,
        company: data.company,
        departmentName: data.departmentName,
        hodName: displayName,
        hodEmail: email,
        linkedUserId: id,
        isConfirmed: true,
        deleted: false,
        updatedAt: now,
      },
      { merge: true },
    );

    // Send real email via IT Manager SMTP account (hw@steradiancapital.com)
    const mailResult = await this.mailService.sendHodCredentials({
      toEmail: email,
      toName: displayName,
      company: data.company,
      department: data.departmentName,
      password: data.password,
      portalUrl: 'http://localhost:5175',
    });

    // Record Company Email Dispatch notification
    const emailDispatch: any = {
      id: uuidv4(),
      to: email,
      recipientName: displayName,
      company: data.company,
      department: data.departmentName,
      subject: `Official HOD Portal Access Credentials - ${data.company}`,
      portalUrl: 'http://localhost:5175',
      temporaryPassword: data.password,
      sentAt: now,
      status: mailResult.success ? 'DELIVERED' : 'FAILED',
      type: 'HOD_CREDENTIALS_DISPATCH',
      ...(mailResult.messageId ? { messageId: mailResult.messageId } : {}),
      ...(mailResult.error ? { errorMessage: mailResult.error } : {}),
    };

    try {
      await this.firebaseService.collection('email_dispatches').doc(emailDispatch.id).set(emailDispatch);
    } catch (e) {
      this.logger.warn(`Failed to log email dispatch: ${e}`);
    }

    if (!mailResult.success) {
      this.logger.warn(
        `HOD account created but email dispatch failed for ${email}: ${mailResult.error}`,
      );
    }

    return {
      success: true,
      mailDelivered: mailResult.success,
      message: mailResult.success
        ? `HOD account for ${displayName} provisioned successfully! Company credentials dispatched to ${email}.`
        : `HOD account for ${displayName} provisioned in database! Note: Email delivery failed (${mailResult.error || 'Microsoft 365 SMTP authentication failed'}). Please share the temporary credentials with the HOD manually.`,
      user: {
        id,
        email: hodUser.email,
        firstName: hodUser.firstName,
        lastName: hodUser.lastName,
        displayName: hodUser.displayName,
        role: hodUser.role,
        company: hodUser.company,
        departmentName: hodUser.departmentName,
        createdAt: now,
      },
      emailDispatch,
    };
  }

  private buildDepartmentHodKey(company: string, departmentName: string): string {
    const slug = (v: string) =>
      String(v || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'general';
    return `${slug(company)}__${slug(departmentName)}`;
  }

  async getHodAssignments() {
    try {
      const snap = await this.firebaseService.collection('department_hods').get();
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err: any) {
      this.logger.warn(`Failed to load department_hods: ${err?.message || err}`);
      return [];
    }
  }

  async upsertHodAssignment(data: {
    id?: string;
    company: string;
    departmentName: string;
    hodName: string;
    hodEmail?: string;
    isConfirmed?: boolean;
    linkedUserId?: string | null;
    isActive?: boolean;
    provisionAccount?: boolean;
    password?: string;
    source?: string;
  }) {
    const company = String(data?.company || '').trim();
    const departmentName = String(data?.departmentName || '').trim();
    const hodName = String(data?.hodName || '').trim();
    if (!company || !departmentName) {
      throw new BadRequestException('Company and Department are required.');
    }

    const id = data?.id || this.buildDepartmentHodKey(company, departmentName);
    const now = new Date().toISOString();
    const hodEmail = String(data?.hodEmail || '').trim().toLowerCase();
    let linkedUserId = data?.linkedUserId || null;

    // Update linked portal HOD user if it exists
    if (linkedUserId) {
      const existingUser = await this.findById(linkedUserId);
      if (existingUser) {
        const parts = hodName.split(/\s+/).filter(Boolean);
        const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || existingUser.firstName;
        const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
        const updates: Record<string, any> = {
          company,
          departmentName,
          hodName: hodName || existingUser.displayName,
        };
        if (hodName) {
          updates.displayName = hodName;
          updates.firstName = firstName;
          updates.lastName = lastName;
        }
        if (hodEmail) updates.email = hodEmail;
        if (typeof data?.isActive === 'boolean') updates.isActive = data.isActive;
        await this.update(linkedUserId, updates);
      } else {
        linkedUserId = null;
      }
    } else if (data?.provisionAccount && hodName && hodEmail) {
      // Create a new Port 5175 HOD user account via registerHod or direct create
      const parts = hodName.split(/\s+/).filter(Boolean);
      const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || 'HOD';
      const lastName = parts.length > 1 ? parts[parts.length - 1] : 'User';
      const result = await this.registerHod({
        firstName,
        lastName,
        email: hodEmail,
        password:
          data.password && data.password.trim().length >= 8
            ? data.password.trim()
            : `HodPass#${Math.floor(1000 + Math.random() * 9000)}!`,
        company,
        departmentName,
        replaceExisting: true,
      });
      linkedUserId = result.user.id;
    }

    const record = {
      id,
      company,
      departmentName,
      hodName: hodName || 'Not specified',
      hodEmail,
      linkedUserId,
      isConfirmed:
        typeof data?.isConfirmed === 'boolean'
          ? data.isConfirmed
          : Boolean(hodName && hodName.toLowerCase() !== 'not specified'),
      source: data?.source || 'CUSTOM',
      deleted: false,
      updatedAt: now,
    };

    await this.firebaseService.doc('department_hods', id).set(record, { merge: true });
    return record;
  }

  async removeHodAssignment(
    id: string,
    opts?: {
      company?: string;
      departmentName?: string;
      linkedUserId?: string;
      removeDepartment?: boolean;
      deleteUserAccount?: boolean;
    },
  ) {
    const linkedUserId = opts?.linkedUserId?.trim();
    if (linkedUserId && opts?.deleteUserAccount) {
      const existing = await this.findById(linkedUserId);
      if (existing) {
        await this.firebaseService.doc(this.COLLECTION, linkedUserId).delete();
      }
    } else if (linkedUserId) {
      // Keep user if not deleting account, or clear active HOD status if requested
      const existing = await this.findById(linkedUserId);
      if (existing) {
        await this.update(linkedUserId, { isActive: false });
      }
    }

    if (opts?.removeDepartment) {
      await this.firebaseService.doc('department_hods', id).set(
        {
          id,
          company: opts?.company || '',
          departmentName: opts?.departmentName || '',
          hodName: 'Not specified',
          hodEmail: '',
          linkedUserId: null,
          isConfirmed: false,
          deleted: true,
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      );
      return { deleted: true, removeDepartment: true, id };
    }

    // Clear HOD from the department while preserving the department row
    const cleared = {
      id,
      ...(opts?.company ? { company: opts.company } : {}),
      ...(opts?.departmentName ? { departmentName: opts.departmentName } : {}),
      hodName: 'Not specified',
      hodEmail: '',
      linkedUserId: null,
      isConfirmed: false,
      deleted: false,
      updatedAt: new Date().toISOString(),
    };
    await this.firebaseService.doc('department_hods', id).set(cleared, { merge: true });
    return cleared;
  }

  async findAllHods() {
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('role', '==', Role.HOD)
      .get();

    return snap.docs
      .map((doc) => {
        const { passwordHash, ...safeUser } = doc.data() as any;
        return { id: doc.id, ...safeUser };
      })
      .sort(
        (a: any, b: any) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      );
  }

  async findMyHod(userId: string) {
    const currentUser = await this.findById(userId);
    if (!currentUser) return null;

    const uComp = (currentUser.company || '').trim().toLowerCase();
    const uDept = (currentUser.departmentName || '').trim().toLowerCase();

    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('role', '==', Role.HOD)
      .where('isActive', '==', true)
      .get();

    const hods = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));

    // Match exact company + department first, then department only
    const exactMatch = hods.find(
      (h) =>
        (!uComp || (h.company || '').trim().toLowerCase() === uComp) &&
        uDept &&
        (h.departmentName || '').trim().toLowerCase() === uDept,
    );

    const deptFallback =
      exactMatch ||
      hods.find(
        (h) =>
          uDept &&
          ((h.departmentName || '').trim().toLowerCase().includes(uDept) ||
            uDept.includes((h.departmentName || '').trim().toLowerCase())) &&
          (!uComp || (h.company || '').trim().toLowerCase() === uComp),
      );

    if (!deptFallback) {
      return {
        displayName: currentUser.hodName || null,
        email: null,
        company: currentUser.company || '',
        departmentName: currentUser.departmentName || '',
        isRegistered: false,
      };
    }

    return {
      id: deptFallback.id,
      displayName: deptFallback.displayName,
      email: deptFallback.email,
      company: deptFallback.company || currentUser.company || '',
      departmentName: deptFallback.departmentName || currentUser.departmentName || '',
      isActive: Boolean(deptFallback.isActive),
      isRegistered: true,
    };
  }

  async getEmailDispatches() {
    try {
      const snap = await this.firebaseService
        .collection('email_dispatches')
        .get();
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return list.sort(
        (a: any, b: any) =>
          new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime(),
      );
    } catch (e) {
      this.logger.warn(`Failed to fetch email dispatches: ${e}`);
      return [];
    }
  }

  async provisionUser(data: {
    firstName: string;
    lastName: string;
    email: string;
    password?: string;
    role?: Role;
    company: string;
    departmentName: string;
    departmentId?: string;
    epfNo?: string;
    designation?: string;
    hodName?: string;
  }) {
    if (!data.email || !data.firstName || !data.lastName || !data.company || !data.departmentName) {
      throw new BadRequestException(
        'First name, last name, working email, company, and department are required.',
      );
    }

    const email = data.email.trim().toLowerCase();
    const existing = await this.findByEmail(email);
    if (existing) {
      throw new BadRequestException(`An account with email ${email} already exists.`);
    }

    const plainPassword =
      data.password && data.password.trim().length >= 8
        ? data.password.trim()
        : `Steradian#${Math.floor(100000 + Math.random() * 900000)}!`;

    const id = uuidv4();
    const now = new Date().toISOString();
    const passwordHash = await argon2.hash(plainPassword);
    const displayName = `${data.firstName.trim()} ${data.lastName.trim()}`;
    const departmentId =
      data.departmentId ||
      `${data.company.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${data.departmentName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
    const assignedRole = data.role || Role.EMPLOYEE;

    const newUser = {
      id,
      email,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      displayName,
      passwordHash,
      role: assignedRole,
      company: data.company,
      departmentName: data.departmentName,
      departmentId,
      epfNo: data.epfNo || '',
      designation: data.designation || '',
      hodName: data.hodName || '',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(newUser);

    // Send real email credentials via IT Manager SMTP
    const mailResult = await this.mailService.sendUserCredentials({
      toEmail: email,
      toName: displayName,
      role: assignedRole,
      company: data.company,
      department: data.departmentName,
      password: plainPassword,
    });

    const emailDispatch: any = {
      id: uuidv4(),
      to: email,
      recipientName: displayName,
      company: data.company,
      department: data.departmentName,
      role: assignedRole,
      subject: `Your IT Service Portal Login Credentials - ${data.company}`,
      portalUrl:
        assignedRole === Role.HOD
          ? 'http://localhost:5175'
          : [Role.IT_MANAGER, Role.IT_ASSISTANT, Role.SYSTEM_ADMIN].includes(assignedRole as any)
            ? 'http://localhost:5174'
            : 'http://localhost:5173',
      temporaryPassword: plainPassword,
      sentAt: now,
      status: mailResult.success ? 'DELIVERED' : 'FAILED',
      type: 'USER_CREDENTIALS_DISPATCH',
      ...(mailResult.messageId ? { messageId: mailResult.messageId } : {}),
      ...(mailResult.error ? { errorMessage: mailResult.error } : {}),
    };

    try {
      await this.firebaseService.collection('email_dispatches').doc(emailDispatch.id).set(emailDispatch);
    } catch (e) {
      this.logger.warn(`Failed to log user email dispatch: ${e}`);
    }

    return {
      success: true,
      mailDelivered: mailResult.success,
      message: mailResult.success
        ? `User ${displayName} provisioned successfully! Login credentials dispatched to ${email}.`
        : `User ${displayName} provisioned in database! Note: Outbound email failed (${mailResult.error || 'Microsoft 365 SMTP authentication failed'}). Please share temporary credentials manually.`,
      user: {
        id,
        email: newUser.email,
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        displayName: newUser.displayName,
        role: newUser.role,
        company: newUser.company,
        departmentName: newUser.departmentName,
        createdAt: now,
      },
      emailDispatch,
    };
  }

  async dispatchCredentials(userId: string, customPassword?: string) {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const plainPassword =
      customPassword && customPassword.trim().length >= 8
        ? customPassword.trim()
        : `Steradian#${Math.floor(100000 + Math.random() * 900000)}!`;

    const passwordHash = await argon2.hash(plainPassword);
    const now = new Date().toISOString();

    await this.firebaseService.doc(this.COLLECTION, userId).update({
      passwordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
      updatedAt: now,
    });

    const mailResult = await this.mailService.sendUserCredentials({
      toEmail: user.email,
      toName: user.displayName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email,
      role: user.role,
      company: user.company || 'SCI',
      department: user.departmentName || 'General',
      password: plainPassword,
    });

    const emailDispatch: any = {
      id: uuidv4(),
      to: user.email,
      recipientName: user.displayName || user.email,
      company: user.company || 'SCI',
      department: user.departmentName || 'General',
      role: user.role,
      subject: `Your IT Service Portal Login Credentials - ${user.company || 'SCI'}`,
      portalUrl:
        user.role === Role.HOD
          ? 'http://localhost:5175'
          : [Role.IT_MANAGER, Role.IT_ASSISTANT, Role.SYSTEM_ADMIN].includes(user.role as any)
            ? 'http://localhost:5174'
            : 'http://localhost:5173',
      temporaryPassword: plainPassword,
      sentAt: now,
      status: mailResult.success ? 'DELIVERED' : 'FAILED',
      type: 'USER_CREDENTIALS_DISPATCH',
      ...(mailResult.messageId ? { messageId: mailResult.messageId } : {}),
      ...(mailResult.error ? { errorMessage: mailResult.error } : {}),
    };

    try {
      await this.firebaseService.collection('email_dispatches').doc(emailDispatch.id).set(emailDispatch);
    } catch (e) {
      this.logger.warn(`Failed to log email dispatch: ${e}`);
    }

    return {
      success: true,
      mailDelivered: mailResult.success,
      message: mailResult.success
        ? `Login credentials dispatched to ${user.email}.`
        : `Password updated in database! Note: Email delivery failed (${mailResult.error || 'Microsoft 365 SMTP authentication failed'}). Please share credentials manually.`,
      emailDispatch,
    };
  }

  async testSmtp() {
    return this.mailService.verifyConnection();
  }
}

