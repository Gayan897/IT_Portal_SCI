import { Injectable, NotFoundException, OnModuleInit, Logger } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { AssetStatus, AssetType, Role } from '../../common/interfaces/types';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class AssetsService implements OnModuleInit {
  private readonly logger = new Logger(AssetsService.name);
  private readonly COLLECTION = 'assets';
  private readonly RESET_MARKER_COLLECTION = 'system_config';
  private readonly RESET_MARKER_DOC = 'assets_manual_reset_v1';

  constructor(private firebaseService: FirebaseService) {}

  onModuleInit() {
    // Run the one-time Firestore asset reset in the background so it never
    // blocks NestJS from binding port 3000 if Firestore is slow or unreachable.
    void this.runAssetResetMigration().catch((err: any) => {
      this.logger.warn(`Could not verify asset reset migration on init: ${err?.message || err}`);
    });
  }

  private async runAssetResetMigration() {
    try {
      const markerRef = this.firebaseService.doc(
        this.RESET_MARKER_COLLECTION,
        this.RESET_MARKER_DOC,
      );
      const markerSnap = await markerRef.get();

      if (!markerSnap.exists) {
        const snap = await this.firebaseService.collection(this.COLLECTION).get();
        let clearedCount = 0;

        if (!snap.empty) {
          const docs = snap.docs;
          for (let i = 0; i < docs.length; i += 400) {
            const batch = this.firebaseService.batch();
            docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
          clearedCount = docs.length;
        }

        await markerRef.set({
          completedAt: new Date().toISOString(),
          clearedCount,
          note: 'Cleared pre-seeded IT assets for manual 16-field assignment workflow.',
        });
        this.logger.log(
          `One-time asset reset complete: removed ${clearedCount} pre-existing assets from Firestore.`,
        );
      }
    } catch (err: any) {
      this.logger.warn(`Could not verify asset reset migration on init: ${err?.message || err}`);
    }
  }

  private getBaselineAssets(): any[] {
    try {
      const possiblePaths = [
        path.resolve(process.cwd(), 'src/data/it-assets-inventory.json'),
        path.resolve(process.cwd(), 'backend/src/data/it-assets-inventory.json'),
        path.resolve(__dirname, '../../data/it-assets-inventory.json'),
        path.resolve(__dirname, '../../../src/data/it-assets-inventory.json'),
      ];

      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          const raw = fs.readFileSync(p, 'utf-8');
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        }
      }
    } catch (e: any) {
      this.logger.error(`Failed to read it-assets-inventory.json baseline: ${e.message}`);
    }
    return [];
  }

  async seedInventory(): Promise<{ message: string; count: number }> {
    const baseline = this.getBaselineAssets();
    if (!baseline || baseline.length === 0) {
      return { message: 'No baseline inventory data found to seed', count: 0 };
    }

    try {
      for (let i = 0; i < baseline.length; i += 400) {
        const batch = this.firebaseService.batch();
        baseline.slice(i, i + 400).forEach((asset) => {
          const docRef = this.firebaseService.doc(this.COLLECTION, asset.id);
          batch.set(docRef, asset, { merge: true });
        });
        await batch.commit();
      }
      this.logger.log(`Successfully seeded ${baseline.length} assets into Firestore!`);
      return { message: `Seeded ${baseline.length} assets successfully`, count: baseline.length };
    } catch (err: any) {
      this.logger.error(`Error during Firestore seed: ${err.message}`);
      return { message: `Failed to commit to Firestore: ${err.message}`, count: 0 };
    }
  }

  private async reserveAssetTags(needed: number): Promise<string[]> {
    if (needed <= 0) return [];
    const counterRef = this.firebaseService.doc('counters', 'assets');
    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      const startCount = counterDoc.exists ? counterDoc.data()?.count || 0 : 0;
      const endCount = startCount + needed;
      transaction.set(counterRef, { count: endCount }, { merge: true });
      const tags: string[] = [];
      for (let i = startCount + 1; i <= endCount; i++) {
        tags.push(`AST-${String(i).padStart(5, '0')}`);
      }
      return tags;
    });
  }

  private async generateAssetTag(): Promise<string> {
    const [tag] = await this.reserveAssetTags(1);
    return tag;
  }

  private resolveTypeEnum(deviceTypeInput?: string, explicitType?: string): AssetType {
    const combined = `${explicitType || ''} ${deviceTypeInput || ''}`.trim().toUpperCase();
    if (combined.includes('LAPTOP') || combined.includes('NOTEBOOK')) return AssetType.LAPTOP;
    if (combined.includes('DESKTOP') || combined.includes('PC') || combined.includes('WORKSTATION')) {
      return AssetType.DESKTOP;
    }
    if (combined.includes('MONITOR') || combined.includes('DISPLAY') || combined.includes('SCREEN')) {
      return AssetType.MONITOR;
    }
    if (combined.includes('PRINTER') || combined.includes('SCANNER')) return AssetType.PRINTER;
    if (combined.includes('SERVER')) return AssetType.SERVER;
    if (combined.includes('ROUTER')) return AssetType.ROUTER;
    if (combined.includes('SWITCH')) return AssetType.SWITCH;
    if (combined.includes('LICENSE') || combined.includes('SOFTWARE')) {
      return AssetType.SOFTWARE_LICENSE;
    }
    if (Object.values(AssetType).includes(combined as AssetType)) {
      return combined as AssetType;
    }
    return AssetType.OTHER;
  }

  private norm(str?: string | null): string {
    return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private async resolveMatchingUser(
    name?: string | null,
    email?: string | null,
    userId?: string | null,
  ): Promise<{ id?: string; email?: string; company?: string; department?: string; designation?: string } | null> {
    try {
      if (userId) {
        const direct = await this.firebaseService.doc('users', userId).get();
        if (direct.exists) {
          const d = direct.data() || {};
          return {
            id: direct.id,
            email: d.email,
            company: d.company,
            department: d.departmentName || d.department,
            designation: d.designation,
          };
        }
      }

      const cleanEmail = (email || '').trim().toLowerCase();
      const targetNorm = this.norm(name);
      if (!cleanEmail && !targetNorm) return null;

      const snap = await this.firebaseService.collection('users').get();
      for (const doc of snap.docs) {
        const u = doc.data() || {};
        const uEmail = (u.email || '').trim().toLowerCase();
        const uDisplay = this.norm(u.displayName || `${u.firstName || ''} ${u.lastName || ''}`);
        if (cleanEmail && uEmail === cleanEmail) {
          return {
            id: doc.id,
            email: u.email,
            company: u.company,
            department: u.departmentName || u.department,
            designation: u.designation,
          };
        }
        if (targetNorm && uDisplay && uDisplay === targetNorm) {
          return {
            id: doc.id,
            email: u.email,
            company: u.company,
            department: u.departmentName || u.department,
            designation: u.designation,
          };
        }
      }
    } catch (err: any) {
      this.logger.warn(`User lookup skipped for asset assignment: ${err.message}`);
    }
    return null;
  }

  private matchesUserPerson(asset: any, user: any): boolean {
    if (!user) return false;
    const userId = user.sub || user.id;
    const userEmail = (user.email || '').trim().toLowerCase();
    const userDisplay = (
      user.displayName || `${user.firstName || ''} ${user.lastName || ''}`
    )
      .trim()
      .toLowerCase();
    const normDisplay = this.norm(userDisplay);
    const userFirst = this.norm(user.firstName || '');
    const userLast = this.norm(user.lastName || '');

    const aId = asset.assignedToId;
    const aEmail = (asset.assignedToEmail || '').trim().toLowerCase();
    const aName = (asset.assignedToName || '').trim().toLowerCase();
    const normAName = this.norm(aName);

    const matchId = Boolean(userId && aId && (aId === userId || aId === user.sub || aId === user.id));
    const matchEmail = Boolean(userEmail && aEmail && userEmail === aEmail);
    const matchName = Boolean(
      normDisplay &&
        normAName &&
        (normDisplay === normAName ||
          (normDisplay.length >= 4 && normAName.includes(normDisplay)) ||
          (normAName.length >= 4 && normDisplay.includes(normAName)) ||
          (userFirst.length >= 3 &&
            userLast.length >= 3 &&
            normAName.includes(userFirst) &&
            normAName.includes(userLast))),
    );

    return matchId || matchEmail || matchName;
  }

  private buildAssetDocument(
    data: any,
    id: string,
    assetTag: string,
    matchedUser: { id?: string; email?: string; company?: string; department?: string; designation?: string } | null,
    now: string,
  ) {
    const rawUser = (data.assignedToName ?? data.user ?? '').trim();
    const assignedToName = rawUser || null;
    const assignedToId = assignedToName ? data.assignedToId || matchedUser?.id || null : null;
    const assignedToEmail = assignedToName
      ? data.assignedToEmail || matchedUser?.email || null
      : null;

    const deviceType = (data.deviceType || data.type || 'Desktop').trim();
    const typeEnum = this.resolveTypeEnum(deviceType, data.type);

    const hdd = (data.hdd ?? data.hddSize ?? '').trim();
    const ssd = (data.ssd ?? data.updatedSsd ?? '').trim();
    const ram = (data.ram ?? data.ramGb ?? '').trim();
    const processor = (data.processor ?? '').trim();
    const model = (data.model ?? '').trim();
    const computerName = (data.computerName ?? '').trim();
    const details = (data.details ?? '').trim();
    const description = (data.description ?? data.notes ?? '').trim();
    const company = (data.company ?? matchedUser?.company ?? '').trim();
    const billingCompany = (
      data.billingCompany ??
      data.billedCompany ??
      company ??
      ''
    ).trim();
    const department = (
      data.department ??
      data.departmentName ??
      matchedUser?.department ??
      ''
    ).trim();
    const designation = (data.designation ?? matchedUser?.designation ?? '').trim();
    const serialNumber = (data.serialNumber ?? '').trim();
    const imeiNumber = (data.imeiNumber ?? data.imei ?? '').trim();
    const hasBackcover = Boolean(data.hasBackcover);
    const hasTemperedGlass = Boolean(data.hasTemperedGlass);
    const mobileSimStatus = (data.mobileSimStatus || '').trim();
    const simNumber = (data.simNumber || '').trim();

    const storageParts = [ssd ? `SSD: ${ssd}` : '', hdd ? `HDD: ${hdd}` : ''].filter(Boolean);
    const storageSummary = (data.storage || storageParts.join(' / ')).trim();

    const allocationStatus = assignedToName ? 'ASSIGNED_ACTIVE' : data.allocationStatus || 'IT_POOL';
    const status = assignedToName ? AssetStatus.IN_USE : data.status || AssetStatus.AVAILABLE;

    return {
      id,
      assetCode: assetTag,
      assetTag,
      name: (data.name || `${deviceType}${model ? ` - ${model}` : ''}`).trim() || assetTag,
      type: typeEnum,
      deviceType,
      serialNumber,
      imeiNumber,
      hasBackcover,
      hasTemperedGlass,
      mobileSimStatus,
      simNumber,
      manufacturer: (data.manufacturer || '').trim(),
      model,
      computerName,
      processor,
      ram,
      hdd,
      ssd,
      storage: storageSummary,
      company,
      billingCompany,
      billedCompany: billingCompany,
      department,
      departmentName: department,
      designation,
      details,
      description,
      notes: description,
      assignedHod: (data.assignedHod || '').trim(),
      status,
      allocationStatus,
      assignedToId,
      assignedToName,
      assignedToEmail,
      formerUser: data.formerUser || null,
      location: (data.location || '').trim() || 'Head Office',
      maintenanceHistory: [],
      relatedTicketIds: [],
      qrCode: `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(assetTag)}`,
      createdAt: now,
      updatedAt: now,
    };
  }

  async create(data: any) {
    const manualCode = (
      data.assetCode ||
      data.assetTag ||
      data.code ||
      data.manualId ||
      ''
    ).trim();
    const assetTag = manualCode || (await this.generateAssetTag());
    const id = (data.id && !data.manualId ? data.id : '') || this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const rawUser = (data.assignedToName ?? data.user ?? '').trim();
    const matchedUser = rawUser
      ? await this.resolveMatchingUser(rawUser, data.assignedToEmail, data.assignedToId)
      : null;

    const asset = this.buildAssetDocument(data, id, assetTag, matchedUser, now);
    await this.firebaseService.doc(this.COLLECTION, id).set(asset);
    return asset;
  }

  async bulkCreate(body: { assignee?: any; items: any[] }) {
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
      return { count: 0, assets: [] };
    }

    const assignee = body?.assignee || {};
    const mergedItems = rawItems.map((item) => ({
      ...assignee,
      ...item,
      assignedToName: (item?.assignedToName ?? item?.user ?? assignee?.assignedToName ?? assignee?.userName ?? '').trim(),
      assignedToId: item?.assignedToId ?? assignee?.assignedToId ?? assignee?.userId ?? '',
      assignedToEmail: item?.assignedToEmail ?? assignee?.assignedToEmail ?? assignee?.userEmail ?? '',
      company: (item?.company ?? assignee?.company ?? '').trim(),
      designation: (item?.designation ?? assignee?.designation ?? '').trim(),
      department: (item?.department ?? item?.departmentName ?? assignee?.department ?? assignee?.departmentName ?? '').trim(),
      billingCompany: (item?.billingCompany ?? item?.billedCompany ?? assignee?.billingCompany ?? assignee?.billedCompany ?? assignee?.company ?? '').trim(),
    }));

    // Pre-allocate sequential tags for items without a manual assetCode
    const blankTagCount = mergedItems.filter(
      (i) => !(i.assetCode || i.assetTag || i.code || i.manualId || '').trim(),
    ).length;
    const autoTags = await this.reserveAssetTags(blankTagCount);
    let autoTagIdx = 0;

    // Cache resolved user lookups so assigning 5 assets to the same employee does 1 lookup
    const userCache = new Map<string, any>();
    const createdAssets: any[] = [];
    const baseTime = Date.now();

    for (let idx = 0; idx < mergedItems.length; idx++) {
      const item = mergedItems[idx];
      const manualCode = (item.assetCode || item.assetTag || item.code || item.manualId || '').trim();
      const assetTag = manualCode || autoTags[autoTagIdx++];
      const id = this.firebaseService.generateId(this.COLLECTION);
      const rawUser = (item.assignedToName || '').trim();

      let matchedUser: any = null;
      if (rawUser) {
        const cacheKey = `${item.assignedToId || ''}|${item.assignedToEmail || ''}|${rawUser.toLowerCase()}`;
        if (userCache.has(cacheKey)) {
          matchedUser = userCache.get(cacheKey);
        } else {
          matchedUser = await this.resolveMatchingUser(rawUser, item.assignedToEmail, item.assignedToId);
          userCache.set(cacheKey, matchedUser);
        }
      }

      const now = new Date(baseTime + idx).toISOString();
      createdAssets.push(this.buildAssetDocument(item, id, assetTag, matchedUser, now));
    }

    for (let i = 0; i < createdAssets.length; i += 400) {
      const batch = this.firebaseService.batch();
      createdAssets.slice(i, i + 400).forEach((asset) => {
        batch.set(this.firebaseService.doc(this.COLLECTION, asset.id), asset);
      });
      await batch.commit();
    }

    return {
      count: createdAssets.length,
      assets: createdAssets,
    };
  }

  async findAll(
    type?: string,
    status?: string,
    user?: any,
    company?: string,
    allocationStatus?: string,
    department?: string,
  ) {
    let assets: any[] = [];

    try {
      let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);
      if (type) query = query.where('type', '==', type.toUpperCase());
      if (status) query = query.where('status', '==', status);
      const snap = await query.get();

      if (!snap.empty) {
        assets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
    } catch (err: any) {
      this.logger.warn(`Firestore assets read failed: ${err.message}`);
    }

    // Sort newest first / by asset code cleanly
    assets.sort((a, b) => {
      const tDiff = new Date(b.updatedAt || b.createdAt || 0).getTime() -
        new Date(a.updatedAt || a.createdAt || 0).getTime();
      if (tDiff !== 0) return tDiff;
      return String(a.assetCode || '').localeCompare(String(b.assetCode || ''));
    });

    // Optional query parameter filtering
    if (company && company !== 'ALL') {
      const compLower = company.toLowerCase();
      assets = assets.filter(
        (a) => (a.company || a.billingCompany || '').toLowerCase() === compLower,
      );
    }
    if (allocationStatus && allocationStatus !== 'ALL') {
      assets = assets.filter((a) => a.allocationStatus === allocationStatus);
    }
    if (department && department !== 'ALL') {
      const deptLower = department.toLowerCase();
      assets = assets.filter(
        (a) => (a.department || a.departmentName || '').toLowerCase() === deptLower,
      );
    }

    // STRICT ROLE-BASED ACCESS CONTROL
    // 1. EMPLOYEE: Can ONLY view assets specifically assigned to their person.
    if (user?.role === Role.EMPLOYEE) {
      assets = assets.filter((a) => {
        const explicitlyUnassigned =
          a.allocationStatus === 'IT_POOL' && !a.rmmDeviceId && !a.assignedToEmail && !a.assignedToId;
        if (explicitlyUnassigned) return false;

        const isAssigned =
          a.allocationStatus === 'ASSIGNED_ACTIVE' ||
          a.status === 'IN_USE' ||
          Boolean(a.rmmDeviceId) ||
          Boolean((a.assignedToName || a.assignedToEmail || a.assignedToId || '').trim());
        if (!isAssigned) return false;
        return this.matchesUserPerson(a, user);
      });
      return assets;
    }

    // 2. HOD: Can view assets assigned directly to themselves (by IT Admin)
    //    AND assets assigned to/belonging to members of their department & company.
    if (user?.role === Role.HOD) {
      const userDept = (user.departmentName || user.department || '').trim().toLowerCase();
      const userComp = (user.company || '').trim().toLowerCase();

      assets = assets.filter((a) => {
        if (this.matchesUserPerson(a, user)) {
          return true;
        }

        const aDept = (a.departmentName || a.department || '').trim().toLowerCase();
        const aComp = (a.company || a.billingCompany || '').trim().toLowerCase();

        const deptMatch = Boolean(
          userDept &&
            aDept &&
            (aDept === userDept || aDept.includes(userDept) || userDept.includes(aDept)),
        );
        const compMatch =
          !userComp ||
          !aComp ||
          aComp === userComp ||
          aComp.includes(userComp) ||
          userComp.includes(aComp);

        return deptMatch && compMatch;
      });
      return assets;
    }

    // 3. SYSTEM_ADMIN, IT_MANAGER, IT_ASSISTANT: Full access to all assets
    return assets;
  }

  async findById(id: string) {
    try {
      const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
      if (doc.exists) {
        return { id: doc.id, ...doc.data() };
      }
    } catch {
      // fall through
    }
    throw new NotFoundException('Asset not found');
  }

  async update(id: string, data: any) {
    const existing: any = await this.findById(id);

    const hasUserField =
      Object.prototype.hasOwnProperty.call(data, 'assignedToName') ||
      Object.prototype.hasOwnProperty.call(data, 'user');

    let assignedUpdates: Record<string, any> = {};
    if (hasUserField) {
      const rawUser = (data.assignedToName ?? data.user ?? '').trim();
      if (rawUser) {
        const matched = await this.resolveMatchingUser(
          rawUser,
          data.assignedToEmail,
          data.assignedToId,
        );
        assignedUpdates = {
          assignedToName: rawUser,
          assignedToId: data.assignedToId || matched?.id || existing.assignedToId || null,
          assignedToEmail:
            data.assignedToEmail || matched?.email || existing.assignedToEmail || null,
          allocationStatus: 'ASSIGNED_ACTIVE',
          status: AssetStatus.IN_USE,
          formerUser: null,
        };
      } else {
        assignedUpdates = {
          assignedToName: null,
          assignedToId: null,
          assignedToEmail: null,
          allocationStatus: 'IT_POOL',
          status: AssetStatus.AVAILABLE,
        };
      }
    }

    const assetCode = (
      data.assetCode ??
      data.assetTag ??
      data.code ??
      existing.assetCode ??
      existing.assetTag ??
      ''
    ).trim();
    const deviceType = (data.deviceType ?? existing.deviceType ?? 'Desktop').trim();
    const typeEnum = this.resolveTypeEnum(deviceType, data.type ?? existing.type);
    const hdd = (data.hdd ?? existing.hdd ?? '').trim();
    const ssd = (data.ssd ?? data.updatedSsd ?? existing.ssd ?? '').trim();
    const storageParts = [ssd ? `SSD: ${ssd}` : '', hdd ? `HDD: ${hdd}` : ''].filter(Boolean);
    const storageSummary = (data.storage ?? storageParts.join(' / ')).trim();

    const description =
      data.description !== undefined || data.notes !== undefined
        ? (data.description ?? data.notes ?? '').trim()
        : existing.description ?? existing.notes ?? '';

    const billingCompany = (
      data.billingCompany ??
      data.billedCompany ??
      existing.billingCompany ??
      existing.billedCompany ??
      ''
    ).trim();

    const department = (
      data.department ??
      data.departmentName ??
      existing.department ??
      existing.departmentName ??
      ''
    ).trim();

    const imeiNumber = (data.imeiNumber ?? data.imei ?? existing.imeiNumber ?? '').trim();
    const hasBackcover =
      data.hasBackcover !== undefined ? Boolean(data.hasBackcover) : Boolean(existing.hasBackcover);
    const hasTemperedGlass =
      data.hasTemperedGlass !== undefined
        ? Boolean(data.hasTemperedGlass)
        : Boolean(existing.hasTemperedGlass);
    const mobileSimStatus = (
      data.mobileSimStatus !== undefined ? data.mobileSimStatus : existing.mobileSimStatus || ''
    ).trim();
    const simNumber = (
      data.simNumber !== undefined ? data.simNumber : existing.simNumber || ''
    ).trim();

    const updates: Record<string, any> = {
      ...data,
      ...assignedUpdates,
      assetCode,
      assetTag: assetCode,
      deviceType,
      type: typeEnum,
      imeiNumber,
      hasBackcover,
      hasTemperedGlass,
      mobileSimStatus,
      simNumber,
      hdd,
      ssd,
      storage: storageSummary,
      description,
      notes: description,
      billingCompany,
      billedCompany: billingCompany,
      department,
      departmentName: department,
      qrCode: `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(assetCode || id)}`,
      updatedAt: new Date().toISOString(),
    };

    delete updates.id;
    delete updates.user;
    delete updates.updatedSsd;
    delete updates.imei;

    await this.firebaseService.doc(this.COLLECTION, id).set(updates, { merge: true });
    return this.findById(id);
  }

  async remove(id: string) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).delete();
    return { deleted: true, id };
  }

  private buildAssignUpdates(
    asset: any,
    body: {
      userId?: string;
      userName: string;
      userEmail?: string;
      company?: string;
      departmentId?: string;
      departmentName?: string;
      designation?: string;
    },
    matched: { id?: string; email?: string; company?: string; department?: string; designation?: string } | null,
  ) {
    return {
      status: AssetStatus.IN_USE,
      allocationStatus: 'ASSIGNED_ACTIVE',
      assignedToId: matched?.id || body.userId || null,
      assignedToName: body.userName,
      assignedToEmail: body.userEmail || matched?.email || null,
      company: body.company || matched?.company || asset.company || '',
      billingCompany: body.company || asset.billingCompany || asset.company || '',
      billedCompany:
        body.company || asset.billedCompany || asset.billingCompany || asset.company || '',
      department: body.departmentName || matched?.department || asset.department || '',
      departmentName:
        body.departmentName || matched?.department || asset.departmentName || asset.department || '',
      designation: body.designation || matched?.designation || asset.designation || '',
      formerUser: null,
      updatedAt: new Date().toISOString(),
    };
  }

  async assign(
    id: string,
    body: {
      userId: string;
      userName: string;
      userEmail?: string;
      company?: string;
      departmentId?: string;
      departmentName?: string;
      designation?: string;
    },
  ) {
    const asset: any = await this.findById(id);
    const matched = await this.resolveMatchingUser(body.userName, body.userEmail, body.userId);
    const updates = this.buildAssignUpdates(asset, body, matched);

    await this.firebaseService.doc(this.COLLECTION, id).set(updates, { merge: true });
    return { ...asset, ...updates };
  }

  async bulkAssign(body: {
    assetIds: string[];
    userId?: string;
    userName: string;
    userEmail?: string;
    company?: string;
    departmentId?: string;
    departmentName?: string;
    designation?: string;
  }) {
    const ids = Array.from(new Set((body?.assetIds || []).filter(Boolean)));
    if (ids.length === 0) {
      return { count: 0, assets: [] };
    }

    const matched = await this.resolveMatchingUser(body.userName, body.userEmail, body.userId);
    const docs = await Promise.all(
      ids.map((id) => this.firebaseService.doc(this.COLLECTION, id).get()),
    );

    const updatedAssets: any[] = [];
    const pairs: Array<{ ref: FirebaseFirestore.DocumentReference; updates: any }> = [];

    docs.forEach((doc) => {
      if (!doc.exists) return;
      const asset = { id: doc.id, ...doc.data() };
      const updates = this.buildAssignUpdates(asset, body, matched);
      pairs.push({ ref: doc.ref, updates });
      updatedAssets.push({ ...asset, ...updates });
    });

    for (let i = 0; i < pairs.length; i += 400) {
      const batch = this.firebaseService.batch();
      pairs.slice(i, i + 400).forEach(({ ref, updates }) => {
        batch.set(ref, updates, { merge: true });
      });
      await batch.commit();
    }

    return {
      count: updatedAssets.length,
      assets: updatedAssets,
    };
  }

  async unassign(id: string) {
    const asset: any = await this.findById(id);
    const updates: any = {
      status: AssetStatus.AVAILABLE,
      allocationStatus: 'IT_POOL',
      assignedToId: null,
      assignedToName: null,
      assignedToEmail: null,
      formerUser: asset.assignedToName ? `${asset.assignedToName} (Unassigned)` : null,
      updatedAt: new Date().toISOString(),
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(updates, { merge: true });
    return { ...asset, ...updates };
  }

  async unassignAll(): Promise<{ message: string; count: number }> {
    const snap = await this.firebaseService.collection(this.COLLECTION).get();
    if (snap.empty) {
      return { message: 'No assets to unassign', count: 0 };
    }

    const now = new Date().toISOString();
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = this.firebaseService.batch();
      docs.slice(i, i + 400).forEach((d) => {
        batch.set(
          d.ref,
          {
            status: AssetStatus.AVAILABLE,
            allocationStatus: 'IT_POOL',
            assignedToId: null,
            assignedToName: null,
            assignedToEmail: null,
            updatedAt: now,
          },
          { merge: true },
        );
      });
      await batch.commit();
    }

    return {
      message: `Unassigned all users from ${docs.length} asset(s)`,
      count: docs.length,
    };
  }

  async clearAll(): Promise<{ message: string; count: number }> {
    const snap = await this.firebaseService.collection(this.COLLECTION).get();
    if (snap.empty) {
      return { message: 'Asset inventory is already empty', count: 0 };
    }

    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = this.firebaseService.batch();
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    return {
      message: `Removed ${docs.length} IT asset(s) from inventory`,
      count: docs.length,
    };
  }

  async addMaintenanceRecord(
    id: string,
    record: { description: string; cost?: number; performedBy: string },
  ) {
    await this.findById(id);
    const maintenanceEntry = {
      date: new Date().toISOString(),
      ...record,
    };
    await this.firebaseService.doc(this.COLLECTION, id).update({
      maintenanceHistory: FirebaseService.arrayUnion(maintenanceEntry),
      status: AssetStatus.MAINTENANCE,
      updatedAt: new Date().toISOString(),
    });
    return this.findById(id);
  }
}
