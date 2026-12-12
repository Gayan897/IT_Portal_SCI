export type Role =
  | 'SYSTEM_ADMIN'
  | 'IT_MANAGER'
  | 'IT_ASSISTANT'
  | 'HOD'
  | 'EMPLOYEE';

export type TicketStatus =
  | 'NEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REOPENED'
  | 'ESCALATED'
  | 'CANCELLED';

export type TicketPriority = 'P1' | 'P2' | 'P3' | 'P4';
export type Impact = 'HIGH' | 'MEDIUM' | 'LOW';
export type Urgency = 'HIGH' | 'MEDIUM' | 'LOW';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  role: Role;
  company?: string;
  departmentName?: string;
  departmentId?: string;
  hodName?: string;
  avatar?: string;
}

export interface TicketComment {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  isInternal: boolean;
  createdAt: string;
}

export interface TicketActivity {
  id: string;
  action: string;
  field: string;
  oldValue: string;
  newValue: string;
  performedById: string;
  performedByName: string;
  createdAt: string;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  requesterId: string;
  requesterName: string;
  requesterEmail?: string;
  company?: string;
  departmentId?: string;
  departmentName?: string;
  categoryId: string;
  categoryName?: string;
  subcategory?: string;
  priority: TicketPriority;
  impact: Impact;
  urgency: Urgency;
  status: TicketStatus;
  assignedToId?: string;
  assignedToName?: string;
  dueDate?: string | null;
  timeSpentMinutes?: number;
  ccEmails?: string[];
  channel?: string;
  tags?: string[];
  assetIds?: string[];
  firstResponseAt?: string;
  slaResponseDeadline?: string;
  slaResolutionDeadline?: string;
  slaResponseMet?: boolean;
  slaResolutionMet?: boolean;
  slaPaused: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  closedAt?: string;
  comments?: TicketComment[];
  activities?: TicketActivity[];
  attachments?: Array<{
    id?: string;
    fileName?: string;
    fileUrl?: string;
    fileSize?: number;
    mimeType?: string;
    uploadedById?: string;
    uploadedByName?: string;
    createdAt?: string;
  }>;
}

export interface ITAsset {
  id: string;
  assetTag: string;
  name: string;
  type: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  status: string;
  assignedToId?: string;
  assignedToName?: string;
  departmentName?: string;
  location?: string;
  billingCompany?: string;
  invoiceNumber?: string;
  purchaseCost?: number;
  vendorDetails?: string;
  purchaseDate?: string;
  warrantyExpiry?: string;
  qrCode?: string;
  createdAt: string;
}

export interface KbArticle {
  id: string;
  articleNumber: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  viewCount: number;
  helpfulCount: number;
  notHelpfulCount: number;
  authorName: string;
  createdAt: string;
}

export interface Incident {
  id: string;
  incidentNumber: string;
  title: string;
  description: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'OPEN' | 'INVESTIGATING' | 'IDENTIFIED' | 'MONITORING' | 'RESOLVED' | 'CLOSED';
  isMajor: boolean;
  commanderName?: string;
  affectedServices: string[];
  relatedTicketIds: string[];
  createdAt: string;
}

export interface Problem {
  id: string;
  problemNumber: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  rootCause?: string;
  workaround?: string;
  permanentFix?: string;
  createdAt: string;
}

export interface ChangeRequest {
  id: string;
  changeNumber: string;
  title: string;
  description: string;
  type: 'STANDARD' | 'NORMAL' | 'EMERGENCY';
  status: string;
  risk: string;
  businessJustification?: string;
  implementationPlan?: string;
  rollbackPlan?: string;
  scheduledStartDate?: string;
  scheduledEndDate?: string;
  requestedByName: string;
  createdAt: string;
}

export interface ServiceCatalogItem {
  id: string;
  name: string;
  description: string;
  category: string;
  approvalRequired: boolean;
  estimatedDays: number;
}

export interface AssetRequestItem {
  id?: string;
  itemNumber?: number;
  item: string;
  product?: string;
  model?: string;
  serialNumber?: string;
  quantity: number;
  price?: number;
  totalPrice?: number;
}

export type AssetRequestStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'ORDERED'
  | 'HANDED_OVER';

export interface AssetRequestApprovals {
  requestor: { name: string; date?: string | null; signed: boolean; comments?: string };
  headOfDepartment: { name: string; date?: string | null; signed: boolean; comments?: string };
  itDepartment: { name: string; date?: string | null; signed: boolean; comments?: string };
  director: { name: string; date?: string | null; signed: boolean; comments?: string };
}

export interface AssetRequest {
  id: string;
  requestNumber: string;
  company?: string;
  billingCompany: string;
  formType?: 'EMPLOYEE_ASSET_REQUEST' | 'PURCHASE_RECORD';
  location: string;
  requestingPerson: string;
  requestingPersonId?: string;
  requestingPersonEmail?: string;
  departmentId?: string;
  departmentName?: string;
  requestingDepartment?: string;
  departmentHead?: string;
  designation?: string;
  requestDate: string;
  requiredDate?: string;
  purpose?: string;
  requirementType?: 'New requirement' | 'Replacement' | 'Additional quantity' | string;
  assetSpecification?: string;
  reusableOption?: 'Yes' | 'No' | 'To be assessed' | string;
  specialRemarks?: string;
  dateReceived?: string;
  recommendation?: 'Approved' | 'Reject' | null;
  recommendationNotes?: string;
  recommendationBy?: string;
  recommendationDate?: string | null;
  invoiceNumber?: string;
  items: AssetRequestItem[];
  totalQuantity: number;
  grandTotal: number;
  currency: string;
  vendorDetails?: string;
  handedOverDate?: string | null;
  status: AssetRequestStatus;
  approvals: AssetRequestApprovals;
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
export type TaskPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface DailyTask {
  id: string;
  taskNumber: string;
  title: string;
  description?: string;
  category: string;
  company?: string;
  department?: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignedToId: string;
  assignedToName: string;
  assignedToEmail?: string;
  assignedToRole?: string;
  createdById: string;
  createdByName: string;
  createdByEmail?: string;
  startDate?: string;
  endDate?: string;
  dueDate: string;
  checklist?: ChecklistItem[];
  completionNotes?: string | null;
  blockReason?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

