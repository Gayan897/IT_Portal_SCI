import * as fs from 'fs';
import * as path from 'path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { FirebaseService } from '../../firebase/firebase.service';
import { Role } from '../../common/interfaces/types';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';

export type HrOnboardingRole = 'ENTERER' | 'CERTIFIER' | 'AUTHORIZER' | 'IT_ADMIN' | 'NONE';

// Stage 1: Enterers (Anuki, Chenuki, Shavinda)
export const HR_ENTERER_EMAILS = [
  'td@steradiancapital.com', // Anuki Wirasinha
  'ihr@steradiancapital.com', // Chenuki Harischandra
  'jr.hr@steradiancapital.com', // Imalka Shavinda
];

const HR_ENTERER_NAME_TOKENS = [
  ['anuki', 'wirasinha'],
  ['anuki', 'wirasingha'],
  ['chenuki', 'harischandra'],
  ['imalka', 'shavinda'],
  ['shavinda', 'wanniarachchi'],
];

// Stage 2: Certifiers (Ruchini, Kavindu)
export const HR_CERTIFIER_EMAILS = [
  'ruchini@steradiancapital.com', // Dona Ruchini Sharmain Kumarapeli
  'kv@steradiancapital.com', // Kavindu Virajith Batuwangala
];

const HR_CERTIFIER_NAME_TOKENS = [
  ['ruchini', 'kumarapeli'],
  ['ruchini', 'sharmain'],
  ['kavindu', 'batuwangala'],
  ['kavindu', 'virajith'],
];

// Stage 3: Authorizer (Dilini - HOD HR)
export const HR_AUTHORIZER_EMAILS = [
  'hr@steradiancapital.com', // Kotte Hewa Dilini Wathsala De Silva
];

const HR_AUTHORIZER_NAME_TOKENS = [
  ['dilini', 'de silva'],
  ['dilini', 'wathsala'],
];

@Injectable()
export class HrOnboardingService {
  private readonly logger = new Logger(HrOnboardingService.name);
  private readonly COLLECTION = 'hr_onboarding_submissions';

  constructor(
    private firebaseService: FirebaseService,
    private usersService: UsersService,
    private notificationsService: NotificationsService,
  ) {}

