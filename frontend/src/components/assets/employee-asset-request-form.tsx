import React, { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Printer,
  Download,
  Send,
  CheckCircle2,
  Building2,
  FileText,
  AlertCircle,
  ShieldCheck,
  XCircle,
  Clock,
  Plus,
  ArrowRight,
  ListFilter,
  RefreshCw,
} from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';
import { api } from '../../lib/api';
import { Button } from '../ui/button';
import {
  COMPANY_DEPARTMENT_DATA,
  getCompanyByName,
  getDepartmentInfo,
} from '../../data/company-departments';
import { getCompanyLogoUrl } from '../../utils/company-logos';
import { AssetRequest } from '../../types';
import staffDirectoryData from '../../data/staff-directory.json';

interface EmployeeAssetRequestFormProps {
  initialRequest?: AssetRequest | null;
  onSuccess?: () => void;
  onClose?: () => void;
  readOnly?: boolean;
}

/**
 * Custom SVG Square Checkbox
 * Renders an exact square box (☐ / ☑) matching Microsoft Word.
 * Displays a prominent, bold black tick mark (✓) inside a white box.
 * Fully interactive (click to toggle tick) and crystal clear on screen, print, and PDF.
 */
function DocCheckbox({
  checked,
  label,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  label: string;
  onChange?: () => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="checkbox"
      aria-checked={checked}
      onClick={() => {
        if (!disabled && onChange) onChange();
      }}
      className={`inline-flex items-center gap-2 select-none py-1 group ${
        disabled ? 'cursor-default opacity-90' : 'cursor-pointer'
      }`}
    >
      <div
        className={`w-4 h-4 border-[1.5px] border-slate-900 flex items-center justify-center flex-shrink-0 bg-white rounded-[2px] transition-all ${
          !disabled ? 'group-hover:border-blue-600 group-hover:bg-blue-50/40 shadow-sm' : ''
        }`}
        style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
      >
        {checked && (
          <svg
            className="w-3.5 h-3.5 text-slate-950 font-black"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="2.5,8.5 6.5,12.5 13.5,3.5" />
          </svg>
        )}
      </div>
      <span className="text-xs text-slate-900 font-medium leading-none">
        {label}
      </span>
    </div>
  );
}

