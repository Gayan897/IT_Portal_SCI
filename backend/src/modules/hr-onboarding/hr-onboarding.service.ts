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

export const AUTHORIZED_HR_ONBOARDING_EMAILS = [
  'td@steradiancapital.com', // Anuki Wirasinha
  'ihr@steradiancapital.com', // Chenuki Harischandra
  'jr.hr@steradiancapital.com', // Imalka Shavinda
];

const AUTHORIZED_HR_NAME_TOKENS = [
  ['anuki', 'wirasinha'],
  ['anuki', 'wirasingha'],
  ['chenuki', 'harischandra'],
  ['imalka', 'shavinda'],
  ['shavinda', 'wanniarachchi'],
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

  async isAuthorizedUser(currentUser: any): Promise<boolean> {
    if (!currentUser) return false;
    if (
      currentUser.role === Role.SYSTEM_ADMIN ||
      currentUser.role === Role.IT_MANAGER
    ) {
      return true;
    }

    const email = String(currentUser.email || '').trim().toLowerCase();
    if (email && AUTHORIZED_HR_ONBOARDING_EMAILS.includes(email)) {
      return true;
    }

    const dbUser = currentUser.sub
      ? await this.usersService.findById(currentUser.sub).catch(() => null)
      : null;
    const dbEmail = String(dbUser?.email || '').trim().toLowerCase();
    if (dbEmail && AUTHORIZED_HR_ONBOARDING_EMAILS.includes(dbEmail)) {
      return true;
    }

    const fullName = `${dbUser?.displayName || ''} ${dbUser?.firstName || ''} ${dbUser?.lastName || ''} ${currentUser.displayName || ''}`.toLowerCase();
    return AUTHORIZED_HR_NAME_TOKENS.some((tokens) =>
      tokens.every((t) => fullName.includes(t)),
    );
  }

  async assertAuthorizedUser(currentUser: any) {
    const allowed = await this.isAuthorizedUser(currentUser);
    if (!allowed) {
      throw new ForbiddenException(
        'Access restricted to authorized HR Onboarding team members (Anuki, Chenuki, Shavinda) and IT Administrators.',
      );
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

    // 1. Check HR onboarding submissions (Pending Review or Already Admitted)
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
              : 'already submitted and pending Admin review';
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

  async createSubmission(data: any, currentUser: any) {
    await this.assertAuthorizedUser(currentUser);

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

    const submitter = await this.usersService.findById(currentUser.sub).catch(() => null);
    const submittedByName =
      submitter?.displayName ||
      `${submitter?.firstName || ''} ${submitter?.lastName || ''}`.trim() ||
      currentUser?.email ||
      'HR Member';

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
      status: 'PENDING_REVIEW',
      submittedById: currentUser.sub,
      submittedByName,
      submittedByEmail: String(submitter?.email || currentUser?.email || '').toLowerCase(),
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(submission);

    // Notify all active SYSTEM_ADMIN and IT_MANAGER users
    try {
      const [adminsRes, managersRes] = await Promise.all([
        this.usersService.findAll({ role: Role.SYSTEM_ADMIN, isActive: true, limit: 100 }),
        this.usersService.findAll({ role: Role.IT_MANAGER, isActive: true, limit: 100 }),
      ]);
      const recipients = new Map<string, any>();
      [...(adminsRes.data || []), ...(managersRes.data || [])].forEach((u: any) => {
        if (u?.id) recipients.set(u.id, u);
      });

      await Promise.all(
        Array.from(recipients.values()).map((adminUser) =>
          this.notificationsService.sendNotification({
            userId: adminUser.id,
            title: `New Employee Onboarding: ${name}`,
            message: `${submittedByName} (HR) submitted ${name} (${company} • ${department} — ${designation}) for admission review.`,
            type: 'HR_ONBOARDING_SUBMISSION',
            referenceId: id,
            referenceType: 'staff-directory',
          }),
        ),
      );
    } catch (err) {
      this.logger.warn(`Failed sending admin notifications for HR submission ${id}: ${err}`);
    }

    return submission;
  }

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

    const reviewer = await this.usersService.findById(currentUser.sub).catch(() => null);
    const reviewedByName =
      reviewer?.displayName ||
      `${reviewer?.firstName || ''} ${reviewer?.lastName || ''}`.trim() ||
      currentUser?.email ||
      'Administrator';

    const now = new Date().toISOString();
    const updatedSubmission = {
      ...existing,
      ...finalData,
      status: 'ADMITTED',
      admittedStaffId: createdStaff.id,
      reviewedById: currentUser.sub,
      reviewedByName,
      reviewNotes: String(overrides?.reviewNotes || '').trim(),
      reviewedAt: now,
      updatedAt: now,
    };

    await docRef.set(updatedSubmission, { merge: true });

    if (existing.submittedById) {
      this.notificationsService
        .sendNotification({
          userId: existing.submittedById,
          title: `Onboarding Admitted: ${finalData.name}`,
          message: `${reviewedByName} reviewed and admitted ${finalData.name} into the Corporate Staff & Asset Directory.`,
          type: 'HR_ONBOARDING_ADMITTED',
          referenceId: id,
          referenceType: 'hr-onboarding',
        })
        .catch((err) => this.logger.warn(`Failed notifying HR submitter: ${err}`));
    }

    return {
      submission: updatedSubmission,
      staffEntry: createdStaff,
    };
  }

  async rejectSubmission(id: string, currentUser: any, reviewNotes?: string) {
    const docRef = this.firebaseService.doc(this.COLLECTION, id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new NotFoundException('HR onboarding submission not found.');
    }

    const existing: any = { id: snap.id, ...snap.data() };
    if (existing.status === 'ADMITTED') {
      throw new BadRequestException('Cannot reject an employee who has already been admitted.');
    }

    const reviewer = await this.usersService.findById(currentUser.sub).catch(() => null);
    const reviewedByName =
      reviewer?.displayName ||
      `${reviewer?.firstName || ''} ${reviewer?.lastName || ''}`.trim() ||
      currentUser?.email ||
      'Administrator';

    const now = new Date().toISOString();
    const updatedSubmission = {
      ...existing,
      status: 'REJECTED',
      reviewedById: currentUser.sub,
      reviewedByName,
      reviewNotes: String(reviewNotes || '').trim() || 'Returned by Administrator for corrections.',
      reviewedAt: now,
      updatedAt: now,
    };

    await docRef.set(updatedSubmission, { merge: true });

    if (existing.submittedById) {
      this.notificationsService
        .sendNotification({
          userId: existing.submittedById,
          title: `Onboarding Returned: ${existing.name}`,
          message: `${reviewedByName} returned ${existing.name}'s onboarding submission: ${updatedSubmission.reviewNotes}`,
          type: 'HR_ONBOARDING_REJECTED',
          referenceId: id,
          referenceType: 'hr-onboarding',
        })
        .catch((err) => this.logger.warn(`Failed notifying HR submitter: ${err}`));
    }

    return updatedSubmission;
  }
}
