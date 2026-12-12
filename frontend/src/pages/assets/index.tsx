import React, { useEffect, useState } from 'react';
import {
  Plus,
  Printer,
  Download,
  FileText,
  Building,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  Filter,
  Check,
  ShieldCheck,
  Truck,
  Edit,
  Trash2,
  Eye,
  PackageCheck,
  FileSpreadsheet,
  Boxes,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { AssetRequest, Role } from '../../types';
import { useAuthStore } from '../../stores/auth.store';
import {
  AssetRequestPrintableForm,
  COMPANY_PROFILES,
} from '../../components/assets/asset-request-printable-form';
import { AssetRequestEditorModal } from '../../components/assets/asset-request-editor-modal';
import { AdminAssetsInventoryPage } from '../admin/admin-assets-inventory-page';
import { MyAssetsPage } from '../employee/my-assets-page';

interface AssetsPageProps {
  initialTab?: 'requests' | 'inventory';
}

export function AssetsPage({ initialTab }: AssetsPageProps = {}) {
  const { user } = useAuthStore();
  const isEmployee = user?.role === 'EMPLOYEE';
  const isManagerOrAdmin = user?.role === 'IT_MANAGER' || user?.role === 'SYSTEM_ADMIN';
  const [mainTab, setMainTab] = useState<'inventory' | 'requests'>(initialTab || 'inventory');

  useEffect(() => {
    if (initialTab) {
      setMainTab(initialTab);
    }
  }, [initialTab]);

  // Asset Requests States (IT Staff & Admin only)
  const [requests, setRequests] = useState<AssetRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(!isEmployee);
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals
  const [previewRequest, setPreviewRequest] = useState<AssetRequest | null>(null);
  const [editingRequest, setEditingRequest] = useState<AssetRequest | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  // Approval Modal
  const [approvalModalData, setApprovalModalData] = useState<{
    request: AssetRequest;
    stage: 'headOfDepartment' | 'itDepartment' | 'director' | 'requestor';
  } | null>(null);
  const [signerName, setSignerName] = useState('');
  const [signerComments, setSignerComments] = useState('');
  const [isSigning, setIsSigning] = useState(false);

  // Handover Modal
  const [handoverRequest, setHandoverRequest] = useState<AssetRequest | null>(null);
  const [handoverDate, setHandoverDate] = useState(new Date().toISOString().split('T')[0]);
  const [isHandingOver, setIsHandingOver] = useState(false);

  const fetchRequests = async () => {
    if (isEmployee) return; // Do not fetch asset requests for employees
    try {
      setLoadingRequests(true);
      const res = await api.get('/asset-requests');
      if (res.data) setRequests(res.data);
    } catch (e) {
      console.error('Failed to load asset requests', e);
    } finally {
      setLoadingRequests(false);
    }
  };

  useEffect(() => {
    if (!isEmployee) {
      fetchRequests();
    }
  }, [isEmployee]);

  const handleSavedRequest = (saved: AssetRequest) => {
    setIsEditorOpen(false);
    setEditingRequest(null);
    fetchRequests();
    // Open preview of the official form immediately so user can print / download PDF!
    setPreviewRequest(saved);
  };

  const handleDeleteRequest = async (id: string, reqNum: string) => {
    if (!window.confirm(`Are you sure you want to delete Asset Request ${reqNum}?`)) return;
    try {
      await api.delete(`/asset-requests/${id}`);
      setRequests((prev) => prev.filter((r) => r.id !== id));
      if (previewRequest?.id === id) setPreviewRequest(null);
    } catch (err) {
      console.error('Failed to delete asset request', err);
      alert('Could not delete asset request');
    }
  };

  const handleOpenSignModal = (
    request: AssetRequest,
    stage: 'headOfDepartment' | 'itDepartment' | 'director' | 'requestor',
  ) => {
    const defaultName =
      user?.displayName ||
      `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
      user?.email ||
      '';
    setSignerName(defaultName);
    setSignerComments('');
    setApprovalModalData({ request, stage });
  };

  const handleConfirmSign = async () => {
    if (!approvalModalData) return;
    try {
      setIsSigning(true);
      const { request, stage } = approvalModalData;
      const res = await api.post(`/asset-requests/${request.id}/sign/${stage}`, {
        name: signerName.trim(),
        signed: true,
        comments: signerComments.trim(),
      });
      const updated = res.data;
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (previewRequest?.id === updated.id) setPreviewRequest(updated);
      setApprovalModalData(null);
    } catch (err) {
      console.error('Failed to sign approval', err);
      alert('Approval submission failed');
    } finally {
      setIsSigning(false);
    }
  };

  const handleConfirmHandover = async () => {
    if (!handoverRequest) return;
    try {
      setIsHandingOver(true);
      const res = await api.post(`/asset-requests/${handoverRequest.id}/hand-over`, {
        handedOverDate: handoverDate,
      });
      const updated = res.data?.request || res.data;
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (previewRequest?.id === updated.id) setPreviewRequest(updated);
      setHandoverRequest(null);
    } catch (err) {
      console.error('Failed to fulfill asset handover', err);
      alert('Handover registration failed');
    } finally {
      setIsHandingOver(false);
    }
  };

  // Filtered requests
  const filteredRequests = requests.filter((r) => {
    if (companyFilter !== 'ALL' && r.billingCompany !== companyFilter) return false;
    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchNum = r.requestNumber?.toLowerCase().includes(q);
      const matchPerson = r.requestingPerson?.toLowerCase().includes(q);
      const matchDept = r.departmentName?.toLowerCase().includes(q);
      const matchItems = r.items?.some(
        (it) =>
          it.item?.toLowerCase().includes(q) ||
          it.product?.toLowerCase().includes(q) ||
          it.model?.toLowerCase().includes(q),
      );
      if (!matchNum && !matchPerson && !matchDept && !matchItems) return false;
    }
    return true;
  });

  if (isEmployee) {
    return <MyAssetsPage />;
  }

  return (
    <div className="space-y-6 font-['Inter',sans-serif]">
      {/* Top Level Nav Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setMainTab('inventory')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
            mainTab === 'inventory'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Boxes className="w-4 h-4 text-blue-400" />
          <span>IT Assets &amp; Hardware Inventory</span>
        </button>

        <button
          onClick={() => setMainTab('requests')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
            mainTab === 'requests'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Asset Purchase Records &amp; Invoices</span>
        </button>
      </div>

      {mainTab === 'inventory' ? (
        <AdminAssetsInventoryPage />
      ) : (
        <>
          {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800">
              ASSET PURCHASE RECORDS
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs font-semibold text-slate-600">
              Steradian Capital • W15 • Lanka Reality Development
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Asset Purchase Records
          </h1>
          <p className="text-xs text-slate-500">
            Official multi-company asset purchase records with invoice tracking, live PDF export, and approval workflows.
          </p>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            onClick={() => {
              setEditingRequest(null);
              setIsEditorOpen(true);
            }}
            className="bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow-md shadow-blue-500/20"
          >
            <Plus className="w-4 h-4 mr-1.5" /> New Purchase Record
          </Button>
        </div>
      </div>

      {/* ASSET PURCHASE RECORDS LIST */}
      <div className="space-y-4">
        {/* Filters Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
          {/* Company Selector Chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 uppercase mr-1">Company:</span>
              <button
                onClick={() => setCompanyFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                  companyFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                All Companies
              </button>

              {Object.keys(COMPANY_PROFILES).map((compKey) => {
                const comp = COMPANY_PROFILES[compKey];
                const isSelected = companyFilter === compKey;
                return (
                  <button
                    key={compKey}
                    onClick={() => setCompanyFilter(compKey)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-blue-50 text-blue-800 border-blue-500 ring-1 ring-blue-500 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <img src={comp.logo} alt={comp.name} className="h-3.5 max-w-[40px] object-contain" />
                    <span>{comp.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Status & Search */}
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 text-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="HANDED_OVER">Handed Over</option>
                <option value="DRAFT">Draft</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search form, person, item..."
                  className="bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 w-48 sm:w-56"
                />
              </div>
            </div>
          </div>

          {/* Asset Requests Table */}
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Request #</th>
                    <th className="py-3 px-4">Billing Company</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Requesting Person</th>
                    <th className="py-3 px-4">Items Summary</th>
                    <th className="py-3 px-4 text-right">Total Price</th>
                    <th className="py-3 px-4 text-center">Approvals</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRequests ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        Loading asset request forms...
                      </td>
                    </tr>
                  ) : filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center">
                        <div className="flex flex-col items-center justify-center">
                          <FileText className="w-10 h-10 text-slate-300 mb-2" />
                          <p className="font-semibold text-slate-700">No Asset Requests Found</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Click "Prepare Asset Request Form" above to generate a requisition form for Steradian Capital, W15, or Lanka Reality Development.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((req) => {
                      const comp = COMPANY_PROFILES[req.billingCompany] || COMPANY_PROFILES['Steradian Capital'];
                      const approvals = req.approvals || ({} as any);

                      return (
                        <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                          {/* Request # */}
                          <td className="py-3.5 px-4 font-mono font-bold text-blue-600 whitespace-nowrap">
                            {req.requestNumber}
                          </td>

                          {/* Company */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-5 flex items-center justify-center bg-white rounded border border-slate-200 p-0.5 flex-shrink-0">
                                <img src={comp.logo} alt={comp.name} className="max-h-full max-w-full object-contain" />
                              </div>
                              <span className="font-semibold text-slate-900 whitespace-nowrap">
                                {req.billingCompany}
                              </span>
                            </div>
                          </td>

                          {/* Location */}
                          <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                            {req.location}
                          </td>

                          {/* Requesting Person */}
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-slate-800">{req.requestingPerson}</p>
                            <p className="text-[10px] text-slate-400 font-medium">
                              {req.designation ? `${req.designation} • ` : ''}
                              {req.departmentName || 'General'}
                            </p>
                          </td>

                          {/* Items Summary */}
                          <td className="py-3.5 px-4 max-w-xs">
                            <div className="space-y-0.5">
                              {req.items?.slice(0, 2).map((it, idx) => (
                                <p key={idx} className="text-slate-700 truncate">
                                  <span className="font-semibold text-slate-900">{it.quantity}x</span> {it.product} {it.item} ({it.model || 'Standard'})
                                </p>
                              ))}
                              {req.items && req.items.length > 2 && (
                                <p className="text-[10px] text-blue-600 font-semibold">
                                  +{req.items.length - 2} more item(s)
                                </p>
                              )}
                            </div>
                          </td>

                          {/* Total Price */}
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            {req.currency} {Number(req.grandTotal || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>

                          {/* Approvals Matrix */}
                          <td className="py-3.5 px-4 text-center">
                            <div className="inline-flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200" title="Requestor • HOD • IT • Director">
                              {/* Requestor */}
                              <span
                                title={`Requestor: ${approvals.requestor?.signed ? 'Signed' : 'Pending'}`}
                                className={`w-2.5 h-2.5 rounded-full ${approvals.requestor?.signed ? 'bg-emerald-500' : 'bg-slate-300'}`}
                              />
                              {/* HOD */}
                              <span
                                title={`Head of Dept: ${approvals.headOfDepartment?.signed ? 'Signed' : 'Pending'}`}
                                className={`w-2.5 h-2.5 rounded-full ${approvals.headOfDepartment?.signed ? 'bg-emerald-500' : 'bg-amber-400'}`}
                              />
                              {/* IT */}
                              <span
                                title={`IT Dept: ${approvals.itDepartment?.signed ? 'Signed' : 'Pending'}`}
                                className={`w-2.5 h-2.5 rounded-full ${approvals.itDepartment?.signed ? 'bg-emerald-500' : 'bg-amber-400'}`}
                              />
                              {/* Director */}
                              <span
                                title={`Director: ${approvals.director?.signed ? 'Signed' : 'Pending'}`}
                                className={`w-2.5 h-2.5 rounded-full ${approvals.director?.signed ? 'bg-emerald-500' : 'bg-amber-400'}`}
                              />
                            </div>
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Badge
                              variant={
                                req.status === 'HANDED_OVER'
                                  ? 'success'
                                  : req.status === 'APPROVED'
                                  ? 'info'
                                  : req.status === 'PENDING_APPROVAL'
                                  ? 'warning'
                                  : 'default'
                              }
                            >
                              {req.status === 'HANDED_OVER' ? 'Handed Over' : req.status.replace('_', ' ')}
                            </Badge>
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* View / Print Official PDF */}
                              <button
                                onClick={() => setPreviewRequest(req)}
                                className="px-2.5 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold border border-blue-200 flex items-center gap-1 transition-all"
                                title="Open Official Form (PDF & Print)"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>PDF / Print</span>
                              </button>

                              {/* Sign / Approve Button */}
                              {isManagerOrAdmin && req.status !== 'HANDED_OVER' && (
                                <button
                                  onClick={() => handleOpenSignModal(req, !approvals.itDepartment?.signed ? 'itDepartment' : 'director')}
                                  className="p-1.5 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-all"
                                  title="Sign / Approve Requisition"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Mark Handed Over */}
                              {isManagerOrAdmin && req.status !== 'HANDED_OVER' && (
                                <button
                                  onClick={() => {
                                    setHandoverRequest(req);
                                    setHandoverDate(new Date().toISOString().split('T')[0]);
                                  }}
                                  className="p-1.5 rounded bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 transition-all"
                                  title="Mark Handed Over & Auto-register in ITAM"
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Edit */}
                              <button
                                onClick={() => {
                                  setEditingRequest(req);
                                  setIsEditorOpen(true);
                                }}
                                className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 transition-colors"
                                title="Edit Form"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>

                              {/* Delete */}
                              {isManagerOrAdmin && (
                                <button
                                  onClick={() => handleDeleteRequest(req.id, req.requestNumber)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                                  title="Delete Request"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>

        {/* MODALS 1 - 3: ASSET PURCHASE RECORD WORKFLOWS */}
        {/* MODAL 1: OFFICIAL PRINTABLE A4 FORM WITH PDF DOWNLOAD */}
        {previewRequest && (
            <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
              <div className="bg-slate-900 rounded-2xl w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[96vh]">
                <div className="p-4 overflow-y-auto flex-1">
                  <AssetRequestPrintableForm
                    request={previewRequest}
                    onClose={() => setPreviewRequest(null)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* MODAL 2: ASSET REQUEST FORM PREPARATION & EDITOR */}
          {isEditorOpen && (
            <AssetRequestEditorModal
              initialRequest={editingRequest}
              onClose={() => {
                setIsEditorOpen(false);
                setEditingRequest(null);
              }}
              onSaved={handleSavedRequest}
            />
          )}

          {/* MODAL 3: SIGN / APPROVAL MODAL */}
          {approvalModalData && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-xs space-y-4">
                <div className="flex items-center gap-2 text-emerald-700">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Sign &amp; Approve Asset Request
                  </h3>
                </div>

                <p className="text-slate-500">
                  You are signing as{' '}
                  <strong className="text-slate-800 uppercase">
                    {approvalModalData.stage.replace(/([A-Z])/g, ' $1')}
                  </strong>{' '}
                  for Request <strong className="text-blue-600 font-mono">{approvalModalData.request.requestNumber}</strong> ({approvalModalData.request.billingCompany}).
                </p>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Signer Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Approval Remarks / Comments (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={signerComments}
                    onChange={(e) => setSignerComments(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="e.g. Budget approved under Q4 IT equipment allocation"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                  <Button variant="outline" size="sm" onClick={() => setApprovalModalData(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleConfirmSign}
                    isLoading={isSigning}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Sign &amp; Approve
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* MODAL 4: HANDOVER & AUTO-REGISTER MODAL */}
          {handoverRequest && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-xs space-y-4">
                <div className="flex items-center gap-2 text-blue-700">
                  <PackageCheck className="w-5 h-5 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Confirm Handover &amp; ITAM Registration
                  </h3>
                </div>

                <p className="text-slate-500">
                  Confirm that the requested assets have been physically/digitally handed over to{' '}
                  <strong className="text-slate-800">{handoverRequest.requestingPerson}</strong>.
                </p>

                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-1 text-[11px] text-blue-800">
                  <p className="font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                    Automatic Inventory Registration
                  </p>
                  <p>
                    The {handoverRequest.items?.length || 0} item(s) will be automatically assigned official asset tags (<span className="font-mono font-bold">AST-XXXXX</span>) and registered into the company asset database.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Handed Over Date
                  </label>
                  <input
                    type="date"
                    required
                    value={handoverDate}
                    onChange={(e) => setHandoverDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                  <Button variant="outline" size="sm" onClick={() => setHandoverRequest(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleConfirmHandover}
                    isLoading={isHandingOver}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                  >
                    Confirm Handover
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
export default AssetsPage;