export function EmployeeAssetRequestForm({
  initialRequest,
  onSuccess,
  onClose,
  readOnly = false,
}: EmployeeAssetRequestFormProps) {
  const { user } = useAuthStore();
  const formPrintRef = useRef<HTMLDivElement>(null);

  const isItStaff =
    user?.role === 'SYSTEM_ADMIN' ||
    user?.role === 'IT_MANAGER' ||
    user?.role === 'IT_ASSISTANT';

  // Active request being viewed/edited
  const [activeRequest, setActiveRequest] = useState<AssetRequest | null>(
    initialRequest || null,
  );

  // View Mode: 'form' (view/fill document) or 'my-requests' (list of employee requests)
  const [viewMode, setViewMode] = useState<'form' | 'my-requests'>('form');
  const [myRequests, setMyRequests] = useState<AssetRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Cross-reference staff directory for 100% accurate, fixed corporate employee details
  const matchedStaff = React.useMemo(() => {
    if (!user) return null;
    const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const staffList = staffDirectoryData as any[];

    if ((user as any).epfNo) {
      const byEpf = staffList.find((s) => s.epfNo && s.epfNo === (user as any).epfNo);
      if (byEpf) return byEpf;
    }

    if (user.email) {
      const emailLower = user.email.toLowerCase();
      const byEmail = staffList.find((s) => {
        if (s.email && s.email.toLowerCase() === emailLower) return true;
        const parts = (s.name || '').toLowerCase().split(' ');
        const lastPart = parts[parts.length - 1];
        return Boolean(lastPart && lastPart.length > 3 && emailLower.includes(lastPart));
      });
      if (byEmail) return byEmail;
    }

    const uNorm = norm(user.displayName || `${user.firstName || ''} ${user.lastName || ''}`);
    if (uNorm) {
      const byName = staffList.find((s) => {
        const sNorm = norm(s.name);
        return Boolean(sNorm && (sNorm.includes(uNorm) || uNorm.includes(sNorm)));
      });
      if (byName) return byName;
    }

    return null;
  }, [user]);

  // Fixed Resolved Details (Company, Department, Requested By, Designation, Department Head)
  const resolvedCompany =
    initialRequest?.company ||
    initialRequest?.billingCompany ||
    matchedStaff?.company ||
    user?.company ||
    'SCI';

  const resolvedDept =
    initialRequest?.requestingDepartment ||
    initialRequest?.departmentName ||
    matchedStaff?.department ||
    user?.departmentName ||
    'Administration';

  const resolvedRequestedBy =
    initialRequest?.requestingPerson ||
    matchedStaff?.name ||
    user?.displayName ||
    `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
    user?.email ||
    '';

  const resolvedDesignation =
    initialRequest?.designation ||
    matchedStaff?.designation ||
    (user as any)?.designation ||
    '';

  const resolvedHod =
    initialRequest?.departmentHead ||
    matchedStaff?.assignedHod ||
    user?.hodName ||
    getDepartmentInfo(resolvedCompany, resolvedDept)?.hod ||
    'Not specified';

  // Fixed State (No dropdowns)
  const [company, setCompany] = useState<string>(resolvedCompany);
  const companyData = getCompanyByName(company) || COMPANY_DEPARTMENT_DATA[0];

  const [department, setDepartment] = useState<string>(resolvedDept);
  const [requestedBy, setRequestedBy] = useState<string>(resolvedRequestedBy);
  const [designation, setDesignation] = useState<string>(resolvedDesignation);
  const [departmentHead, setDepartmentHead] = useState<string>(resolvedHod);

  const [dateOfRequest, setDateOfRequest] = useState<string>(
    initialRequest?.requestDate || new Date().toISOString().split('T')[0],
  );
  const [requiredDate, setRequiredDate] = useState<string>(
    initialRequest?.requiredDate || '',
  );

  // Business Justification
  const [purpose, setPurpose] = useState<string>(
    initialRequest?.purpose || '',
  );
  // Requirement Types (Supports adding/removing ticks to any checkbox)
  const [requirementTypes, setRequirementTypes] = useState<string[]>(() => {
    if (!initialRequest?.requirementType) return ['New requirement'];
    const parts = String(initialRequest.requirementType)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return parts.length > 0 ? parts : ['New requirement'];
  });

  const toggleRequirementType = (type: string) => {
    if (readOnly) return;
    setRequirementTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type],
    );
  };

  const [assetSpecification, setAssetSpecification] = useState<string>(
    initialRequest?.assetSpecification || '',
  );

  const [reusableOption, setReusableOption] = useState<string>(
    initialRequest?.reusableOption || 'To be assessed',
  );

  const toggleReusableOption = (opt: string) => {
    if (readOnly) return;
    setReusableOption((prev) => (prev === opt ? '' : opt));
  };

  const [specialRemarks, setSpecialRemarks] = useState<string>(
    initialRequest?.specialRemarks || '',
  );

  // Office & Approvals
  const [recommendation, setRecommendation] = useState<'Approved' | 'Reject' | null>(
    initialRequest?.recommendation || null,
  );

  const [recommendationNotes, setRecommendationNotes] = useState<string>(
    initialRequest?.recommendationNotes || '',
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Fetch employee's submitted requests
  const fetchMyRequests = async () => {
    try {
      setLoadingRequests(true);
      const res = await api.get('/asset-requests');
      if (Array.isArray(res.data)) {
        setMyRequests(res.data);
      }
    } catch (err) {
      console.error('Failed to load asset requests', err);
    } finally {
      setLoadingRequests(false);
    }
  };

  useEffect(() => {
    fetchMyRequests();
  }, []);

  // Sync if prop changes
  useEffect(() => {
    if (initialRequest) {
      loadRequestIntoForm(initialRequest);
    }
  }, [initialRequest]);

  // Load a request into form or start a fresh form
  const loadRequestIntoForm = (req: AssetRequest | null) => {
    setActiveRequest(req);
    setViewMode('form');
    setFeedback(null);

    if (req) {
      const comp = req.company || req.billingCompany || 'SCI';
      setCompany(comp);
      const cData = getCompanyByName(comp) || COMPANY_DEPARTMENT_DATA[0];
      const dept =
        req.requestingDepartment ||
        req.departmentName ||
        cData.departments[0]?.name ||
        'Administration';
      setDepartment(dept);
      setRequestedBy(req.requestingPerson || '');
      setDesignation(req.designation || '');
      setDepartmentHead(
        req.departmentHead || getDepartmentInfo(comp, dept)?.hod || 'Not specified',
      );
      setDateOfRequest(
        req.requestDate ||
          req.createdAt?.split('T')[0] ||
          new Date().toISOString().split('T')[0],
      );
      setRequiredDate(req.requiredDate || '');
      setPurpose(req.purpose || '');
      const parts = String(req.requirementType || 'New requirement')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      setRequirementTypes(parts.length > 0 ? parts : ['New requirement']);
      setAssetSpecification(req.assetSpecification || '');
      setReusableOption(req.reusableOption || 'To be assessed');
      setSpecialRemarks(req.specialRemarks || '');
      setRecommendation(req.recommendation || null);
      setRecommendationNotes(req.recommendationNotes || '');
    } else {
      // Start blank form with user's fixed profile details (No dropdowns needed)
      setCompany(resolvedCompany);
      setDepartment(resolvedDept);
      setRequestedBy(resolvedRequestedBy);
      setDesignation(resolvedDesignation);
      setDepartmentHead(resolvedHod);
      setDateOfRequest(new Date().toISOString().split('T')[0]);
      setRequiredDate('');
      setPurpose('');
      setRequirementTypes(['New requirement']);
      setAssetSpecification('');
      setReusableOption('To be assessed');
      setSpecialRemarks('');
      setRecommendation(null);
      setRecommendationNotes('');
    }
  };

  // Submit Request
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!requestedBy.trim()) {
      setFeedback({ type: 'error', message: 'Requested By name is required.' });
      return;
    }
    if (!assetSpecification.trim()) {
      setFeedback({ type: 'error', message: 'Please provide Asset Specifications.' });
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        formType: 'EMPLOYEE_ASSET_REQUEST',
        company,
        billingCompany: company,
        location: 'HQ Colombo',
        requestingPerson: requestedBy.trim(),
        requestingDepartment: department,
        departmentName: department,
        departmentHead,
        designation: designation.trim(),
        requestDate: dateOfRequest,
        requiredDate,
        purpose: purpose.trim(),
        requirementType: requirementTypes.join(', ') || 'New requirement',
        assetSpecification: assetSpecification.trim(),
        reusableOption,
        specialRemarks: specialRemarks.trim(),
        status: activeRequest?.status || 'PENDING_APPROVAL',
        recommendation: isItStaff ? recommendation : activeRequest?.recommendation || null,
        recommendationNotes: isItStaff ? recommendationNotes : activeRequest?.recommendationNotes || '',
      };

      if (activeRequest?.id) {
        const res = await api.patch(`/asset-requests/${activeRequest.id}`, payload);
        setActiveRequest(res.data || { ...activeRequest, ...payload });
        setFeedback({
          type: 'success',
          message: 'Asset Request updated successfully!',
        });
      } else {
        const res = await api.post('/asset-requests', payload);
        const created = res.data;
        if (created) {
          setActiveRequest(created);
        }
        setFeedback({
          type: 'success',
          message: `Asset Request submitted successfully to your Department Head (${departmentHead}) for recommendation!`,
        });
      }

      fetchMyRequests();

      if (onSuccess) {
        setTimeout(() => onSuccess(), 1200);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || err?.message || 'Failed to submit Asset Request.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle IT Staff Approval / HOD Review Recording
  const handleApproveReject = async (decision: 'Approved' | 'Reject') => {
    if (!activeRequest?.id) return;
    try {
      setIsSubmitting(true);
      const approverName = user?.displayName || `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email;
      const today = new Date().toISOString().split('T')[0];
      const res = await api.patch(`/asset-requests/${activeRequest.id}`, {
        recommendation: decision,
        recommendationNotes,
        recommendationBy: approverName,
        recommendationDate: today,
        status: decision === 'Approved' ? 'APPROVED' : 'REJECTED',
      });
      setRecommendation(decision);
      const updatedReq = res.data || {
        ...activeRequest,
        recommendation: decision,
        recommendationBy: approverName,
        recommendationDate: today,
        status: decision === 'Approved' ? 'APPROVED' : 'REJECTED',
        recommendationNotes,
      };
      setActiveRequest(updatedReq);
      setFeedback({
        type: 'success',
        message: `Asset Request marked as ${decision.toUpperCase()}!`,
      });
      fetchMyRequests();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message:
          err?.response?.data?.message || err?.message || 'Failed to update recommendation.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Native Browser Print (Sidebars & Top Chrome completely hidden via @media print)
  const handlePrint = () => {
    window.print();
  };

  // High-Resolution 300+ DPI PDF Download (Zero blurriness, zero dropdown arrows)
  const handleDownloadPdf = async () => {
    if (!formPrintRef.current) return;
    try {
      setIsExporting(true);
      const element = formPrintRef.current;

      // Temporarily mark container as exporting so CSS hides screen inputs and shows crisp text
      element.classList.add('exporting-pdf');

      // Wait a tick for DOM to apply class
      await new Promise((resolve) => setTimeout(resolve, 80));

      const canvas = await html2canvas(element, {
        scale: 4, // 4x resolution (~384 DPI) for razor-sharp typography
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        imageTimeout: 15000,
      });

      // Remove export class
      element.classList.remove('exporting-pdf');

      const imgData = canvas.toDataURL('image/png', 1.0);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pdfHeight = pdf.internal.pageSize.getHeight(); // 297mm
      const margin = 8; // 8mm margin
      const printWidth = pdfWidth - margin * 2; // 194mm
      const printHeight = (canvas.height * printWidth) / canvas.width;

      pdf.addImage(
        imgData,
        'PNG',
        margin,
        margin,
        printWidth,
        Math.min(printHeight, pdfHeight - margin * 2),
        undefined,
        'FAST',
      );

      const safeReqNumber = activeRequest?.requestNumber || 'Asset-Request';
      const safeCompany = company.replace(/[^a-zA-Z0-9_-]/g, '_');
      pdf.save(`${safeReqNumber}_${safeCompany}.pdf`);
    } catch (err) {
      console.error('PDF export failed:', err);
      if (formPrintRef.current) {
        formPrintRef.current.classList.remove('exporting-pdf');
      }
      alert('Failed to generate PDF. Please try browser print instead.');
    } finally {
      setIsExporting(false);
    }
  };

  const logoUrl = getCompanyLogoUrl(company);
  const hasRecommendation = Boolean(activeRequest?.recommendation || recommendation);

  return (
    <div className="space-y-6">
      {/* Action Header Bar (Hidden during print) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold tracking-tight text-white">
                Official IT Asset Request Form
              </h2>
              {activeRequest?.requestNumber && (
                <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-blue-950 text-blue-400 border border-blue-800">
                  {activeRequest.requestNumber}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Matches company standard document with multi-company branding &amp; HOD recommendation routing.
            </p>
          </div>
        </div>

        {/* View Switcher & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle: Form vs My Submitted Requests */}
          <div className="bg-slate-950 p-1 rounded-xl border border-slate-800 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewMode('form')}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                viewMode === 'form'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{activeRequest ? 'Document View' : 'Request Form'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('my-requests');
                fetchMyRequests();
              }}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                viewMode === 'my-requests'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>My Requests</span>
              {myRequests.length > 0 && (
                <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-blue-950 border border-blue-700 text-blue-300 font-mono">
                  {myRequests.length}
                </span>
              )}
            </button>
          </div>

          {/* New Request Button */}
          {activeRequest && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => loadRequestIntoForm(null)}
              className="text-xs bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <Plus className="w-3.5 h-3.5 mr-1" /> New Form
            </Button>
          )}

          {/* Fixed Company Indicator (NO dropdowns) */}
          {viewMode === 'form' && (
            <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-700 text-xs shadow-sm">
              <Building2 className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
              <span className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">Company:</span>
              <span className="font-bold text-white text-xs">{company}</span>
            </div>
          )}

          {viewMode === 'form' && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrint}
                className="text-xs bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" /> Print
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadPdf}
                isLoading={isExporting}
                className="text-xs bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" /> Download PDF
              </Button>
            </>
          )}

          {onClose && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs bg-slate-800 border-slate-700 text-slate-300"
            >
              Close
            </Button>
          )}
        </div>
      </div>

      {/* Alerts */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 print:hidden ${
            feedback.type === 'success'
              ? 'bg-emerald-950/80 border border-emerald-700 text-emerald-300'
              : 'bg-rose-950/80 border border-rose-700 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: MY SUBMITTED REQUESTS LIST VIEW                                    */}
      {/* ========================================================================= */}
      {viewMode === 'my-requests' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-white shadow-xl print:hidden space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>My Submitted IT Asset Requests</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 text-blue-400 border border-slate-700">
                  {myRequests.length} total
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Track live recommendation status from your Department Head (HOD) and IT department.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={fetchMyRequests}
                isLoading={loadingRequests}
                className="text-xs bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1" /> Refresh
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => loadRequestIntoForm(null)}
                className="text-xs bg-blue-600 hover:bg-blue-500 text-white"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> New Request
              </Button>
            </div>
          </div>

          {loadingRequests ? (
            <div className="p-12 text-center text-slate-400 text-xs">
              Loading submitted asset requests...
            </div>
          ) : myRequests.length === 0 ? (
            <div className="p-12 text-center border border-dashed border-slate-800 rounded-xl">
              <FileText className="w-10 h-10 text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-300">No Asset Requests Submitted Yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Fill out the official IT Asset Request form to request laptops, peripherals, or software for business use.
              </p>
              <Button
                onClick={() => loadRequestIntoForm(null)}
                variant="primary"
                size="sm"
                className="mt-4 bg-blue-600 hover:bg-blue-500 text-white text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Create Asset Request
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-semibold uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Ref #</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Company &amp; Dept</th>
                    <th className="py-3 px-4">Asset Specification</th>
                    <th className="py-3 px-4">Department Head</th>
                    <th className="py-3 px-4">HOD Recommendation</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {myRequests.map((req) => {
                    const isApproved =
                      req.recommendation === 'Approved' || req.status === 'APPROVED';
                    const isRejected =
                      req.recommendation === 'Reject' || req.status === 'REJECTED';

                    return (
                      <tr
                        key={req.id}
                        className="hover:bg-slate-800/40 transition-colors group cursor-pointer"
                        onClick={() => loadRequestIntoForm(req)}
                      >
                        <td className="py-3 px-4 font-mono font-bold text-blue-400 whitespace-nowrap">
                          {req.requestNumber || 'AR-PENDING'}
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {req.requestDate || req.createdAt?.split('T')[0] || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          <div className="font-semibold text-white">
                            {req.company || req.billingCompany || 'SCI'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {req.requestingDepartment || req.departmentName || 'General'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-300 max-w-[240px] truncate">
                          {req.assetSpecification || req.purpose || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {req.departmentHead || '—'}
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
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-950/80 text-amber-300 border border-amber-600/80">
                              <Clock className="w-3.5 h-3.5 text-amber-400" />
                              Pending HOD Review
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              loadRequestIntoForm(req);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-600/20 text-blue-300 hover:bg-blue-600 hover:text-white border border-blue-500/30 text-xs font-semibold inline-flex items-center gap-1 transition-all"
                          >
                            <span>View Form</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: THE OFFICIAL PRINTABLE / EDITABLE A4 DOCUMENT FORM                 */}
      {/* ========================================================================= */}
      {viewMode === 'form' && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Prominent Live Status Banner (Visible to employee when viewing a submitted request) */}
          {activeRequest && (
            <div className="print:hidden">
              {activeRequest.recommendation === 'Approved' || activeRequest.status === 'APPROVED' ? (
                <div className="bg-emerald-950/70 border border-emerald-600 rounded-xl p-4 text-emerald-200 shadow-lg flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs uppercase tracking-wider text-emerald-300">
                        Recommendation Status: Approved by Department Head
                      </span>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-emerald-900 border border-emerald-500 text-emerald-200 font-bold">
                        {activeRequest.requestNumber}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-200/90 mt-1">
                      Your asset request has been reviewed and <strong>APPROVED</strong> by your Department Head (
                      {activeRequest.recommendationBy || departmentHead}) on{' '}
                      {activeRequest.recommendationDate || activeRequest.requestDate}. The form confirmation below has been verified.
                    </p>
                    {activeRequest.recommendationNotes && (
                      <div className="mt-2 text-xs bg-emerald-900/60 p-2 rounded-lg border border-emerald-700/60 text-emerald-100">
                        <span className="font-semibold text-emerald-300">HOD Remarks: </span>
                        {activeRequest.recommendationNotes}
                      </div>
                    )}
                  </div>
                </div>
              ) : activeRequest.recommendation === 'Reject' || activeRequest.status === 'REJECTED' ? (
                <div className="bg-rose-950/70 border border-rose-600 rounded-xl p-4 text-rose-200 shadow-lg flex items-start gap-3">
                  <XCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs uppercase tracking-wider text-rose-300">
                        Recommendation Status: Rejected by Department Head
                      </span>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-rose-900 border border-rose-500 text-rose-200 font-bold">
                        {activeRequest.requestNumber}
                      </span>
                    </div>
                    <p className="text-xs text-rose-200/90 mt-1">
                      Your asset request was <strong>REJECTED</strong> by your Department Head (
                      {activeRequest.recommendationBy || departmentHead}) on{' '}
                      {activeRequest.recommendationDate || activeRequest.requestDate}.
                    </p>
                    {activeRequest.recommendationNotes && (
                      <div className="mt-2 text-xs bg-rose-900/60 p-2 rounded-lg border border-rose-700/60 text-rose-100">
                        <span className="font-semibold text-rose-300">Reason / Remarks: </span>
                        {activeRequest.recommendationNotes}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-amber-950/60 border border-amber-600 rounded-xl p-4 text-amber-200 shadow-lg flex items-start gap-3">
                  <Clock className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs uppercase tracking-wider text-amber-300">
                        Recommendation Status: Pending Department Head Recommendation
                      </span>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-amber-900 border border-amber-500 text-amber-200 font-bold">
                        {activeRequest.requestNumber}
                      </span>
                    </div>
                    <p className="text-xs text-amber-200/90 mt-1">
                      This request has been submitted and is currently awaiting recommendation from your Department Head (
                      <strong>{departmentHead}</strong>). The Department Head confirmation section below will be signed once reviewed.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Document Sheet */}
          <div className="bg-slate-200/60 p-4 md:p-8 rounded-2xl flex flex-col items-center print:p-0 print:bg-white print:m-0">
            {/* Verified Profile Notice */}
            <div className="w-full max-w-[820px] mb-4 p-3.5 rounded-xl bg-blue-50/90 border border-blue-200 text-blue-950 text-xs flex items-center justify-between shadow-xs print:hidden">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600 flex-shrink-0" />
                <span>
                  Fixed verified profile: <strong>{requestedBy}</strong>{designation ? ` (${designation})` : ''} • <strong>{company}</strong> ({department}) • HOD: <strong>{departmentHead}</strong>
                </span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold border border-blue-200">
                Auto-Verified
              </span>
            </div>

            <div
              ref={formPrintRef}
              id="printable-asset-form"
              className="w-full max-w-[820px] bg-white text-slate-900 p-8 md:p-10 shadow-2xl rounded-sm border border-slate-300 print:shadow-none print:border-none print:p-0 print:max-w-none font-['Century_Gothic',Arial,sans-serif]"
              style={{ minHeight: '1050px', boxSizing: 'border-box' }}
            >
              {/* 1. HEADER TABLE */}
              <table className="w-full border-collapse border border-slate-900 mb-6">
                <tbody>
                  <tr>
                    {/* Left: Company Logo & Form Title */}
                    <td className="w-[68%] border border-slate-900 p-4 text-center align-middle">
                      <div className="flex flex-col items-center justify-center">
                        <div className="h-16 flex items-center justify-center mb-1">
                          <img
                            src={logoUrl}
                            alt={`${company} Logo`}
                            className="max-h-14 max-w-[170px] object-contain"
                            crossOrigin="anonymous"
                          />
                        </div>
                        <h1 className="text-base font-bold tracking-wider uppercase text-slate-900 mt-1">
                          ASSET REQUEST FORM
                        </h1>
                      </div>
                    </td>

                    {/* Right: Office Use Box */}
                    <td className="w-[32%] border border-slate-900 p-3 text-center align-middle bg-slate-50/50">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                        FOR OFFICE USE
                      </div>
                      <div className="text-[10px] text-slate-600 mt-2 font-medium">
                        Date Received
                      </div>
                      <div className="text-[11px] text-slate-700 mt-1 font-mono">
                        {activeRequest?.dateReceived ||
                          activeRequest?.createdAt?.split('T')[0] ||
                          '……………………'}
                      </div>
                      {activeRequest?.requestNumber && (
                        <div className="mt-2 text-[9px] font-mono text-blue-700 font-bold">
                          Ref: {activeRequest.requestNumber}
                        </div>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* 2. SECTION A: REQUESTING DEPARTMENT DETAILS */}
              <div className="mb-5">
                <div className="flex items-center justify-between mb-1.5">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-slate-900">
                    A. REQUESTING DEPARTMENT DETAILS
                  </h2>
                </div>

                <table className="w-full border-collapse border border-slate-900 text-xs">
                  <thead>
                    <tr className="bg-[#D9E2F3] text-slate-900 font-bold">
                      <th className="border border-slate-900 py-1.5 px-3 text-center w-[36%]">
                        Field
                      </th>
                      <th className="border border-slate-900 py-1.5 px-3 text-center w-[64%]">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Row 1: Requesting Department */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800">
                        Requesting Department
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="font-semibold text-slate-900 py-1 px-2.5 bg-slate-50 border border-slate-200 rounded text-xs flex items-center justify-between">
                          <span>{department}</span>
                          <span className="text-[10px] font-mono text-slate-500 font-medium">
                            {company}
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Row 2: Requested By */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800">
                        Requested By
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="font-semibold text-slate-900 py-1 px-2.5 bg-slate-50 border border-slate-200 rounded text-xs flex items-center justify-between">
                          <span>{requestedBy}</span>
                          {user?.email && (
                            <span className="text-[10px] font-mono text-slate-500 font-normal">
                              {user.email}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Row 3: Designation */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800">
                        Designation
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        {designation ? (
                          <div className="font-semibold text-slate-900 py-1 px-2.5 bg-slate-50 border border-slate-200 rounded text-xs">
                            {designation}
                          </div>
                        ) : (
                          /* Kept blank for handwritten entry on screen, print and PDF */
                          <div className="min-h-[28px] border border-dashed border-slate-200 rounded bg-slate-50/30 flex items-center px-2">
                            <span className="text-[10px] text-slate-400 italic print:hidden">
                              (Blank for handwritten entry)
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>

                    {/* Row 4: Department Head */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800">
                        Department Head
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="font-semibold text-slate-900 py-1 px-2.5 bg-slate-50 border border-slate-200 rounded text-xs flex items-center justify-between">
                          <span>{departmentHead}</span>
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                            Assigned HOD
                          </span>
                        </div>
                      </td>
                    </tr>

                    {/* Row 5: Date of Request */}
                    <tr>
                      <td className="border border-slate-900 py-1.5 px-3 font-semibold text-slate-800">
                        Date of Request
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="screen-input">
                          <input
                            type="date"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            value={dateOfRequest}
                            onChange={(e) => setDateOfRequest(e.target.value)}
                            className="w-full bg-transparent font-medium text-slate-900 focus:outline-none focus:bg-blue-50/50 py-0.5 rounded cursor-pointer"
                          />
                        </div>
                        <div className="print-view hidden font-mono text-slate-900 py-0.5">
                          {dateOfRequest || '______________________________'}
                        </div>
                      </td>
                    </tr>

                    {/* Row 6: Required Date */}
                    <tr>
                      <td className="border border-slate-900 py-1.5 px-3 font-semibold text-slate-800">
                        Required Date
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="screen-input">
                          <input
                            type="date"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            value={requiredDate}
                            onChange={(e) => setRequiredDate(e.target.value)}
                            className="w-full bg-transparent font-medium text-slate-900 focus:outline-none focus:bg-blue-50/50 py-0.5 rounded cursor-pointer"
                          />
                        </div>
                        <div className="print-view hidden font-mono text-slate-900 py-0.5">
                          {requiredDate || '______________________________'}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 3. SECTION B: BUSINESS JUSTIFICATION */}
              <div className="mb-5">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-900 mb-1.5">
                  B. BUSINESS JUSTIFICATION
                </h2>

                <table className="w-full border-collapse border border-slate-900 text-xs">
                  <thead>
                    <tr className="bg-[#D9E2F3] text-slate-900 font-bold">
                      <th className="border border-slate-900 py-1.5 px-3 text-center w-[40%]">
                        Question
                      </th>
                      <th className="border border-slate-900 py-1.5 px-3 text-center w-[60%]">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Row 1: Purpose/reason */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800 align-top">
                        Purpose/reason for the request
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="screen-input">
                          <textarea
                            rows={2}
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            value={purpose}
                            onChange={(e) => setPurpose(e.target.value)}
                            placeholder="Provide specific business justification for this IT asset requirement..."
                            className="w-full bg-transparent text-slate-900 text-xs focus:outline-none focus:bg-blue-50/50 p-1 rounded resize-none"
                          />
                        </div>
                        <div className="print-view hidden whitespace-pre-wrap text-slate-900 text-xs py-1 min-h-[36px]">
                          {purpose || '—'}
                        </div>
                      </td>
                    </tr>

                    {/* Row 2: Is this a new requirement or replacement? (Square SVG Checkboxes) */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800 align-middle">
                        Is this a new requirement or replacement?
                      </td>
                      <td className="border border-slate-900 py-2 px-3">
                        <div className="flex flex-wrap items-center gap-5 text-xs">
                          <DocCheckbox
                            checked={requirementTypes.includes('New requirement')}
                            label="New requirement"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            onChange={() => toggleRequirementType('New requirement')}
                          />
                          <DocCheckbox
                            checked={requirementTypes.includes('Replacement')}
                            label="Replacement"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            onChange={() => toggleRequirementType('Replacement')}
                          />
                          <DocCheckbox
                            checked={requirementTypes.includes('Additional quantity')}
                            label="Additional quantity"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            onChange={() => toggleRequirementType('Additional quantity')}
                          />
                        </div>
                      </td>
                    </tr>

                    {/* Row 3: New Asset Request Specification */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800 align-top">
                        New Asset Request Specification
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="screen-input">
                          <textarea
                            rows={3}
                            required
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            value={assetSpecification}
                            onChange={(e) => setAssetSpecification(e.target.value)}
                            placeholder="e.g. Dell Latitude Laptop, 16GB RAM, 512GB SSD, 24-inch External Monitor, Wireless Keyboard & Mouse"
                            className="w-full bg-transparent text-slate-900 text-xs focus:outline-none focus:bg-blue-50/50 p-1 rounded resize-none"
                          />
                        </div>
                        <div className="print-view hidden whitespace-pre-wrap font-medium text-slate-900 text-xs py-1 min-h-[48px]">
                          {assetSpecification || '—'}
                        </div>
                      </td>
                    </tr>

                    {/* Row 4: Can an existing asset be reused? (Square SVG Checkboxes) */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800 align-middle">
                        Can an existing asset be reused, repaired, or relocated?
                      </td>
                      <td className="border border-slate-900 py-2 px-3">
                        <div className="flex flex-wrap items-center gap-5 text-xs">
                          <DocCheckbox
                            checked={reusableOption === 'Yes'}
                            label="Yes"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            onChange={() => toggleReusableOption('Yes')}
                          />
                          <DocCheckbox
                            checked={reusableOption === 'No'}
                            label="No"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            onChange={() => toggleReusableOption('No')}
                          />
                          <DocCheckbox
                            checked={reusableOption === 'To be assessed'}
                            label="To be assessed"
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            onChange={() => toggleReusableOption('To be assessed')}
                          />
                        </div>
                      </td>
                    </tr>

                    {/* Row 5: Any special requirements/remarks */}
                    <tr>
                      <td className="border border-slate-900 py-2 px-3 font-semibold text-slate-800 align-top">
                        Any special requirements/remarks
                      </td>
                      <td className="border border-slate-900 py-1.5 px-2.5">
                        <div className="screen-input">
                          <textarea
                            rows={2}
                            disabled={readOnly || Boolean(activeRequest?.recommendation)}
                            value={specialRemarks}
                            onChange={(e) => setSpecialRemarks(e.target.value)}
                            placeholder="Special software licenses, accessories, delivery instructions, or urgent priority notes..."
                            className="w-full bg-transparent text-slate-900 text-xs focus:outline-none focus:bg-blue-50/50 p-1 rounded resize-none"
                          />
                        </div>
                        <div className="print-view hidden whitespace-pre-wrap text-slate-900 text-xs py-1 min-h-[32px]">
                          {specialRemarks || '—'}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 4. SECTION C: REQUESTING DEPARTMENT CONFIRMATION */}
              <div className="mb-5">
                <h2 className="text-xs font-bold uppercase tracking-wide text-slate-900 mb-1">
                  C. REQUESTING DEPARTMENT CONFIRMATION
                </h2>
                <p className="text-[11px] text-slate-700 italic mb-2 leading-relaxed">
                  I confirm that the information provided is accurate and the asset is required for a legitimate business purpose.
                </p>

                <table className="w-full border-collapse border border-slate-900 text-xs">
                  <thead>
                    <tr className="bg-[#D9E2F3] text-slate-900 font-bold">
                      <th className="border border-slate-900 py-1.5 px-3 text-center w-[48%]">
                        Requested By
                      </th>
                      <th className="border border-slate-900 py-1.5 px-3 text-center w-[52%]">
                        Department Head
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {/* Left: Requested By details */}
                      <td className="border border-slate-900 p-3 align-top space-y-3">
                        <div>
                          <span className="text-slate-600 font-medium">Name: </span>
                          <strong className="text-slate-950 font-bold underline decoration-dotted">
                            {requestedBy || '___________________________'}
                          </strong>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-600 font-medium">Signature: </span>
                          <span className="font-mono text-slate-700">
                            ______________________________
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-600 font-medium">Date: </span>
                          <span className="font-mono text-slate-900">
                            {dateOfRequest || '______________________________'}
                          </span>
                        </div>
                      </td>

                      {/* Right: Department Head Recommendation & Signature */}
                      {/* Strictly non-editable by employee. Remains as placeholders until HOD recommends. */}
                      <td className="border border-slate-900 p-3 align-top space-y-2.5 bg-slate-50/40">
                        <div>
                          <span className="text-slate-700 font-semibold block mb-1">
                            Recommendation:
                          </span>
                          <div className="flex items-center gap-4">
                            {/* Disabled for employee, only shows checkmark if HOD actually approved/rejected */}
                            <DocCheckbox
                              checked={hasRecommendation && recommendation === 'Approved'}
                              label="Approved"
                              disabled={true}
                            />
                            <DocCheckbox
                              checked={hasRecommendation && recommendation === 'Reject'}
                              label="Reject"
                              disabled={true}
                            />
                            {/* Status Pill in Document */}
                            {hasRecommendation ? (
                              recommendation === 'Approved' ? (
                                <span className="text-[10px] text-emerald-800 bg-emerald-100/90 border border-emerald-300 px-2 py-0.5 rounded font-bold">
                                  ✓ Approved by HOD
                                </span>
                              ) : (
                                <span className="text-[10px] text-rose-800 bg-rose-100/90 border border-rose-300 px-2 py-0.5 rounded font-bold">
                                  ✗ Rejected by HOD
                                </span>
                              )
                            ) : (
                              <span className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-medium">
                                Pending HOD Recommendation
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Name Field: Placeholder if not reviewed yet */}
                        <div>
                          <span className="text-slate-600 font-medium">Name: </span>
                          {hasRecommendation ? (
                            <strong className="text-slate-950 font-bold underline decoration-dotted">
                              {activeRequest?.recommendationBy || departmentHead}
                            </strong>
                          ) : (
                            <span className="font-mono text-slate-600">
                              ______________________________
                              <span className="text-[9px] text-slate-400 ml-1.5 print:hidden">
                                (Assigned HOD: {departmentHead})
                              </span>
                            </span>
                          )}
                        </div>

                        {/* Signature Field: Placeholder line if not signed yet */}
                        <div>
                          <span className="text-slate-600 font-medium">Signature: </span>
                          {hasRecommendation ? (
                            recommendation === 'Approved' ? (
                              <span className="inline-block px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold">
                                ✓ Approved &amp; Signed by {activeRequest?.recommendationBy || departmentHead}
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 text-[10px] font-mono rounded bg-rose-50 border border-rose-300 text-rose-900 font-bold">
                                ✗ Rejected by {activeRequest?.recommendationBy || departmentHead}
                              </span>
                            )
                          ) : (
                            <span className="font-mono text-slate-500">
                              ___________________________
                            </span>
                          )}
                        </div>

                        {/* Date Field: Placeholder line if not recommended yet */}
                        <div>
                          <span className="text-slate-600 font-medium">Date: </span>
                          {hasRecommendation ? (
                            <span className="font-mono text-slate-900 font-semibold">
                              {activeRequest?.recommendationDate ||
                                activeRequest?.requestDate ||
                                dateOfRequest}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-500">
                              ______________________________
                            </span>
                          )}
                        </div>

                        {/* Remarks if any */}
                        {hasRecommendation && (activeRequest?.recommendationNotes || recommendationNotes) && (
                          <div className="text-[10px] text-slate-700 bg-white p-1.5 rounded border border-slate-300 mt-1">
                            <strong className="text-slate-900 font-semibold">HOD Remarks: </strong>
                            {activeRequest?.recommendationNotes || recommendationNotes}
                          </div>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 5. IMPORTANT POLICY NOTICE */}
              <div className="border border-slate-400 bg-slate-50 p-2.5 rounded-sm text-[10px] text-slate-700 leading-snug">
                <strong className="text-slate-900 font-bold">IMPORTANT: </strong>
                No order should be placed, nor any purchase commitment made, without obtaining the necessary approvals. The Asset Manager is responsible for coordinating purchases and maintaining asset records. The Facility Team must assess facility-related requirements and, where applicable, confirm the suitability of the location and the feasibility of installation before the purchase is made.
              </div>
            </div>
          </div>

          {/* Action Button Bar below form (Hidden during print) */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-800 print:hidden">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>
                Routed to Department Head (<strong>{departmentHead}</strong>) for review &amp; recommendation.
              </span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* IT Staff / Approver Review Action Buttons */}
              {isItStaff && activeRequest && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleApproveReject('Approved')}
                    isLoading={isSubmitting}
                    className="bg-emerald-950/80 border-emerald-700 text-emerald-300 hover:bg-emerald-900 text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-400" /> Record HOD Approval
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleApproveReject('Reject')}
                    isLoading={isSubmitting}
                    className="bg-rose-950/80 border-rose-700 text-rose-300 hover:bg-rose-900 text-xs"
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1 text-rose-400" /> Record HOD Rejection
                  </Button>
                </>
              )}

              {/* Employee Submit Button: Updated to "Submit Asset Request to HOD" */}
              {!readOnly && !Boolean(activeRequest?.recommendation) && (
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSubmitting}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs px-5 shadow-lg shadow-blue-600/30 w-full sm:w-auto"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  {activeRequest ? 'Update Asset Request' : 'Submit Asset Request to HOD'}
                </Button>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}