import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Building,
  MapPin,
  User,
  Calendar,
  DollarSign,
  FileText,
  Truck,
  CheckCircle,
  X,
  AlertCircle,
} from 'lucide-react';
import { AssetRequest, AssetRequestItem } from '../../types';
import { COMPANY_PROFILES } from './asset-request-printable-form';
import { Button } from '../ui/button';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';

interface AssetRequestEditorModalProps {
  initialRequest?: AssetRequest | null;
  onClose: () => void;
  onSaved: (savedRequest: AssetRequest) => void;
}

export function AssetRequestEditorModal({
  initialRequest,
  onClose,
  onSaved,
}: AssetRequestEditorModalProps) {
  const { user } = useAuthStore();

  const userFullName =
    user?.displayName ||
    `${user?.firstName || ''} ${user?.lastName || ''}`.trim() ||
    user?.email ||
    '';

  const [billingCompany, setBillingCompany] = useState<string>(
    initialRequest?.billingCompany || 'Steradian Capital',
  );

  const selectedCompany =
    COMPANY_PROFILES[billingCompany] || COMPANY_PROFILES['Steradian Capital'];

  const [location, setLocation] = useState<string>(
    initialRequest?.location || selectedCompany.defaultLocation,
  );
  const [requestingPerson, setRequestingPerson] = useState<string>(
    initialRequest?.requestingPerson || userFullName,
  );
  const [designation, setDesignation] = useState<string>(
    initialRequest?.designation || '',
  );
  const [departmentName, setDepartmentName] = useState<string>(
    initialRequest?.departmentName || 'Software Engineering',
  );
  const [requestDate, setRequestDate] = useState<string>(
    initialRequest?.requestDate || new Date().toISOString().split('T')[0],
  );
  const [invoiceNumber, setInvoiceNumber] = useState<string>(
    initialRequest?.invoiceNumber || '',
  );
  const [currency, setCurrency] = useState<string>(
    initialRequest?.currency || 'LKR',
  );
  const [vendorDetails, setVendorDetails] = useState<string>(
    initialRequest?.vendorDetails || '',
  );
  const [handedOverDate, setHandedOverDate] = useState<string>(
    initialRequest?.handedOverDate || '',
  );
  const [purpose, setPurpose] = useState<string>(
    initialRequest?.purpose || '',
  );

  // Signer names
  const [hodName, setHodName] = useState<string>(
    initialRequest?.approvals?.headOfDepartment?.name || '',
  );
  const [itDeptName, setItDeptName] = useState<string>(
    initialRequest?.approvals?.itDepartment?.name || '',
  );
  const [directorName, setDirectorName] = useState<string>(
    initialRequest?.approvals?.director?.name || '',
  );

  // Dynamic Items table
  const defaultItems: AssetRequestItem[] = initialRequest?.items?.length
    ? initialRequest.items
    : [
      {
        id: 'item-1',
        itemNumber: 1,
        item: 'Laptop',
        product: 'Apple',
        model: 'MacBook Pro 16" M3 Max (36GB/512GB)',
        serialNumber: '',
        quantity: 1,
        price: 850000,
      },
    ];

  const [items, setItems] = useState<AssetRequestItem[]>(defaultItems);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Switch Company handler
  const handleCompanyChange = (comp: string) => {
    setBillingCompany(comp);
    const prof = COMPANY_PROFILES[comp];
    if (prof) {
      setLocation(prof.defaultLocation);
    }
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}`,
        itemNumber: prev.length + 1,
        item: '',
        product: '',
        model: '',
        serialNumber: '',
        quantity: 1,
        price: 0,
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof AssetRequestItem, value: any) => {
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== index) return it;
        return { ...it, [field]: value };
      }),
    );
  };

  const grandTotal = items.reduce(
    (acc, it) => acc + (Number(it.quantity) || 1) * (Number(it.price) || 0),
    0,
  );
  const totalQuantity = items.reduce(
    (acc, it) => acc + (Number(it.quantity) || 1),
    0,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!billingCompany) {
      setError('Please select a billing company');
      return;
    }
    if (!requestingPerson.trim()) {
      setError('Please provide requesting person name');
      return;
    }
    if (items.some((it) => !it.item.trim())) {
      setError('Please provide an item description for every row');
      return;
    }

    try {
      setIsSubmitting(true);

      const payload = {
        billingCompany,
        location,
        requestingPerson: requestingPerson.trim(),
        designation: designation.trim(),
        departmentName: departmentName.trim(),
        requestDate,
        invoiceNumber: invoiceNumber.trim(),
        currency,
        items,
        vendorDetails: vendorDetails.trim(),
        handedOverDate: handedOverDate || null,
        purpose: purpose.trim(),
        headOfDepartmentName: hodName.trim(),
        itDepartmentName: itDeptName.trim(),
        directorName: directorName.trim(),
      };

      let res;
      if (initialRequest?.id) {
        res = await api.patch(`/asset-requests/${initialRequest.id}`, payload);
      } else {
        res = await api.post('/asset-requests', payload);
      }

      const saved = res.data;
      onSaved(saved);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to save Asset Request';
      setError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Building className="w-4 h-4 text-blue-400" />
              {initialRequest ? `Edit Asset Purchase Record (${initialRequest.requestNumber})` : 'Prepare Asset Purchase Record'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Fill in the asset purchase specifications, serial numbers, and invoice information to track IT inventory.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Company Selection (Steradian Capital, W15, Lanka Reality Development) */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
              1. Select Billing Company
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {Object.keys(COMPANY_PROFILES).map((compKey) => {
                const comp = COMPANY_PROFILES[compKey];
                const isSelected = billingCompany === compKey;
                return (
                  <button
                    key={compKey}
                    type="button"
                    onClick={() => handleCompanyChange(compKey)}
                    className={`p-3 rounded-xl border-2 text-left transition-all flex items-center gap-3 ${isSelected
                        ? 'border-blue-600 bg-blue-50/60 shadow-sm ring-1 ring-blue-600'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                  >
                    <div className="w-12 h-10 flex items-center justify-center bg-white rounded border border-slate-200 p-1 flex-shrink-0">
                      <img src={comp.logo} alt={comp.name} className="max-h-full max-w-full object-contain" />
                    </div>
                    <div className="overflow-hidden">
                      <p className={`font-bold text-xs truncate ${isSelected ? 'text-blue-900' : 'text-slate-800'}`}>
                        {comp.name}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">{comp.tagline}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            {/* Location */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-500" /> Location / Branch
              </label>
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {selectedCompany.locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            {/* Invoice Number */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-blue-600" /> Invoice Number <span className="text-blue-600 font-normal">(Inventory)</span>
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full bg-white border border-blue-200 rounded-lg px-3 py-2 text-slate-900 font-mono font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="e.g. INV-2026-0042"
              />
            </div>

            {/* Requesting Person */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-slate-500" /> Requesting Person
              </label>
              <input
                type="text"
                required
                value={requestingPerson}
                onChange={(e) => setRequestingPerson(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Staff Member Name"
              />
            </div>

            {/* Request Date */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" /> Request Date
              </label>
              <input
                type="date"
                required
                value={requestDate}
                onChange={(e) => setRequestDate(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Designation */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Designation / Role</label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="e.g. Senior Software Engineer"
              />
            </div>

            {/* Department */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Department</label>
              <input
                type="text"
                value={departmentName}
                onChange={(e) => setDepartmentName(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="e.g. Software Engineering"
              />
            </div>

            {/* Currency */}
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-slate-500" /> Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="LKR">LKR (Sri Lankan Rupee)</option>
                <option value="USD">USD (US Dollar)</option>
              </select>
            </div>
          </div>

          {/* 3. Asset Items Table (Rectified Table) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <label className="block font-bold uppercase tracking-wider text-slate-700">
                  2. Requested Items &amp; Specifications
                </label>
                <p className="text-[11px] text-slate-500">
                  Specify the requested devices, model specifications, serial number (if existing/re-assigned), quantity, and price.
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddItem}
                className="text-xs font-semibold text-blue-600 border-blue-200 hover:bg-blue-50"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Item Row
              </Button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto shadow-sm">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="py-2 px-3 w-8 text-center">#</th>
                    <th className="py-2 px-3">Item / Category *</th>
                    <th className="py-2 px-3 w-28">Product / Brand</th>
                    <th className="py-2 px-3">Model / Specs</th>
                    <th className="py-2 px-3 w-32">S/N (Serial)</th>
                    <th className="py-2 px-3 w-20 text-center">Qty</th>
                    <th className="py-2 px-3 w-28 text-right">Unit Price</th>
                    <th className="py-2 px-3 w-28 text-right">Total ({currency})</th>
                    <th className="py-2 px-3 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it, idx) => {
                    const rowTotal = (Number(it.quantity) || 1) * (Number(it.price) || 0);
                    return (
                      <tr key={it.id || idx} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 text-center font-bold text-slate-500">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            required
                            value={it.item}
                            onChange={(e) => handleItemChange(idx, 'item', e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            placeholder="e.g. Laptop / Monitor"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.product}
                            onChange={(e) => handleItemChange(idx, 'product', e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            placeholder="Apple / Dell"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.model}
                            onChange={(e) => handleItemChange(idx, 'model', e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            placeholder="MacBook Pro 16"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="text"
                            value={it.serialNumber}
                            onChange={(e) => handleItemChange(idx, 'serialNumber', e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded px-2 py-1 font-mono text-[11px] text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            placeholder="TBD / SN12345"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="number"
                            min="1"
                            value={it.quantity}
                            onChange={(e) => handleItemChange(idx, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-16 bg-white border border-slate-200 rounded px-2 py-1 text-center font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={it.price ?? ''}
                            onChange={(e) => handleItemChange(idx, 'price', parseFloat(e.target.value) || 0)}
                            className="w-24 bg-white border border-slate-200 rounded px-2 py-1 text-right font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            placeholder="0.00"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          {rowTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="text-slate-400 hover:text-red-500 p-1 transition-colors"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold border-t border-slate-200">
                    <td colSpan={5} className="py-2.5 px-3 text-right text-slate-700 uppercase">
                      Total
                    </td>
                    <td className="py-2.5 px-3 text-center text-slate-900 font-extrabold">{totalQuantity}</td>
                    <td className="py-2.5 px-3 text-right text-slate-500 text-[10px]">Grand Total:</td>
                    <td className="py-2.5 px-3 text-right font-mono text-blue-700 font-black text-sm">
                      {grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* 4. Vendor Details & Handed Over Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 text-slate-500" /> Vendor Details (Supplier, Invoice / Quotation Ref)
              </label>
              <textarea
                rows={2}
                value={vendorDetails}
                onChange={(e) => setVendorDetails(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="e.g. Abans PLC / Softlogic Information Systems - Quotation #Q-9821"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500" /> Handed Over Date
              </label>
              <input
                type="date"
                value={handedOverDate}
                onChange={(e) => setHandedOverDate(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 mb-2"
              />
              <p className="text-[10px] text-slate-400">
                Leave blank if the item is awaiting delivery/procurement.
              </p>
            </div>
          </div>

          {/* 5. Purpose & Approvers */}
          <div className="space-y-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Purpose / Business Justification
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="e.g. Required for high-throughput development & cloud infrastructure deployment"
              />
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="block font-bold text-slate-700 text-[11px] uppercase tracking-wider mb-2">
                Approvals &amp; Signatories (Names to print on form)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Head of Department</label>
                  <input
                    type="text"
                    value={hodName}
                    onChange={(e) => setHodName(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    placeholder="HOD Name"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">IT Department</label>
                  <input
                    type="text"
                    value={itDeptName}
                    onChange={(e) => setItDeptName(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    placeholder="IT Officer Name"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Director</label>
                  <input
                    type="text"
                    value={directorName}
                    onChange={(e) => setDirectorName(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    placeholder="Director Name"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">
              Company Template: <strong className="text-slate-800">{billingCompany}</strong> • Clean A4 Formatting
            </span>

            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                className="bg-blue-600 hover:bg-blue-500 text-white font-semibold"
              >
                Save &amp; Generate Form <CheckCircle className="w-4 h-4 ml-1.5" />
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