  private normAlphaNum(val?: string): string {
    return String(val || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  private normId(val?: string): string {
    const clean = String(val || '')
      .trim()
      .replace(/[^a-z0-9]/gi, '')
      .toUpperCase();
    if (!clean || clean === 'NIL' || clean === 'NA' || clean === 'NONE') return '';
    return clean;
  }

  private matchesPersonList(
    user: { email?: string; displayName?: string; firstName?: string; lastName?: string },
    emails: string[],
    nameTokenGroups: string[][],
  ): boolean {
    const email = String(user.email || '').trim().toLowerCase();
    if (email && emails.includes(email)) return true;

    const fullName = `${user.displayName || ''} ${user.firstName || ''} ${user.lastName || ''}`.toLowerCase();
    return nameTokenGroups.some((tokens) => tokens.every((t) => fullName.includes(t)));
  }

  private resolveRoleFromUserObject(userObj: any): HrOnboardingRole {
    if (!userObj) return 'NONE';
    if (userObj.role === Role.SYSTEM_ADMIN || userObj.role === Role.IT_MANAGER) {
      return 'IT_ADMIN';
    }
    if (this.matchesPersonList(userObj, HR_AUTHORIZER_EMAILS, HR_AUTHORIZER_NAME_TOKENS)) {
      return 'AUTHORIZER';
    }
    if (
      userObj.role === Role.HOD &&
      String(userObj.departmentName || '').toLowerCase().includes('human resource')
    ) {
      return 'AUTHORIZER';
    }
    if (this.matchesPersonList(userObj, HR_CERTIFIER_EMAILS, HR_CERTIFIER_NAME_TOKENS)) {
      return 'CERTIFIER';
    }
    if (this.matchesPersonList(userObj, HR_ENTERER_EMAILS, HR_ENTERER_NAME_TOKENS)) {
      return 'ENTERER';
    }
    return 'NONE';
  }

  async getUserHrRole(currentUser: any): Promise<HrOnboardingRole> {
    if (!currentUser) return 'NONE';
    const direct = this.resolveRoleFromUserObject(currentUser);
    if (direct !== 'NONE') return direct;

    const dbUser = currentUser.sub
      ? await this.usersService.findById(currentUser.sub).catch(() => null)
      : null;
    if (!dbUser) return 'NONE';

    return this.resolveRoleFromUserObject({
      ...dbUser,
      displayName: dbUser.displayName || currentUser.displayName,
    });
  }

  async isAuthorizedUser(currentUser: any): Promise<boolean> {
    return (await this.getUserHrRole(currentUser)) !== 'NONE';
  }

  async assertAuthorizedUser(currentUser: any): Promise<HrOnboardingRole> {
    const hrRole = await this.getUserHrRole(currentUser);
    if (hrRole === 'NONE') {
      throw new ForbiddenException(
        'Access restricted to HR Onboarding Enterers (Anuki, Chenuki, Shavinda), Certifiers (Ruchini, Kavindu), HOD HR (Dilini), and IT Administrators.',
      );
    }
    return hrRole;
  }

  private async getActorDisplayName(currentUser: any, fallback = 'HR Team Member'): Promise<{ name: string; email: string }> {
    const dbUser = currentUser?.sub
      ? await this.usersService.findById(currentUser.sub).catch(() => null)
      : null;
    const name =
      dbUser?.displayName ||
      `${dbUser?.firstName || ''} ${dbUser?.lastName || ''}`.trim() ||
      currentUser?.displayName ||
      currentUser?.email ||
      fallback;
    const email = String(dbUser?.email || currentUser?.email || '').trim().toLowerCase();
    return { name, email };
  }

  private async notifyStageUsers(
    targetRole: 'CERTIFIER' | 'AUTHORIZER' | 'IT_ADMIN',
    payload: {
      title: string;
      message: string;
      type: string;
      referenceId: string;
      referenceType: 'hr-onboarding' | 'staff-directory';
    },
  ) {
    try {
      const usersRes = await this.usersService.findAll({ isActive: true, limit: 1000 });
      const allUsers = (usersRes.data || []) as any[];
      const recipients = new Map<string, any>();

      for (const u of allUsers) {
        if (!u?.id) continue;
        const r = this.resolveRoleFromUserObject(u);
        if (r === targetRole) {
          recipients.set(u.id, u);
        }
      }

      await Promise.all(
        Array.from(recipients.values()).map((recipient) =>
          this.notificationsService.sendNotification({
            userId: recipient.id,
            title: payload.title,
            message: payload.message,
            type: payload.type,
            referenceId: payload.referenceId,
            referenceType: payload.referenceType,
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`Failed sending ${targetRole} notifications for HR submission ${payload.referenceId}: ${err}`);
    }
  }

  private loadBaselineStaff(): any[] {
    const candidates = [
      path.resolve(process.cwd(), '../frontend/src/data/staff-directory.json'),
      path.resolve(process.cwd(), 'frontend/src/data/staff-directory.json'),
      path.resolve(__dirname, '../../../../frontend/src/data/staff-directory.json'),
      path.resolve(__dirname, '../../../frontend/src/data/staff-directory.json'),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
          if (Array.isArray(parsed)) return parsed;
        } catch (err) {
          this.logger.warn(`Failed parsing baseline staff directory at ${p}: ${err}`);
        }
      }
    }
    return [];
  }

  async checkDuplicate(
    candidate: {
      name?: string;
      nic?: string;
      epfNo?: string;
      email?: string;
      company?: string;
    },
    opts?: { excludeSubmissionId?: string; skipSubmissions?: boolean },
  ) {
    const targetName = this.normAlphaNum(candidate.name);
    const targetNic = this.normId(candidate.nic);
    const targetEpf = this.normId(candidate.epfNo);
    const targetEmail = String(candidate.email || '').trim().toLowerCase();
    const targetCompany = this.normAlphaNum(candidate.company || 'SCI');

    const matchesRecord = (rec: {
      name?: string;
      shortName?: string;
      nic?: string;
      epfNo?: string;
      email?: string;
      company?: string;
    }) => {
      const rNic = this.normId(rec.nic);
      if (targetNic && rNic && targetNic === rNic) {
        return { field: 'NIC / Passport', value: candidate.nic };
      }

      const rEmail = String(rec.email || '').trim().toLowerCase();
      if (targetEmail && rEmail && targetEmail === rEmail) {
        return { field: 'Working Email', value: candidate.email };
      }

      const rCompany = this.normAlphaNum(rec.company || 'SCI');
      const rEpf = this.normId(rec.epfNo);
      if (targetEpf && rEpf && targetEpf === rEpf && (!targetCompany || !rCompany || targetCompany === rCompany)) {
        return { field: 'EPF Number', value: candidate.epfNo };
      }

      const rName = this.normAlphaNum(rec.name);
      const rShortName = this.normAlphaNum(rec.shortName);
      if (
        targetName &&
        ((rName && targetName === rName) || (rShortName && targetName === rShortName)) &&
        (!targetCompany || !rCompany || targetCompany === rCompany)
      ) {
        return { field: 'Full Name & Company', value: `${candidate.name} (${candidate.company || 'SCI'})` };
      }

      return null;
    };

    // 1. Check HR onboarding submissions (Active stages or Already Admitted)
    if (!opts?.skipSubmissions) {
      const subSnap = await this.firebaseService.collection(this.COLLECTION).get();
      for (const doc of subSnap.docs) {
        if (opts?.excludeSubmissionId && doc.id === opts.excludeSubmissionId) continue;
        const sub: any = { id: doc.id, ...doc.data() };
        if (sub.status === 'REJECTED') continue;
        const hit = matchesRecord(sub);
        if (hit) {
          const statusLabel =
            sub.status === 'ADMITTED'
              ? 'already admitted to the Corporate Staff Directory'
              : sub.status === 'PENDING_CERTIFICATION'
              ? 'already submitted and pending HR certification (Ruchini / Kavindu)'
              : sub.status === 'PENDING_HOD_AUTH'
              ? 'already certified and pending HOD HR authorization (Dilini)'
              : 'already authorized and pending IT Admin review';
          const dateStr = sub.submittedAt ? sub.submittedAt.split('T')[0] : '';
          return {
            isDuplicate: true,
            matchField: hit.field,
            existingSource: 'HR_ONBOARDING',
            reason: `This employee is ${statusLabel} (matched ${hit.field}: ${hit.value}). Submitted by ${sub.submittedByName || 'HR'}${dateStr ? ` on ${dateStr}` : ''}.`,
            matchedRecord: {
              id: sub.id,
              name: sub.name,
              epfNo: sub.epfNo || '',
              nic: sub.nic || '',
              email: sub.email || '',
              company: sub.company || '',
              department: sub.department || '',
              status: sub.status,
              submittedByName: sub.submittedByName || '',
              submittedAt: sub.submittedAt || '',
            },
          };
        }
      }
    }

    // 2. Check Firestore staff_roster_entries overrides & custom staff
    const rosterOverrides: any[] = await this.usersService.getDirectoryOverrides();
    const deletedBaselineIds = new Set<string>();
    const overrideMap = new Map<string, any>();
    for (const r of rosterOverrides) {
      if (r?.id) {
        overrideMap.set(r.id, r);
        if (r.deleted) deletedBaselineIds.add(r.id);
      }
    }

    for (const r of rosterOverrides) {
      if (r?.deleted) continue;
      const hit = matchesRecord(r);
      if (hit) {
        return {
          isDuplicate: true,
          matchField: hit.field,
          existingSource: 'STAFF_DIRECTORY',
          reason: `This employee is already admitted in the Corporate Staff & Asset Directory (matched ${hit.field}: ${hit.value}).`,
          matchedRecord: {
            id: r.id,
            name: r.name,
            epfNo: r.epfNo || '',
            nic: r.nic || '',
            email: r.email || '',
            company: r.company || '',
            department: r.department || '',
            status: 'EXISTING_STAFF',
          },
        };
      }
    }

    // 3. Check baseline staff-directory.json
    const baseline = this.loadBaselineStaff();
    for (const raw of baseline) {
      if (deletedBaselineIds.has(raw.id)) continue;
      const merged = overrideMap.has(raw.id)
        ? { ...raw, ...overrideMap.get(raw.id), email: overrideMap.get(raw.id)?.email || raw.email || '' }
        : raw;
      const hit = matchesRecord(merged);
      if (hit) {
        return {
          isDuplicate: true,
          matchField: hit.field,
          existingSource: 'STAFF_DIRECTORY',
          reason: `This employee is already admitted in the Corporate Staff & Asset Directory (matched ${hit.field}: ${hit.value}).`,
          matchedRecord: {
            id: merged.id,
            name: merged.name,
            epfNo: merged.epfNo || '',
            nic: merged.nic || '',
            email: merged.email || '',
            company: merged.company || '',
            department: merged.department || '',
            status: 'EXISTING_STAFF',
          },
        };
      }
    }

    // 4. Check registered user accounts
    const usersRes = await this.usersService.findAll({ limit: 1000 });
    for (const u of (usersRes.data || []) as any[]) {
      const hit = matchesRecord({
        name: u.displayName || `${u.firstName || ''} ${u.lastName || ''}`.trim(),
        nic: u.nic,
        epfNo: u.epfNo,
        email: u.email,
        company: u.company,
      });
      if (hit) {
        return {
          isDuplicate: true,
          matchField: hit.field,
          existingSource: 'SYSTEM_USER',
          reason: `This employee already has a registered account in the system (matched ${hit.field}: ${hit.value}).`,
          matchedRecord: {
            id: u.id,
            name: u.displayName || u.email,
            epfNo: u.epfNo || '',
            nic: u.nic || '',
            email: u.email || '',
            company: u.company || '',
            department: u.departmentName || '',
            status: 'EXISTING_USER',
          },
        };
      }
    }

    return { isDuplicate: false };
  }

  async listSubmissions(currentUser: any) {
    await this.assertAuthorizedUser(currentUser);
    const snap = await this.firebaseService.collection(this.COLLECTION).get();
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    rows.sort(
      (a: any, b: any) =>
        new Date(b.submittedAt || b.createdAt || 0).getTime() -
        new Date(a.submittedAt || a.createdAt || 0).getTime(),
    );
    return rows;
  }

  // Stage 1: Enterer (Anuki, Chenuki, Shavinda) creates onboarding submission -> goes to Certifiers (Ruchini, Kavindu)
  async createSubmission(data: any, currentUser: any) {
    const hrRole = await this.assertAuthorizedUser(currentUser);
    if (hrRole !== 'ENTERER' && hrRole !== 'IT_ADMIN') {
      throw new ForbiddenException(
        'Only HR Onboarding Enterers (Anuki, Chenuki, Shavinda) can enter new onboarding submissions.',
      );
    }

    const name = String(data?.name || '').trim();
    const company = String(data?.company || '').trim();
    const department = String(data?.department || '').trim();
    const designation = String(data?.designation || '').trim();
    const nic = String(data?.nic || '').trim();
    const joinedDate = String(data?.joinedDate || '').trim();

    if (!name) throw new BadRequestException('Employee full name is required.');
    if (!company) throw new BadRequestException('Company is required.');
    if (!department) throw new BadRequestException('Department is required.');
    if (!designation) throw new BadRequestException('Designation is required.');
    if (!nic) throw new BadRequestException('NIC / Passport number is required.');
    if (!joinedDate) throw new BadRequestException('Joined date is required.');

    const dup = await this.checkDuplicate({
      name,
      nic,
      epfNo: data?.epfNo,
      email: data?.email,
      company,
    });
    if (dup.isDuplicate) {
      throw new ConflictException({
        message: dup.reason,
        isDuplicate: true,
        matchField: dup.matchField,
        matchedRecord: dup.matchedRecord,
      });
    }

    const actor = await this.getActorDisplayName(currentUser, 'HR Enterer');
    const id = `hr-onb-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();

    const submission = {
      id,
      name,
      shortName: String(data?.shortName || '').trim(),
      epfNo: String(data?.epfNo || '').trim(),
      email: String(data?.email || '').trim().toLowerCase(),
      company,
      department,
      designation,
      assignedHod: String(data?.assignedHod || '').trim() || '-',
      immediateSupervisor: String(data?.immediateSupervisor || '').trim(),
      nic,
      gender: String(data?.gender || '').trim() || '—',
      joinedDate,
      phone: String(data?.phone || '').trim(),
      workLocation: String(data?.workLocation || '').trim(),
      equipmentNeeded: Array.isArray(data?.equipmentNeeded)
        ? data.equipmentNeeded.map((x: any) => String(x).trim()).filter(Boolean)
        : [],
      notes: String(data?.notes || '').trim(),
      status: 'PENDING_CERTIFICATION',
      submittedById: currentUser.sub,
      submittedByName: actor.name,
      submittedByEmail: actor.email,
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(submission);

    // Notify Certifiers (Ruchini & Kavindu)
    await this.notifyStageUsers('CERTIFIER', {
      title: `Onboarding Needs Certification: ${name}`,
      message: `${actor.name} entered ${name} (${company} • ${department} — ${designation}). Please verify and certify.`,
      type: 'HR_ONBOARDING_SUBMISSION',
      referenceId: id,
      referenceType: 'hr-onboarding',
    });

    return submission;
  }

  // Stage 2: Certifier (Ruchini, Kavindu) certifies -> goes to HOD HR (Dilini)
  async certifySubmission(id: string, currentUser: any, certifyNotes?: string) {
    const hrRole = await this.assertAuthorizedUser(currentUser);
    if (hrRole !== 'CERTIFIER' && hrRole !== 'IT_ADMIN') {
      throw new ForbiddenException(
        'Only HR Onboarding Certifiers (Ruchini or Kavindu) can certify submissions.',
      );
    }

    const docRef = this.firebaseService.doc(this.COLLECTION, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('HR onboarding submission not found.');
    }

    const existing: any = { id: snap.id, ...snap.data() };
    if (existing.status !== 'PENDING_CERTIFICATION') {
      throw new BadRequestException(
        `Cannot certify submission in status "${existing.status}". It must be Pending Certification.`,
      );
    }

    const actor = await this.getActorDisplayName(currentUser, 'HR Certifier');
    const now = new Date().toISOString();

    const updatedSubmission = {
      ...existing,
      status: 'PENDING_HOD_AUTH',
      certifiedById: currentUser.sub,
      certifiedByName: actor.name,
      certifiedByEmail: actor.email,
      certifyNotes: String(certifyNotes || '').trim(),
      certifiedAt: now,
      updatedAt: now,
    };

    await docRef.set(updatedSubmission, { merge: true });

    // Notify HOD HR (Dilini) for Authorization
    await this.notifyStageUsers('AUTHORIZER', {
      title: `Onboarding Ready for HOD HR Authorization: ${existing.name}`,
      message: `${actor.name} certified ${existing.name} (${existing.company} • ${existing.department}). Ready for your authorization.`,
      type: 'HR_ONBOARDING_CERTIFIED',
      referenceId: id,
      referenceType: 'hr-onboarding',
    });

    return updatedSubmission;
  }

  // Stage 3: Authorizer (Dilini - HOD HR) authorizes -> goes to IT Admin for review & asset assignment
  async authorizeSubmission(id: string, currentUser: any, authorizeNotes?: string) {
    const hrRole = await this.assertAuthorizedUser(currentUser);
    if (hrRole !== 'AUTHORIZER' && hrRole !== 'IT_ADMIN') {
      throw new ForbiddenException(
        'Only the Head of HR (Dilini De Silva) can authorize certified HR onboarding submissions.',
      );
    }

    const docRef = this.firebaseService.doc(this.COLLECTION, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('HR onboarding submission not found.');
    }

    const existing: any = { id: snap.id, ...snap.data() };
    if (existing.status !== 'PENDING_HOD_AUTH') {
      throw new BadRequestException(
        `Cannot authorize submission in status "${existing.status}". It must be certified first.`,
      );
    }

    const actor = await this.getActorDisplayName(currentUser, 'Dilini De Silva (HOD HR)');
    const now = new Date().toISOString();

    const updatedSubmission = {
      ...existing,
      status: 'PENDING_ADMIN_REVIEW',
      authorizedById: currentUser.sub,
      authorizedByName: actor.name,
      authorizedByEmail: actor.email,
      authorizeNotes: String(authorizeNotes || '').trim(),
      authorizedAt: now,
      updatedAt: now,
    };

    await docRef.set(updatedSubmission, { merge: true });

    // Notify IT Admins (SYSTEM_ADMIN & IT_MANAGER) to review, admit, and assign assets
    await this.notifyStageUsers('IT_ADMIN', {
      title: `Authorized Onboarding Ready for IT Asset Assignment: ${existing.name}`,
      message: `${actor.name} (HOD HR) authorized ${existing.name} (${existing.company} • ${existing.department}). Ready for IT Admin review and asset assignment.`,
      type: 'HR_ONBOARDING_AUTHORIZED',
      referenceId: id,
      referenceType: 'staff-directory',
    });

    return updatedSubmission;
  }

  // Stage 4: IT Admin reviews & admits authorized employee into Staff Directory (followed by asset assignment)
  async admitSubmission(id: string, currentUser: any, overrides?: any) {
    const docRef = this.firebaseService.doc(this.COLLECTION, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('HR onboarding submission not found.');
    }

    const existing: any = { id: snap.id, ...snap.data() };
    if (existing.status === 'ADMITTED') {
      throw new ConflictException('This employee has already been admitted to the Corporate Staff Directory.');
    }
    if (existing.status !== 'PENDING_ADMIN_REVIEW' && existing.status !== 'PENDING_REVIEW') {
      throw new BadRequestException(
        `Submission must be certified by HR and authorized by HOD HR before IT Admin admission (current status: ${existing.status}).`,
      );
    }

    const finalData = {
      name: String(overrides?.name ?? existing.name ?? '').trim(),
      shortName: String(overrides?.shortName ?? existing.shortName ?? '').trim(),
      epfNo: String(overrides?.epfNo ?? existing.epfNo ?? '').trim(),
      email: String(overrides?.email ?? existing.email ?? '').trim().toLowerCase(),
      company: String(overrides?.company ?? existing.company ?? '').trim() || 'SCI',
      department: String(overrides?.department ?? existing.department ?? '').trim() || 'General',
      designation: String(overrides?.designation ?? existing.designation ?? '').trim() || 'Staff Member',
      assignedHod: String(overrides?.assignedHod ?? existing.assignedHod ?? '').trim() || '-',
      immediateSupervisor: String(overrides?.immediateSupervisor ?? existing.immediateSupervisor ?? '').trim(),
      nic: String(overrides?.nic ?? existing.nic ?? '').trim(),
      gender: String(overrides?.gender ?? existing.gender ?? '').trim() || '—',
      joinedDate: String(overrides?.joinedDate ?? existing.joinedDate ?? '').trim(),
      phone: String(overrides?.phone ?? existing.phone ?? '').trim(),
      workLocation: String(overrides?.workLocation ?? existing.workLocation ?? '').trim(),
    };

    if (!finalData.name) {
      throw new BadRequestException('Employee full name is required.');
    }

    // Verify no duplicate entered the staff directory since submission
    const dup = await this.checkDuplicate(finalData, {
      excludeSubmissionId: id,
      skipSubmissions: true,
    });
    if (dup.isDuplicate) {
      throw new ConflictException({
        message: dup.reason,
        isDuplicate: true,
        matchField: dup.matchField,
        matchedRecord: dup.matchedRecord,
      });
    }

    const createdStaff = await this.usersService.createDirectoryEmployee({
      ...finalData,
      onboardingSubmissionId: id,
      source: 'HR_ONBOARDING_ADMITTED',
    });

    const actor = await this.getActorDisplayName(currentUser, 'Administrator');
    const now = new Date().toISOString();
    const updatedSubmission = {
      ...existing,
      ...finalData,
      status: 'ADMITTED',
      admittedStaffId: createdStaff.id,
      reviewedById: currentUser.sub,
      reviewedByName: actor.name,
      reviewNotes: String(overrides?.reviewNotes || '').trim(),
      reviewedAt: now,
      updatedAt: now,
    };

    await docRef.set(updatedSubmission, { merge: true });

    const notifyIds = Array.from(
      new Set([existing.submittedById, existing.certifiedById, existing.authorizedById].filter(Boolean)),
    );
    await Promise.all(
      notifyIds.map((uid) =>
        this.notificationsService
          .sendNotification({
            userId: uid,
            title: `Onboarding Admitted: ${finalData.name}`,
            message: `${actor.name} admitted ${finalData.name} into the Corporate Staff & Asset Directory.`,
            type: 'HR_ONBOARDING_ADMITTED',
            referenceId: id,
            referenceType: 'hr-onboarding',
          })
          .catch((err) => this.logger.warn(`Failed notifying HR participant ${uid}: ${err}`)),
      ),
    );

    return {
      submission: updatedSubmission,
      staffEntry: createdStaff,
    };
  }

  async rejectSubmission(id: string, currentUser: any, reviewNotes?: string) {
    const hrRole = await this.assertAuthorizedUser(currentUser);
    const docRef = this.firebaseService.doc(this.COLLECTION, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('HR onboarding submission not found.');
    }

    const existing: any = { id: snap.id, ...snap.data() };
    if (existing.status === 'ADMITTED') {
      throw new BadRequestException('Cannot reject an employee who has already been admitted.');
    }
    if (existing.status === 'REJECTED') {
      throw new BadRequestException('This submission has already been returned.');
    }

    const canRejectAtStage =
      hrRole === 'IT_ADMIN' ||
      (hrRole === 'CERTIFIER' && existing.status === 'PENDING_CERTIFICATION') ||
      (hrRole === 'AUTHORIZER' && existing.status === 'PENDING_HOD_AUTH');

    if (!canRejectAtStage) {
      throw new ForbiddenException(
        `You do not have permission to return a submission at stage "${existing.status}".`,
      );
    }

    const actor = await this.getActorDisplayName(currentUser, 'Reviewer');
    const now = new Date().toISOString();
    const updatedSubmission = {
      ...existing,
      status: 'REJECTED',
      rejectedStage: existing.status,
      reviewedById: currentUser.sub,
      reviewedByName: actor.name,
      reviewNotes: String(reviewNotes || '').trim() || `Returned by ${actor.name} for corrections.`,
      reviewedAt: now,
      updatedAt: now,
    };

    await docRef.set(updatedSubmission, { merge: true });

    const notifyIds = Array.from(
      new Set([existing.submittedById, existing.certifiedById].filter(Boolean)),
    );
    await Promise.all(
      notifyIds.map((uid) =>
        this.notificationsService
          .sendNotification({
            userId: uid,
            title: `Onboarding Returned: ${existing.name}`,
            message: `${actor.name} returned ${existing.name}'s onboarding submission: ${updatedSubmission.reviewNotes}`,
            type: 'HR_ONBOARDING_REJECTED',
            referenceId: id,
            referenceType: 'hr-onboarding',
          })
          .catch((err) => this.logger.warn(`Failed notifying HR participant ${uid}: ${err}`)),
      ),
    );

    return updatedSubmission;
  }
}
