import React, { useEffect, useState } from 'react';
import {
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  Eye,
  Check,
  X,
  AlertCircle,
  Building2,
  User,
  ShieldCheck,
  RefreshCw,
  Printer,
  ChevronRight,
  MessageSquare,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { Button } from '../../components/ui/button';
import { AssetRequest } from '../../types';
import { EmployeeAssetRequestForm } from '../../components/assets/employee-asset-request-form';

export function HodAssetRequestsPage() {
  const { user } = useAuthStore();
  const { openTab } = useWorkspaceStore();
  const [requests, setRequests] = useState<AssetRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRequestForReview, setSelectedRequestForReview] = useState<AssetRequest | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'Approved' | 'Reject'>('Approved');
  const [reviewNotes, setReviewNotes] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [viewingFormRequest, setViewingFormRequest] = useState<AssetRequest | null>(null);

  const userDept = user?.departmentName || 'Department';
  const userCompany = user?.company || 'Company';

  const fetchRequests = async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/asset-requests');
      if (Array.isArray(res.data)) {
        setRequests(res.data);
      }
    } catch (err) {
      console.error('Failed to load department asset requests', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const handleOpenReviewModal = (req: AssetRequest, defaultDecision: 'Approved' | 'Reject' = 'Approved') => {
    setSelectedRequestForReview(req);
    setReviewDecision(defaultDecision);
    setReviewNotes(req.recommendationNotes || '');
    setActionFeedback(null);
  };

  const handleSubmitReview = async () => {
    if (!selectedRequestForReview) return;
    try {
      setIsSubmittingReview(true);
      const approverName = user?.displayName || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email;
      const today = new Date().toISOString().split('T')[0];

      await api.patch(`/asset-requests/${selectedRequestForReview.id}`, {
        recommendation: reviewDecision,
        recommendationNotes: reviewNotes.trim(),
        recommendationBy: approverName,
        recommendationDate: today,
        status: reviewDecision === 'Approved' ? 'APPROVED' : 'REJECTED',
      });

      setActionFeedback({
        type: 'success',
        message: `Asset request #${selectedRequestForReview.requestNumber} has been ${reviewDecision.toUpperCase()} by HOD!`,
      });

      setSelectedRequestForReview(null);
      fetchRequests();
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message: err?.response?.data?.message || err?.message || 'Failed to submit recommendation.',
      });
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const filteredRequests = requests.filter((r) => {
    // Status filter
    if (filterStatus === 'PENDING') {
      if (r.recommendation) return false;
    } else if (filterStatus === 'APPROVED') {
      if (r.recommendation !== 'Approved' && r.status !== 'APPROVED') return false;
    } else if (filterStatus === 'REJECTED') {
      if (r.recommendation !== 'Reject' && r.status !== 'REJECTED') return false;
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchNumber = r.requestNumber?.toLowerCase().includes(q);
      const matchPerson = r.requestingPerson?.toLowerCase().includes(q);
      const matchSpec = r.assetSpecification?.toLowerCase().includes(q);
      const matchPurpose = r.purpose?.toLowerCase().includes(q);
      return matchNumber || matchPerson || matchSpec || matchPurpose;
    }

    return true;
  });

  const pendingCount = requests.filter((r) => !r.recommendation).length;
  const approvedCount = requests.filter((r) => r.recommendation === 'Approved' || r.status === 'APPROVED').length;
  const rejectedCount = requests.filter((r) => r.recommendation === 'Reject' || r.status === 'REJECTED').length;

  if (viewingFormRequest) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between bg-slate-900 border border-slate-800 p-3 rounded-xl text-white">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Department Asset Requests</span>
            <span className="text-slate-600">/</span>
            <span className="font-semibold text-white">Official Request Form: {viewingFormRequest.requestNumber}</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setViewingFormRequest(null)}
            className="text-xs bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
          >
            ← Back to Requests List
          </Button>
        </div>
        <EmployeeAssetRequestForm
          initialRequest={viewingFormRequest}
          onClose={() => setViewingFormRequest(null)}
          onSuccess={() => {
            fetchRequests();
            setViewingFormRequest(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 font-['Inter',sans-serif]">
      {/* Header Banner with Privacy Guarantee */}
      <div className="bg-gradient-to-r from-amber-950/80 via-slate-900 to-slate-950 border border-amber-800/50 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-950/90 text-amber-300 text-xs font-semibold mb-2 border border-amber-700/60">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              <span>HOD Department Governance • {userDept} ({userCompany})</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>Department Asset Requests &amp; Recommendations</span>
            </h1>
            <p className="text-xs text-amber-200/80 max-w-2xl mt-1 leading-relaxed">
              Review, recommend, and govern IT asset requests submitted exclusively by employees within your department.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={fetchRequests}
              isLoading={isLoading}
              className="text-xs bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                openTab({
                  id: 'asset-request',
                  type: 'asset-request',
                  label: 'Request IT Asset',
                })
              }
              className="text-xs bg-amber-600 hover:bg-amber-500 text-white font-semibold shadow-md shadow-amber-600/30"
            >
              + Submit Executive Request
            </Button>
          </div>
        </div>

        {/* Privacy Note */}
        <div className="mt-4 pt-3 border-t border-amber-800/30 flex items-center gap-2 text-[11px] text-amber-300/80">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>
            <strong>Department Isolation Active:</strong> By privacy and security policy, only asset requests belonging to the <strong>{userDept}</strong> department in <strong>{userCompany}</strong> are displayed.
          </span>
        </div>
      </div>

      {/* Action Feedback Alerts */}
      {actionFeedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-950/80 border border-emerald-700 text-emerald-300'
              : 'bg-rose-950/80 border border-rose-700 text-rose-300'
          }`}
        >
          {actionFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          )}
          <span>{actionFeedback.message}</span>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div
          onClick={() => setFilterStatus('ALL')}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            filterStatus === 'ALL'
              ? 'bg-slate-900 border-blue-500 shadow-md ring-1 ring-blue-500/50'
              : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Total Department Requests
          </div>
          <div className="text-2xl font-bold text-white mt-1">{requests.length}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">All lifetime submissions</div>
        </div>

        <div
          onClick={() => setFilterStatus('PENDING')}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            filterStatus === 'PENDING'
              ? 'bg-amber-950/60 border-amber-500 shadow-md ring-1 ring-amber-500/50'
              : 'bg-slate-900/60 border-slate-800 hover:border-amber-700/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Pending My Recommendation</span>
            </div>
            {pendingCount > 0 && (
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
            )}
          </div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{pendingCount}</div>
          <div className="text-[10px] text-amber-400/70 mt-0.5">Awaiting HOD action</div>
        </div>

        <div
          onClick={() => setFilterStatus('APPROVED')}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            filterStatus === 'APPROVED'
              ? 'bg-emerald-950/60 border-emerald-500 shadow-md ring-1 ring-emerald-500/50'
              : 'bg-slate-900/60 border-slate-800 hover:border-emerald-700/50'
          }`}
        >
          <div className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Approved by HOD</span>
          </div>
          <div className="text-2xl font-bold text-emerald-300 mt-1">{approvedCount}</div>
          <div className="text-[10px] text-emerald-400/70 mt-0.5">Recommended for IT provisioning</div>
        </div>

        <div
          onClick={() => setFilterStatus('REJECTED')}
          className={`p-4 rounded-xl border transition-all cursor-pointer ${
            filterStatus === 'REJECTED'
              ? 'bg-rose-950/60 border-rose-500 shadow-md ring-1 ring-rose-500/50'
              : 'bg-slate-900/60 border-slate-800 hover:border-rose-700/50'
          }`}
        >
          <div className="text-[11px] font-semibold text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-rose-400" />
            <span>Rejected by HOD</span>
          </div>
          <div className="text-2xl font-bold text-rose-300 mt-1">{rejectedCount}</div>
          <div className="text-[10px] text-rose-400/70 mt-0.5">Declined requests</div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Ref #, employee name, or asset spec..."
            className="w-full bg-slate-950 border border-slate-700/80 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <span className="text-[11px] text-slate-400 font-medium mr-1">Filter:</span>
          {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                filterStatus === st
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {st === 'ALL'
                ? 'All'
                : st === 'PENDING'
                ? `Pending (${pendingCount})`
                : st === 'APPROVED'
                ? 'Approved'
                : 'Rejected'}
            </button>
          ))}
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        {isLoading ? (
          <div className="p-12 text-center text-slate-400 text-xs">Loading department requests...</div>
        ) : filteredRequests.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-10 h-10 text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-300">No Asset Requests Found</p>
            <p className="text-xs text-slate-500 mt-1">
              {filterStatus !== 'ALL'
                ? `No requests matching status filter "${filterStatus}".`
                : `No employee asset requests have been submitted yet for ${userDept}.`}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">Ref #</th>
                  <th className="py-3 px-4">Request Date</th>
                  <th className="py-3 px-4">Requested By</th>
                  <th className="py-3 px-4">Asset Specification</th>
                  <th className="py-3 px-4">Requirement Type</th>
                  <th className="py-3 px-4">HOD Recommendation</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredRequests.map((req) => {
                  const isApproved = req.recommendation === 'Approved' || req.status === 'APPROVED';
                  const isRejected = req.recommendation === 'Reject' || req.status === 'REJECTED';
                  const isPending = !req.recommendation;

                  return (
                    <tr key={req.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-amber-400 whitespace-nowrap">
                        {req.requestNumber || 'AR-PENDING'}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {req.requestDate || req.createdAt?.split('T')[0] || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{req.requestingPerson || 'Employee'}</div>
                        <div className="text-[10px] text-slate-400">{req.designation || userDept}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-200 max-w-[260px] truncate">
                        {req.assetSpecification || req.purpose || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                          {req.requirementType || 'New requirement'}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-950/90 text-emerald-300 border border-emerald-600 shadow-sm">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            Approved by HOD
                          </span>
                        ) : isRejected ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-950/90 text-rose-300 border border-rose-600 shadow-sm">
                            <XCircle className="w-3.5 h-3.5 text-rose-400" />
                            Rejected by HOD
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-950/80 text-amber-300 border border-amber-600/80 animate-pulse">
                            <Clock className="w-3.5 h-3.5 text-amber-400" />
                            Pending HOD Review
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isPending ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenReviewModal(req, 'Approved')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600 hover:text-white border border-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                              >
                                <Check className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenReviewModal(req, 'Reject')}
                                className="px-2.5 py-1 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600 hover:text-white border border-rose-500/30 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                              >
                                <X className="w-3 h-3" /> Reject
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenReviewModal(req, req.recommendation || 'Approved')}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                            >
                              Update Status
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setViewingFormRequest(req)}
                            className="px-2.5 py-1 rounded-lg bg-blue-600/20 text-blue-300 hover:bg-blue-600 hover:text-white border border-blue-500/30 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                            title="View official document form"
                          >
                            <Eye className="w-3 h-3" /> View Form
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review & Recommendation Modal */}
      {selectedRequestForReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl text-white space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-600/20 text-amber-400 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    HOD Recommendation Review
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Ref: {selectedRequestForReview.requestNumber} • {selectedRequestForReview.requestingPerson}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRequestForReview(null)}
                className="text-slate-400 hover:text-white text-xs p-1"
              >
                ✕
              </button>
            </div>

            {/* Request Details Preview */}
            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 space-y-2 text-xs">
              <div>
                <span className="text-slate-400 font-medium">Employee: </span>
                <strong className="text-white">{selectedRequestForReview.requestingPerson}</strong> ({selectedRequestForReview.designation || 'Staff'})
              </div>
              <div>
                <span className="text-slate-400 font-medium">Department: </span>
                <span className="text-slate-200">{selectedRequestForReview.requestingDepartment}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium">Asset Specification: </span>
                <p className="text-amber-200 font-semibold mt-0.5 whitespace-pre-wrap">
                  {selectedRequestForReview.assetSpecification || '—'}
                </p>
              </div>
              {selectedRequestForReview.purpose && (
                <div>
                  <span className="text-slate-400 font-medium">Business Justification: </span>
                  <p className="text-slate-300 mt-0.5">{selectedRequestForReview.purpose}</p>
                </div>
              )}
            </div>

            {/* Recommendation Decision Toggle */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Department Head Recommendation Decision
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setReviewDecision('Approved')}
                  className={`p-3 rounded-xl border font-semibold text-xs flex items-center justify-center gap-2 transition-all ${
                    reviewDecision === 'Approved'
                      ? 'bg-emerald-950 border-emerald-500 text-emerald-300 shadow-md ring-1 ring-emerald-500/50'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>RECOMMEND APPROVAL</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewDecision('Reject')}
                  className={`p-3 rounded-xl border font-semibold text-xs flex items-center justify-center gap-2 transition-all ${
                    reviewDecision === 'Reject'
                      ? 'bg-rose-950 border-rose-500 text-rose-300 shadow-md ring-1 ring-rose-500/50'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <XCircle className="w-4 h-4 text-rose-400" />
                  <span>REJECT REQUEST</span>
                </button>
              </div>
            </div>

            {/* Notes / Remarks */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                HOD Remarks / Approval Comments (Optional)
              </label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder={
                  reviewDecision === 'Approved'
                    ? 'Enter approval notes or specific fulfillment guidance for IT...'
                    : 'Provide justification for declining this asset request...'
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Digital Stamp Notice */}
            <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-[11px] text-slate-400">
              <span className="font-semibold text-amber-300">Digital Confirmation: </span>
              Submitting will digitally sign Section C with your name (<strong>{user?.displayName}</strong>) and record today's date.
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedRequestForReview(null)}
                className="text-xs bg-slate-800 border-slate-700 text-slate-300"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSubmitReview}
                isLoading={isSubmittingReview}
                className={`text-xs font-semibold text-white px-5 ${
                  reviewDecision === 'Approved'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                Confirm {reviewDecision.toUpperCase()}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}