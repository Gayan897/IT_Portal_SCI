import React, { useEffect, useState } from 'react';
import {
  Laptop,
  Monitor,
  HardDrive,
  ShieldCheck,
  AlertCircle,
  QrCode,
  CheckCircle2,
  RefreshCw,
  List,
  LayoutGrid,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { Button } from '../../components/ui/button';
import {
  getDeviceTypeFieldConfig,
  getMobileOptionBadges,
} from '../../data/asset-device-config';
import { AgentDownloadCard } from '../../components/rmm/agent-download-card';

export function MyAssetsPage() {
  const { user } = useAuthStore();
  const { openTab } = useWorkspaceStore();
  const [assets, setAssets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewLayout, setViewLayout] = useState<'table' | 'cards'>('table');
  const [selectedQrAsset, setSelectedQrAsset] = useState<any | null>(null);

  const fetchMyAssets = async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/assets');
      if (Array.isArray(res.data)) {
        setAssets(res.data);
      } else {
        setAssets([]);
      }
    } catch (err) {
      console.warn('Could not fetch employee assigned assets:', err);
      setAssets([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchMyAssets();
  }, []);

  const handleReportIssue = () => {
    openTab({
      id: 'ticket-create',
      type: 'ticket-create',
      label: 'Report Hardware Issue',
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-16 text-slate-400 text-xs font-mono">
        <RefreshCw className="w-4 h-4 mr-2 animate-spin text-blue-500" />
        Loading your assigned IT assets...
      </div>
    );
  }

  if (!assets || assets.length === 0) {
    return (
      <div className="space-y-5 font-['Inter',sans-serif]">
        <AgentDownloadCard theme="light" />
        <div className="min-h-[280px] flex flex-col items-center justify-center p-12 text-center select-none bg-white border border-slate-200 rounded-2xl">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-300 mb-3">
            <Laptop className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-600">No IT assets currently assigned</p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            You currently have no hardware devices or equipment assigned to your account by IT Admin.
          </p>
          <Button variant="outline" size="sm" onClick={fetchMyAssets} className="mt-4 text-xs">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 font-['Inter',sans-serif]">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 border border-blue-900/50 rounded-2xl p-5 text-white shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-900/80 text-blue-300 text-xs font-semibold mb-2 border border-blue-700/60">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
              <span>
                My Assigned IT Equipment • {assets.length} Device{assets.length === 1 ? '' : 's'}
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              My Assigned IT Hardware
            </h1>
            <p className="text-xs text-blue-200/80 mt-1">
              Official company hardware registered to{' '}
              {user?.displayName || user?.firstName || 'your account'} by IT Admin.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-slate-800/80 p-0.5 rounded-lg border border-slate-700">
              <button
                type="button"
                onClick={() => setViewLayout('table')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${viewLayout === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                  }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('cards')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${viewLayout === 'cards'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-300 hover:text-white'
                  }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cards</span>
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={fetchMyAssets}
              className="text-xs bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
          </div>
        </div>
      </div>

      <AgentDownloadCard theme="light" />

      {/* Assigned Assets Table or Cards */}
      {viewLayout === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[1800px]">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3 whitespace-nowrap sticky left-0 bg-slate-100 z-10 border-r border-slate-200">
                    ID
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Serial Number</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">IMEI Number</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">User</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Company</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Designation</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Department</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Device type</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Device / Computer Name</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Model</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Billed Company</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Details</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Processor</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">HDD GB/TB</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">UPDATED SSD</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">RAM GB</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Description</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right sticky right-0 bg-slate-100 z-10 border-l border-slate-200">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assets.map((asset) => {
                  const code = asset.assetCode || asset.assetTag || asset.id;
                  const mobileBadges = getMobileOptionBadges(asset);
                  return (
                    <tr key={asset.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-700 whitespace-nowrap sticky left-0 bg-white z-10 border-r border-slate-100">
                        {code}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.serialNumber || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.imeiNumber || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {asset.assignedToName || user?.displayName || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {asset.company || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {asset.designation || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {asset.department || asset.departmentName || (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-medium text-[11px]">
                          {asset.deviceType || asset.type || '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.computerName || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                        {asset.model || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {asset.billedCompany || asset.billingCompany || (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 min-w-[160px] max-w-[260px]">
                        {mobileBadges.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-0.5">
                            {mobileBadges.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold whitespace-nowrap"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        {asset.details ? (
                          <span className="block truncate" title={asset.details}>
                            {asset.details}
                          </span>
                        ) : mobileBadges.length === 0 ? (
                          <span className="text-slate-300">—</span>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.processor || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.hdd || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.ssd || <span className="text-slate-300">—</span>}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {asset.ram || <span className="text-slate-300">—</span>}
                      </td>
                      <td
                        className="py-2.5 px-3 text-slate-600 max-w-[220px] truncate"
                        title={asset.description || asset.notes || ''}
                      >
                        {asset.description || asset.notes || (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap sticky right-0 bg-white z-10 border-l border-slate-100">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSelectedQrAsset(asset)}
                            title="View Asset QR Tag"
                            className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={handleReportIssue}
                            className="px-2 py-1 rounded border border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <AlertCircle className="w-3 h-3 text-amber-500" />
                            <span>Report Issue</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {assets.map((asset) => {
            const isLaptop =
              (asset.type || '').toUpperCase() === 'LAPTOP' ||
              (asset.deviceType || '').toLowerCase().includes('laptop');
            const isMonitor =
              (asset.type || '').toUpperCase() === 'MONITOR' ||
              (asset.deviceType || '').toLowerCase().includes('monitor');
            const cardCfg = getDeviceTypeFieldConfig(asset.deviceType || asset.type);
            const mobileBadges = getMobileOptionBadges(asset);

            return (
              <div
                key={asset.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm relative overflow-hidden flex flex-col justify-between"
              >
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-600 to-indigo-600" />

                <div>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                        {isLaptop ? (
                          <Laptop className="w-5 h-5" />
                        ) : isMonitor ? (
                          <Monitor className="w-5 h-5" />
                        ) : (
                          <HardDrive className="w-5 h-5" />
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-blue-100/70 text-blue-800 border border-blue-200">
                          {asset.assetCode || asset.assetTag || asset.id}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 mt-1">
                          {asset.deviceType || asset.type} • {asset.model || asset.name || '—'}
                        </h3>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>Assigned to You</span>
                    </span>
                  </div>

                  {/* Dynamic Fields Grid */}
                  {mobileBadges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {mobileBadges.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-100 mb-4">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Serial Number</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {asset.serialNumber || '—'}
                      </span>
                    </div>
                    {asset.imeiNumber && (
                      <div>
                        <span className="text-[10px] text-slate-400 block">IMEI Number</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {asset.imeiNumber}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-[10px] text-slate-400 block">
                        {cardCfg.nameFieldLabel}
                      </span>
                      <span className="font-mono font-semibold text-slate-800">
                        {asset.computerName || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Company</span>
                      <span className="font-medium text-slate-700">{asset.company || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Designation</span>
                      <span className="font-medium text-slate-700">{asset.designation || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Department</span>
                      <span className="font-medium text-slate-700">
                        {asset.department || asset.departmentName || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Billed Company</span>
                      <span className="font-medium text-slate-700">
                        {asset.billedCompany || asset.billingCompany || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Processor</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {asset.processor || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">HDD GB/TB</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {asset.hdd || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">UPDATED SSD</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {asset.ssd || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">RAM GB</span>
                      <span className="font-mono font-semibold text-slate-800">
                        {asset.ram || '—'}
                      </span>
                    </div>
                    {asset.details && (
                      <div className="col-span-2 sm:col-span-3">
                        <span className="text-[10px] text-slate-400 block">Details</span>
                        <span className="text-slate-700">{asset.details}</span>
                      </div>
                    )}
                    {(asset.description || asset.notes) && (
                      <div className="col-span-2 sm:col-span-3">
                        <span className="text-[10px] text-slate-400 block">Description</span>
                        <span className="text-slate-700">{asset.description || asset.notes}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    onClick={() => setSelectedQrAsset(asset)}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-blue-600 font-medium transition-colors"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>View QR Tag</span>
                  </button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleReportIssue}
                    className="text-xs text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200"
                  >
                    <AlertCircle className="w-3.5 h-3.5 mr-1 text-amber-500" />
                    Report Hardware Issue
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QR Code Modal */}
      {selectedQrAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl relative">
            <h3 className="text-base font-bold text-slate-900 mb-1">Official Asset QR Tag</h3>
            <p className="text-xs text-slate-500 font-mono mb-4">
              {selectedQrAsset.assetCode} • {selectedQrAsset.model || selectedQrAsset.deviceType}
            </p>

            <div className="flex justify-center p-4 bg-slate-50 rounded-xl border border-slate-200 mb-4">
              <img
                src={
                  selectedQrAsset.qrCode ||
                  `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(selectedQrAsset.assetCode || selectedQrAsset.id)}`
                }
                alt="Asset QR Code"
                className="w-44 h-44 rounded-lg"
              />
            </div>

            <Button
              className="w-full"
              variant="outline"
              onClick={() => setSelectedQrAsset(null)}
            >
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
