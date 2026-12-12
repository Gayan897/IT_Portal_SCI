import React, { useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { Printer, Download, CheckCircle, Clock, AlertTriangle, ShieldCheck } from 'lucide-react';
import { AssetRequest } from '../../types';
import { Button } from '../ui/button';

export const COMPANY_PROFILES: Record<
  string,
  {
    name: string;
    logo: string;
    locations: string[];
    defaultLocation: string;
    tagline: string;
    primaryColor: string;
  }
> = {
  'Steradian Capital': {
    name: 'Steradian Capital',
    logo: '/logos/steradian-capital.png',
    locations: ['HQ Colombo', 'Colombo 03', 'Operations Center', 'Regional Office'],
    defaultLocation: 'HQ Colombo',
    tagline: 'Investments & Capital Management',
    primaryColor: '#0F355C',
  },
  'SCI': {
    name: 'Steradian Capital Investments',
    logo: '/logos/docx-logo.png',
    locations: ['HQ Colombo', 'Colombo 03', 'Operations Center', 'Regional Office'],
    defaultLocation: 'HQ Colombo',
    tagline: 'Investments & Capital Management',
    primaryColor: '#0F355C',
  },
  'W15': {
    name: 'W15 Collection',
    logo: '/logos/w15-collection.png',
    locations: [
      'W15 Weligama',
      'W15 Hanthana - Kandy',
      'W15 Ahangama',
      'W15 Colombo',
      'W15 Lake Gregory - Nuwara Eliya',
      'W15 Ambuluwawa',
      'W15 Hiriketiya',
      'W15 Glenfall',
    ],
    defaultLocation: 'W15 Weligama',
    tagline: 'Luxury Hotels & Resorts Collection',
    primaryColor: '#AA7C11',
  },
  'Lanka Reality Development': {
    name: 'Lanka Reality Development',
    logo: '/logos/lanka-realty.svg',
    locations: [
      'HQ Colombo',
      'Site Office - Colombo 03',
      'Commercial Tower',
      'Development Site A',
      'Project Office Kandy',
    ],
    defaultLocation: 'HQ Colombo',
    tagline: 'Properties, Real Estate & Infrastructure',
    primaryColor: '#00A86B',
  },
  'LRD': {
    name: 'Lanka Reality Development',
    logo: '/logos/lanka-realty.svg',
    locations: ['HQ Colombo', 'Site Office'],
    defaultLocation: 'HQ Colombo',
    tagline: 'Properties, Real Estate & Infrastructure',
    primaryColor: '#00A86B',
  },
  'Amtrad': {
    name: 'AMTRAD',
    logo: '/logos/amtrad.png',
    locations: ['Factory', 'Head Office'],
    defaultLocation: 'Head Office',
    tagline: 'Manufacturing & Industrial Solutions',
    primaryColor: '#8B7355',
  },
  'Mulberry': {
    name: 'Mulberry Residence',
    logo: '/logos/mulberry.png',
    locations: ['Mulberry Residence'],
    defaultLocation: 'Mulberry Residence',
    tagline: 'Luxury Living & Hospitality',
    primaryColor: '#C5952B',
  },
  'HQ by W15': {
    name: 'HQ Colombo',
    logo: '/logos/hq-colombo.png',
    locations: ['HQ Colombo'],
    defaultLocation: 'HQ Colombo',
    tagline: 'Lifestyle & Hospitality',
    primaryColor: '#1A1A1A',
  },
};

interface AssetRequestPrintableFormProps {
  request: AssetRequest;
  onClose?: () => void;
}

export function AssetRequestPrintableForm({ request, onClose }: AssetRequestPrintableFormProps) {
  const formRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);

  const company =
    COMPANY_PROFILES[request.billingCompany] || COMPANY_PROFILES['Steradian Capital'];

  // Fill up to at least 5 rows for standard official paper presentation
  const minRows = 5;
  const items = request.items || [];
  const emptyRowsCount = Math.max(0, minRows - items.length);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!formRef.current) return;
    try {
      setIsExporting(true);
      const element = formRef.current;

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      // Margins 8mm
      const margin = 8;
      const contentWidth = pdfWidth - margin * 2;
      const contentHeight = (canvas.height * contentWidth) / canvas.width;

      pdf.addImage(imgData, 'PNG', margin, margin, contentWidth, Math.min(contentHeight, pdfHeight - margin * 2));

      const sanitizedNumber = (request.requestNumber || 'record').replace(/[^a-zA-Z0-9_-]/g, '_');
      const sanitizedCompany = (request.billingCompany || 'Steradian-Capital').replace(/\s+/g, '-');
      pdf.save(`Asset-Purchase-Record-${sanitizedCompany}-${sanitizedNumber}.pdf`);
    } catch (err) {
      console.error('Failed to generate PDF', err);
    } finally {
      setIsExporting(false);
    }
  };

  const formatPrice = (val?: number) => {
    if (val === undefined || val === null || isNaN(val) || val === 0) return '-';
    return Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between bg-slate-900 text-white px-5 py-3 rounded-xl print:hidden shadow-md">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs px-2.5 py-1 rounded bg-blue-600/30 text-blue-300 font-bold border border-blue-500/40">
            {request.requestNumber || 'ARF-DRAFT'}
          </span>
          <span className="text-xs text-slate-300">
            Company: <strong className="text-white">{request.billingCompany}</strong>
          </span>
          <span className="text-slate-500">•</span>
          <span className="text-xs text-slate-300">
            Location: <strong className="text-white">{request.location}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border-white/20"
          >
            <Printer className="w-3.5 h-3.5 mr-1.5" />
            Print Form
          </Button>

          <Button
            variant="primary"
            size="sm"
            onClick={handleDownloadPdf}
            isLoading={isExporting}
            className="text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white shadow"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Download A4 PDF
          </Button>

          {onClose && (
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs text-slate-300 border-slate-700 hover:bg-slate-800"
            >
              Close
            </Button>
          )}
        </div>
      </div>

      {/* Printable Sheet Wrapper */}
      <div className="bg-slate-200/70 p-4 sm:p-8 rounded-2xl overflow-x-auto flex justify-center print:p-0 print:bg-white">
        <div
          ref={formRef}
          id="printable-asset-form"
          className="w-[210mm] min-h-[297mm] bg-white text-black p-[14mm] shadow-2xl print:shadow-none print:p-[10mm] border border-slate-300 print:border-0 font-['Inter',Arial,sans-serif] flex flex-col justify-between"
          style={{ boxSizing: 'border-box' }}
        >
          {/* Top Header */}
          <div>
            {/* Logo and Company Branding */}
            <div className="flex items-center justify-between pb-4 border-b-2 border-slate-900 mb-4">
              <div className="flex items-center gap-4">
                <div className="h-16 w-44 flex items-center justify-start overflow-hidden">
                  <img
                    src={company.logo}
                    alt={company.name}
                    className="max-h-16 max-w-full object-contain"
                    crossOrigin="anonymous"
                  />
                </div>
              </div>

              <div className="text-right">
                <p className="text-[10px] uppercase font-bold tracking-widest text-slate-500">
                  IT Service &amp; Asset Management
                </p>
                <p className="text-xs font-semibold text-slate-800">{company.tagline}</p>
                <p className="text-[10px] font-mono text-slate-500">
                  Ref: <span className="font-bold text-slate-900">{request.requestNumber || 'ARF-2026-XXXX'}</span>
                </p>
              </div>
            </div>

            {/* Title */}
            <div className="bg-slate-900 text-white text-center py-2 px-4 rounded mb-4 print:bg-black">
              <h1 className="text-base font-black tracking-widest uppercase">
                ASSET PURCHASE RECORD
              </h1>
            </div>

            {/* Primary Details Table */}
            <table className="w-full border-collapse border border-slate-900 text-xs mb-4">
              <tbody>
                <tr className="border-b border-slate-900">
                  <td className="w-1/4 p-2 font-bold bg-slate-100 border-r border-slate-900 text-slate-800">
                    Billing Company
                  </td>
                  <td className="w-1/4 p-2 font-bold text-slate-900 text-sm border-r border-slate-900">
                    {request.billingCompany || 'Steradian Capital'}
                  </td>
                  <td className="w-1/6 p-2 font-bold bg-slate-100 border-r border-slate-900 text-slate-800">
                    Invoice Number
                  </td>
                  <td className="w-1/3 p-2 font-mono font-bold text-blue-900">
                    {request.invoiceNumber || 'PENDING'}
                  </td>
                </tr>

                <tr className="border-b border-slate-900">
                  <td className="w-1/4 p-2 font-bold bg-slate-100 border-r border-slate-900 text-slate-800">
                    Location
                  </td>
                  <td className="w-1/4 p-2 font-semibold text-slate-900 border-r border-slate-900">
                    {request.location || 'HQ Colombo'}
                  </td>
                  <td className="w-1/6 p-2 font-bold bg-slate-100 border-r border-slate-900 text-slate-800">
                    Requesting Date
                  </td>
                  <td className="w-1/3 p-2 font-mono text-slate-900">
                    {request.requestDate || new Date().toISOString().split('T')[0]}
                  </td>
                </tr>

                <tr className="border-b border-slate-900">
                  <td className="w-1/4 p-2 font-bold bg-slate-100 border-r border-slate-900 text-slate-800">
                    Requesting Person
                  </td>
                  <td className="w-1/4 p-2 font-bold text-slate-900 border-r border-slate-900">
                    {request.requestingPerson}
                  </td>
                  <td className="w-1/6 p-2 font-bold bg-slate-100 border-r border-slate-900 text-slate-800">
                    Designation / Dept
                  </td>
                  <td className="w-1/3 p-2 text-slate-800">
                    {request.designation ? `${request.designation} • ` : ''}
                    {request.departmentName || 'General Staff'}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Request Items Table (Rectified structure with clean columns) */}
            <div className="mb-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                Requested Assets &amp; Specifications
              </p>
              <table className="w-full border-collapse border border-slate-900 text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-900 text-[11px] font-bold text-slate-800">
                    <th className="p-2 border-r border-slate-900 w-8 text-center">#</th>
                    <th className="p-2 border-r border-slate-900 text-left">Item</th>
                    <th className="p-2 border-r border-slate-900 text-left w-24">Product</th>
                    <th className="p-2 border-r border-slate-900 text-left">Model</th>
                    <th className="p-2 border-r border-slate-900 text-left w-32">S/N</th>
                    <th className="p-2 border-r border-slate-900 text-center w-14">Quantity</th>
                    <th className="p-2 text-right w-24">Price ({request.currency || 'LKR'})</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, idx) => (
                    <tr key={it.id || idx} className="border-b border-slate-400">
                      <td className="p-2 border-r border-slate-900 text-center font-mono font-semibold">
                        {idx + 1}
                      </td>
                      <td className="p-2 border-r border-slate-900 font-bold text-slate-900">
                        {it.item || '-'}
                      </td>
                      <td className="p-2 border-r border-slate-900 text-slate-800">
                        {it.product || '-'}
                      </td>
                      <td className="p-2 border-r border-slate-900 text-slate-800">
                        {it.model || '-'}
                      </td>
                      <td className="p-2 border-r border-slate-900 font-mono text-[11px] text-slate-700">
                        {it.serialNumber || 'TBD'}
                      </td>
                      <td className="p-2 border-r border-slate-900 text-center font-bold">
                        {it.quantity}
                      </td>
                      <td className="p-2 text-right font-mono font-semibold text-slate-900">
                        {formatPrice(it.price)}
                      </td>
                    </tr>
                  ))}

                  {/* Empty rows filler for paper form layout */}
                  {Array.from({ length: emptyRowsCount }).map((_, idx) => (
                    <tr key={`empty-${idx}`} className="border-b border-slate-300 h-8">
                      <td className="p-2 border-r border-slate-900 text-center text-slate-300 font-mono text-[10px]">
                        {items.length + idx + 1}
                      </td>
                      <td className="p-2 border-r border-slate-900 text-slate-300 italic text-[10px]"></td>
                      <td className="p-2 border-r border-slate-900"></td>
                      <td className="p-2 border-r border-slate-900"></td>
                      <td className="p-2 border-r border-slate-900"></td>
                      <td className="p-2 border-r border-slate-900 text-center"></td>
                      <td className="p-2 text-right"></td>
                    </tr>
                  ))}

                  {/* Totals Row */}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                    <td colSpan={5} className="p-2 text-right border-r border-slate-900 uppercase tracking-wide">
                      Total
                    </td>
                    <td className="p-2 text-center border-r border-slate-900 font-bold text-slate-900">
                      {request.totalQuantity || items.reduce((acc, cur) => acc + (cur.quantity || 0), 0)}
                    </td>
                    <td className="p-2 text-right font-mono text-slate-900 font-black">
                      {formatPrice(request.grandTotal || items.reduce((acc, cur) => acc + ((cur.quantity || 1) * (cur.price || 0)), 0))}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Vendor Details & Handed Over Date */}
            <table className="w-full border-collapse border border-slate-900 text-xs mb-4">
              <tbody>
                <tr className="border-b border-slate-900">
                  <td className="p-2 font-bold bg-slate-100 border-r border-slate-900 w-1/4 text-slate-800">
                    Vendor Details:
                  </td>
                  <td className="p-2 text-slate-900 font-medium">
                    {request.vendorDetails || 'Direct Procurement / In-House Inventory / Authorised Supplier'}
                  </td>
                </tr>

                <tr className="border-b border-slate-900">
                  <td className="p-2 font-bold bg-slate-100 border-r border-slate-900 w-1/4 text-slate-800">
                    Handed Over Date:
                  </td>
                  <td className="p-2 text-slate-900 font-mono font-semibold">
                    {request.handedOverDate || '________________________________________'}
                  </td>
                </tr>

                {request.purpose && (
                  <tr>
                    <td className="p-2 font-bold bg-slate-100 border-r border-slate-900 w-1/4 text-slate-800">
                      Purpose / Justification:
                    </td>
                    <td className="p-2 text-slate-800 text-[11px]">
                      {request.purpose}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Signatures & Approvals Block (Matching the exact Word Document format) */}
          <div className="pt-6 border-t border-slate-300">
            {/* Top 3 Signatures */}
            <div className="grid grid-cols-3 gap-6 text-center mb-8">
              {/* Requestor */}
              <div>
                <p className="font-mono text-slate-600 mb-1 select-none">
                  _____________________
                </p>
                <p className="font-bold text-xs uppercase tracking-wider text-slate-900">
                  Requestor
                </p>
                <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                  {request.approvals?.requestor?.name || request.requestingPerson}
                </p>
                {request.approvals?.requestor?.date && (
                  <p className="text-[9px] font-mono text-slate-400">
                    Date: {request.approvals.requestor.date}
                  </p>
                )}
              </div>

              {/* Head of Department */}
              <div>
                <p className="font-mono text-slate-600 mb-1 select-none">
                  {request.approvals?.headOfDepartment?.signed ? (
                    <span className="text-emerald-700 font-bold font-sans text-xs flex items-center justify-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> [Signed Digitally]
                    </span>
                  ) : (
                    '_____________________'
                  )}
                </p>
                <p className="font-bold text-xs uppercase tracking-wider text-slate-900">
                  Head of Department
                </p>
                <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                  {request.approvals?.headOfDepartment?.name || 'Authorized Signatory'}
                </p>
                {request.approvals?.headOfDepartment?.date && (
                  <p className="text-[9px] font-mono text-slate-400">
                    Date: {request.approvals.headOfDepartment.date}
                  </p>
                )}
              </div>

              {/* IT Department */}
              <div>
                <p className="font-mono text-slate-600 mb-1 select-none">
                  {request.approvals?.itDepartment?.signed ? (
                    <span className="text-emerald-700 font-bold font-sans text-xs flex items-center justify-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> [Signed Digitally]
                    </span>
                  ) : (
                    '_____________________'
                  )}
                </p>
                <p className="font-bold text-xs uppercase tracking-wider text-slate-900">
                  IT Department
                </p>
                <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                  {request.approvals?.itDepartment?.name || 'IT Asset Controller'}
                </p>
                {request.approvals?.itDepartment?.date && (
                  <p className="text-[9px] font-mono text-slate-400">
                    Date: {request.approvals.itDepartment.date}
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Signature: Director */}
            <div className="w-1/3 text-center">
              <p className="font-mono text-slate-600 mb-1 select-none">
                {request.approvals?.director?.signed ? (
                  <span className="text-emerald-700 font-bold font-sans text-xs flex items-center justify-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> [Signed Digitally]
                  </span>
                ) : (
                  '_____________________'
                )}
              </p>
              <p className="font-bold text-xs uppercase tracking-wider text-slate-900">
                Director
              </p>
              <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                {request.approvals?.director?.name || 'Executive Approval'}
              </p>
              {request.approvals?.director?.date && (
                <p className="text-[9px] font-mono text-slate-400">
                  Date: {request.approvals.director.date}
                </p>
              )}
            </div>

            {/* Document Footer */}
            <div className="mt-6 pt-3 border-t border-slate-200 flex justify-between text-[8px] text-slate-400 font-mono">
              <span>{company.name} • IT Asset Management ISO-compliant Form</span>
              <span>Generated via SCI ITSM Enterprise System</span>
              <span>Page 1 of 1</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

