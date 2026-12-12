import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { AssetRequestStatus, Role, AssetType, AssetStatus } from '../../common/interfaces/types';
import { NotificationsService } from '../notifications/notifications.service';

export interface AssetRequestItemDto {
  itemNumber?: number;
  item: string;
  product?: string;
  model?: string;
  serialNumber?: string;
  quantity: number;
  price?: number;
}

@Injectable()
export class AssetRequestsService {
  private readonly COLLECTION = 'asset_requests';

  constructor(
    private firebaseService: FirebaseService,
    private notificationsService: NotificationsService,
  ) {}

  private async generateRequestNumber(): Promise<string> {
    const year = new Date().getFullYear();
    const counterRef = this.firebaseService.doc('counters', 'asset_requests');
    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count, lastYear: year }, { merge: true });
      return `ARF-${year}-${String(count).padStart(4, '0')}`;
    });
  }

  async create(data: any, user: any) {
    const requestNumber = await this.generateRequestNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const rawItems: any[] = Array.isArray(data.items) && data.items.length > 0 ? data.items : [];
    let grandTotal = 0;
    let totalQuantity = 0;

    const items = rawItems.map((it, idx) => {
      const qty = Math.max(1, Number(it.quantity) || 1);
      const unitPrice = Math.max(0, Number(it.price) || 0);
      const rowTotal = qty * unitPrice;
      totalQuantity += qty;
      grandTotal += rowTotal;

      return {
        id: `item-${idx + 1}`,
        itemNumber: idx + 1,
        item: String(it.item || '').trim(),
        product: String(it.product || '').trim(),
        model: String(it.model || '').trim(),
        serialNumber: String(it.serialNumber || '').trim(),
        quantity: qty,
        price: unitPrice,
        totalPrice: rowTotal,
      };
    });

    const requesterDisplayName =
      user.displayName ||
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      user.email;

    const company = data.company || data.billingCompany || user.company || 'Steradian Capital';
    const requestingDepartment = data.requestingDepartment || data.departmentName || user.departmentName || '';
    const departmentHead = data.departmentHead || data.headOfDepartmentName || user.hodName || '';

    const assetRequest = {
      id,
      requestNumber,
      company,
      billingCompany: company,
      formType: data.formType || 'EMPLOYEE_ASSET_REQUEST',
      location: data.location || 'HQ Colombo',
      requestingPerson: data.requestingPerson || requesterDisplayName,
      requestingPersonId: user.id || null,
      requestingPersonEmail: user.email || null,
      departmentId: data.departmentId || user.departmentId || null,
      departmentName: requestingDepartment,
      requestingDepartment,
      departmentHead,
      designation: data.designation || '',
      requestDate: data.requestDate || now.split('T')[0],
      requiredDate: data.requiredDate || '',
      purpose: data.purpose || '',
      requirementType: data.requirementType || 'New requirement',
      assetSpecification: data.assetSpecification || '',
      reusableOption: data.reusableOption || 'To be assessed',
      specialRemarks: data.specialRemarks || '',
      dateReceived: data.dateReceived || '',
      invoiceNumber: data.invoiceNumber || '',
      recommendation: data.recommendation || null,
      recommendationNotes: data.recommendationNotes || '',
      recommendationBy: data.recommendationBy || '',
      recommendationDate: data.recommendationDate || null,
      items,
      totalQuantity,
      grandTotal,
      currency: data.currency || 'LKR',
      vendorDetails: data.vendorDetails || '',
      handedOverDate: data.handedOverDate || null,
      status: data.status || AssetRequestStatus.PENDING_APPROVAL,
      approvals: {
        requestor: {
          name: requesterDisplayName,
          date: now.split('T')[0],
          signed: true,
          comments: '',
        },
        headOfDepartment: {
          name: departmentHead,
          date: null,
          signed: false,
          comments: '',
        },
        itDepartment: {
          name: data.itDepartmentName || '',
          date: null,
          signed: false,
          comments: '',
        },
        director: {
          name: data.directorName || '',
          date: null,
          signed: false,
          comments: '',
        },
      },
      createdAt: now,
      updatedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(assetRequest);

    // Notify department HOD(s) and IT Admin / IT Manager
    try {
      await this.notificationsService.notifyRoles(
        [Role.SYSTEM_ADMIN, Role.IT_MANAGER],
        {
          title: `New Asset Request: ${requestNumber}`,
          message: `${assetRequest.requestingPerson} (${company}${requestingDepartment ? ` • ${requestingDepartment}` : ''}) submitted an asset request.`,
          type: 'ASSET_REQUEST_CREATED',
          referenceId: id,
          referenceType: 'asset-request',
        },
        user?.id || user?.sub,
      );

      if (requestingDepartment) {
        const hodSnap = await this.firebaseService
          .collection('users')
          .where('role', '==', Role.HOD)
          .where('isActive', '==', true)
          .get();
        const deptLower = requestingDepartment.trim().toLowerCase();
        const compLower = company.trim().toLowerCase();
        await Promise.all(
          hodSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }))
            .filter(
              (h) =>
                (h.departmentName || '').trim().toLowerCase() === deptLower &&
                (!h.company || !compLower || h.company.trim().toLowerCase() === compLower),
            )
            .map((h) =>
              this.notificationsService.sendNotification({
                userId: h.id,
                title: `Department Asset Approval: ${requestNumber}`,
                message: `${assetRequest.requestingPerson} requested IT equipment (${requestingDepartment}). Please review.`,
                type: 'ASSET_REQUEST_CREATED',
                referenceId: id,
                referenceType: 'asset-request',
              }),
            ),
        );
      }
    } catch {
      // non-fatal notification error
    }

    return assetRequest;
  }

  async findAll(user: any, company?: string, status?: string) {
    let query: FirebaseFirestore.Query = this.firebaseService.collection(this.COLLECTION);

    if (company) {
      query = query.where('billingCompany', '==', company);
    }
    if (status) {
      query = query.where('status', '==', status);
    }

    const snap = await query.get();
    let requests = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as any[];

    // If EMPLOYEE role, restrict to requests made by this user
    if (user.role === Role.EMPLOYEE) {
      requests = requests.filter(
        (r) =>
          r.requestingPersonId === user.id ||
          r.requestingPersonEmail === user.email,
      );
    } else if (user.role === Role.HOD) {
      // STRICT PRIVACY & SECURITY: HOD can ONLY see requests from their own department & company!
      const userDept = (user.departmentName || '').trim().toLowerCase();
      const userComp = (user.company || '').trim().toLowerCase();
      requests = requests.filter((r) => {
        const reqDept = (r.requestingDepartment || r.departmentName || '').trim().toLowerCase();
        const reqComp = (r.company || r.billingCompany || '').trim().toLowerCase();
        const deptMatch = reqDept === userDept;
        const compMatch = !userComp || !reqComp || reqComp === userComp;
        return deptMatch && compMatch;
      });
    }

    // In-memory sort by createdAt descending to avoid composite index requirements
    requests.sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime(),
    );

    return requests;
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) {
      throw new NotFoundException(`Asset Request #${id} not found`);
    }
    return { id: doc.id, ...doc.data() };
  }

  async update(id: string, data: any, user: any) {
    const existing: any = await this.findById(id);

    // If Employee, only allow modifying own drafts or pending requests
    if (
      user.role === Role.EMPLOYEE &&
      existing.requestingPersonId !== user.id &&
      existing.requestingPersonEmail !== user.email
    ) {
      throw new BadRequestException('You do not have permission to edit this asset request');
    }

    // If HOD, strictly enforce that the request belongs to their department!
    if (user.role === Role.HOD) {
      const userDept = (user.departmentName || '').trim().toLowerCase();
      const reqDept = (existing.requestingDepartment || existing.departmentName || '').trim().toLowerCase();
      if (reqDept !== userDept) {
        throw new ForbiddenException(
          'Security Violation: You can only review and recommend asset requests for your own department.',
        );
      }
    }

    const updates: any = {
      updatedAt: new Date().toISOString(),
    };

    if (data.company) {
      updates.company = data.company;
      updates.billingCompany = data.company;
    } else if (data.billingCompany) {
      updates.company = data.billingCompany;
      updates.billingCompany = data.billingCompany;
    }
    if (data.location) updates.location = data.location;
    if (data.requestingPerson) updates.requestingPerson = data.requestingPerson;
    if (data.designation !== undefined) updates.designation = data.designation;
    if (data.departmentName !== undefined) {
      updates.departmentName = data.departmentName;
      updates.requestingDepartment = data.departmentName;
    }
    if (data.requestingDepartment !== undefined) {
      updates.requestingDepartment = data.requestingDepartment;
      updates.departmentName = data.requestingDepartment;
    }
    if (data.departmentHead !== undefined) updates.departmentHead = data.departmentHead;
    if (data.requiredDate !== undefined) updates.requiredDate = data.requiredDate;
    if (data.requirementType !== undefined) updates.requirementType = data.requirementType;
    if (data.assetSpecification !== undefined) updates.assetSpecification = data.assetSpecification;
    if (data.reusableOption !== undefined) updates.reusableOption = data.reusableOption;
    if (data.specialRemarks !== undefined) updates.specialRemarks = data.specialRemarks;
    if (data.dateReceived !== undefined) updates.dateReceived = data.dateReceived;
    if (data.recommendation !== undefined) {
      updates.recommendation = data.recommendation;
      updates.recommendationBy = data.recommendationBy || user.displayName || user.email;
      updates.recommendationDate = data.recommendationDate || new Date().toISOString().split('T')[0];
      if (data.recommendation === 'Approved') {
        updates.status = 'APPROVED';
      } else if (data.recommendation === 'Reject') {
        updates.status = 'REJECTED';
      }
      updates.approvals = {
        ...(existing.approvals || {}),
        headOfDepartment: {
          name: updates.recommendationBy,
          date: updates.recommendationDate,
          signed: true,
          comments: data.recommendationNotes || '',
        },
      };
    }
    if (data.recommendationNotes !== undefined) updates.recommendationNotes = data.recommendationNotes;
    if (data.invoiceNumber !== undefined) updates.invoiceNumber = data.invoiceNumber;
    if (data.vendorDetails !== undefined) updates.vendorDetails = data.vendorDetails;
    if (data.handedOverDate !== undefined) updates.handedOverDate = data.handedOverDate;
    if (data.purpose !== undefined) updates.purpose = data.purpose;
    if (data.status !== undefined) updates.status = data.status;
    if (data.currency !== undefined) updates.currency = data.currency;

    if (Array.isArray(data.items)) {
      let grandTotal = 0;
      let totalQuantity = 0;
      updates.items = data.items.map((it: any, idx: number) => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const unitPrice = Math.max(0, Number(it.price) || 0);
        const rowTotal = qty * unitPrice;
        totalQuantity += qty;
        grandTotal += rowTotal;

        return {
          id: it.id || `item-${idx + 1}`,
          itemNumber: idx + 1,
          item: String(it.item || '').trim(),
          product: String(it.product || '').trim(),
          model: String(it.model || '').trim(),
          serialNumber: String(it.serialNumber || '').trim(),
          quantity: qty,
          price: unitPrice,
          totalPrice: rowTotal,
        };
      });
      updates.totalQuantity = totalQuantity;
      updates.grandTotal = grandTotal;
    }

    if (data.approvals) {
      updates.approvals = {
        ...existing.approvals,
        ...data.approvals,
      };
    }

    await this.firebaseService.doc(this.COLLECTION, id).update(updates);
    const updatedReq: any = await this.findById(id);

    if (data.recommendation !== undefined) {
      const targetUserId = existing.requestingPersonId;
      if (targetUserId) {
        this.notificationsService
          .sendNotification({
            userId: targetUserId,
            title: `Asset Request ${existing.requestNumber}: ${data.recommendation}`,
            message: `${updates.recommendationBy} marked your request as ${data.recommendation}${data.recommendationNotes ? ` — ${data.recommendationNotes}` : ''}.`,
            type: 'ASSET_REQUEST_UPDATED',
            referenceId: id,
            referenceType: 'asset-request',
          })
          .catch(() => {});
      }
      this.notificationsService
        .notifyRoles(
          [Role.SYSTEM_ADMIN, Role.IT_MANAGER],
          {
            title: `HOD ${data.recommendation}: ${existing.requestNumber}`,
            message: `${updates.recommendationBy} marked ${existing.requestingPerson}'s asset request as ${data.recommendation}.`,
            type: 'ASSET_REQUEST_UPDATED',
            referenceId: id,
            referenceType: 'asset-request',
          },
          user?.id || user?.sub,
        )
        .catch(() => {});
    }

    return updatedReq;
  }

  async signApproval(
    id: string,
    stage: 'headOfDepartment' | 'itDepartment' | 'director' | 'requestor',
    body: { name?: string; signed: boolean; comments?: string },
    user: any,
  ) {
    const existing: any = await this.findById(id);
    const now = new Date().toISOString();
    const signerName =
      body.name ||
      user.displayName ||
      `${user.firstName || ''} ${user.lastName || ''}`.trim() ||
      user.email;

    const currentApprovals = existing.approvals || {};
    currentApprovals[stage] = {
      name: signerName,
      date: body.signed ? now.split('T')[0] : null,
      signed: Boolean(body.signed),
      comments: body.comments || '',
    };

    let newStatus = existing.status;
    if (
      currentApprovals.itDepartment?.signed &&
      currentApprovals.director?.signed
    ) {
      newStatus = AssetRequestStatus.APPROVED;
    } else if (body.signed && newStatus === AssetRequestStatus.DRAFT) {
      newStatus = AssetRequestStatus.PENDING_APPROVAL;
    }

    await this.firebaseService.doc(this.COLLECTION, id).update({
      approvals: currentApprovals,
      status: newStatus,
      updatedAt: now,
    });

    return this.findById(id);
  }

  async handOverAndRegisterAssets(id: string, body: { handedOverDate?: string }, user: any) {
    const existing: any = await this.findById(id);
    const now = new Date().toISOString();
    const handedOverDate = body.handedOverDate || now.split('T')[0];

    // Mark request as HANDED_OVER
    await this.firebaseService.doc(this.COLLECTION, id).update({
      handedOverDate,
      status: AssetRequestStatus.HANDED_OVER,
      updatedAt: now,
    });

    // Automatically register items into IT Assets collection if they have serial number or product!
    const createdAssets = [];
    if (Array.isArray(existing.items)) {
      for (const item of existing.items) {
        if (item.item || item.product || item.model) {
          const counterRef = this.firebaseService.doc('counters', 'assets');
          const assetTag = await this.firebaseService.runTransaction(async (transaction) => {
            const counterDoc = await transaction.get(counterRef);
            let count = 1;
            if (counterDoc.exists) {
              count = (counterDoc.data()?.count || 0) + 1;
            }
            transaction.set(counterRef, { count }, { merge: true });
            return `AST-${String(count).padStart(5, '0')}`;
          });

          const assetId = this.firebaseService.generateId('assets');
          const assetRecord = {
            id: assetId,
            assetTag,
            name: `${item.product || ''} ${item.item || ''}`.trim() || 'New Asset',
            type: AssetType.LAPTOP,
            serialNumber: item.serialNumber || 'TBD',
            manufacturer: item.product || existing.billingCompany,
            model: item.model || '',
            purchaseDate: handedOverDate,
            purchaseCost: item.price || 0,
            invoiceNumber: existing.invoiceNumber || '',
            billingCompany: existing.billingCompany || 'Steradian Capital',
            vendorDetails: existing.vendorDetails || '',
            status: AssetStatus.IN_USE,
            assignedToId: existing.requestingPersonId || null,
            assignedToName: existing.requestingPerson,
            departmentName: existing.departmentName || null,
            location: existing.location,
            relatedAssetRequestId: existing.id,
            relatedRequestNumber: existing.requestNumber,
            qrCode: `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${assetTag}`,
            createdAt: now,
            updatedAt: now,
          };

          await this.firebaseService.doc('assets', assetId).set(assetRecord);
          createdAssets.push(assetRecord);
        }
      }
    }

    const updated = await this.findById(id);

    if (existing.requestingPersonId) {
      this.notificationsService
        .sendNotification({
          userId: existing.requestingPersonId,
          title: `Assets Handed Over: ${existing.requestNumber}`,
          message: `Your requested IT equipment (${createdAssets.length} item(s)) has been handed over and registered to your profile.`,
          type: 'ASSET_HANDED_OVER',
          referenceId: id,
          referenceType: 'asset-request',
        })
        .catch(() => {});
    }

    return {
      request: updated,
      registeredAssets: createdAssets,
    };
  }

  async delete(id: string) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).delete();
    return { success: true, message: `Asset Request #${id} deleted` };
  }
}

