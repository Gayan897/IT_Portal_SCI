import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Laptop,
  HardDrive,
  ShieldCheck,
  Search,
  RefreshCw,
  Boxes,
  CheckCircle2,
  UserCheck,
  Users,
  Download,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { Button } from '../../components/ui/button';
import { getMobileOptionBadges } from '../../data/asset-device-config';
import { AgentDownloadCard } from '../../components/rmm/agent-download-card';

export function HodDepartmentAssetsPage() {
  const { user } = useAuthStore();
  const [assets, setAssets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [scopeTab, setScopeTab] = useState<'all' | 'mine' | 'team'>('all');

  const topScrollRef = useRef<HTMLDivElement>(null);
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [tableScrollWidth, setTableScrollWidth] = useState(1700);

  const userDept = user?.departmentName || 'Department';
  const userCompany = user?.company || 'Company';

  const norm = (str?: string | null) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  const isAssignedToCurrentHod = (asset: any) => {
    if (!user) return false;
    const uId = user.id || (user as any).sub;
    const uEmail = (user.email || '').trim().toLowerCase();
    const uNorm = norm(user.displayName || `${user.firstName || ''} ${user.lastName || ''}`);

    if (uId && asset.assignedToId && asset.assignedToId === uId) return true;
    if (uEmail && asset.assignedToEmail && asset.assignedToEmail.trim().toLowerCase() === uEmail) {
      return true;
    }
    const aNorm = norm(asset.assignedToName);
    if (uNorm && aNorm && (uNorm === aNorm || (uNorm.length >= 4 && aNorm.includes(uNorm)))) {
      return true;
    }
    return false;
  };

  const fetchDepartmentAssets = async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/assets');
      if (Array.isArray(res.data)) {
        setAssets(res.data);
      } else {
        setAssets([]);
      }
    } catch (err) {
      console.warn('Failed to load HOD / department assets from API:', err);
      setAssets([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDepartmentAssets();
  }, [userDept, userCompany]);

  const myHodAssetsCount = useMemo(
    () => assets.filter((a) => isAssignedToCurrentHod(a)).length,
    [assets, user],
  );
  const teamAssetsCount = assets.length - myHodAssetsCount;

  const deviceTypeOptions = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => {
      const dt = (a.deviceType || a.type || '').trim();
      if (dt) set.add(dt);
    });
    return Array.from(set).sort();
  }, [assets]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      const isMine = isAssignedToCurrentHod(a);
      if (scopeTab === 'mine' && !isMine) return false;
      if (scopeTab === 'team' && isMine) return false;

      if (typeFilter !== 'ALL') {
        const dt = (a.deviceType || a.type || '').toLowerCase();
        if (dt !== typeFilter.toLowerCase()) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const fields = [
          a.assetCode,
          a.assetTag,
          a.serialNumber,
          a.imeiNumber,
          a.simNumber,
          a.assignedToName,
          a.company,
          a.designation,
          a.department,
          a.departmentName,
          a.deviceType,
          a.type,
          a.computerName,
          a.model,
          a.billedCompany,
          a.billingCompany,
          a.details,
          a.processor,
          a.hdd,
          a.ssd,
          a.ram,
          a.description,
          a.notes,
          ...getMobileOptionBadges(a),
        ];
        if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) return false;
      }

      return true;
    });
  }, [assets, scopeTab, typeFilter, searchQuery, user]);

  useEffect(() => {
    if (tableContainerRef.current) {
      setTableScrollWidth(tableContainerRef.current.scrollWidth || 1700);
    }
  }, [filteredAssets]);

  const handleSyncTopScroll = () => {
    if (topScrollRef.current && tableContainerRef.current) {
      tableContainerRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
  };

  const handleSyncTableScroll = () => {
    if (topScrollRef.current && tableContainerRef.current) {
      topScrollRef.current.scrollLeft = tableContainerRef.current.scrollLeft;
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Serial Number',
      'IMEI Number',
      'User',
      'Company',
      'Designation',
      'Department',
      'Device type',
      'Device / Computer Name',
      'Model',
      'Billed Company',
      'Details',
      'Mobile Options',
      'Processor',
      'HDD GB/TB',
      'UPDATED SSD',
      'RAM GB',
      'Description',
    ];
    const esc = (v: any) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = filteredAssets.map((a) =>
      [
        esc(a.assetCode || a.assetTag),
        esc(a.serialNumber),
        esc(a.imeiNumber),
        esc(a.assignedToName),
        esc(a.company),
        esc(a.designation),
        esc(a.department || a.departmentName),
        esc(a.deviceType || a.type),
        esc(a.computerName),
        esc(a.model),
        esc(a.billedCompany || a.billingCompany),
        esc(a.details),
        esc(getMobileOptionBadges(a).join(' | ')),
        esc(a.processor),
        esc(a.hdd),
        esc(a.ssd),
        esc(a.ram),
        esc(a.description || a.notes),
      ].join(','),
    );
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute(
      'download',
      `${userDept.replace(/\s+/g, '_')}_IT_Assets_${new Date().toISOString().split('T')[0]}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5 font-['Inter',sans-serif]">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-amber-950/80 to-slate-950 border border-amber-800/40 rounded-2xl p-5 text-white shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-950/90 text-amber-300 text-xs font-semibold mb-2 border border-amber-700/60">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              <span>HOD IT Assets • {userDept} ({userCompany})</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              My &amp; Department IT Assets
            </h1>
            <p className="text-xs text-amber-200/80 max-w-2xl mt-1 leading-relaxed">
              Clear view of IT hardware assigned to you by IT Admin as well as equipment assigned to
              your {userDept} team.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {filteredAssets.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="text-xs bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
              >
                <Download className="w-3.5 h-3.5 mr-1.5 text-emerald-400" /> Export CSV
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={fetchDepartmentAssets}
              isLoading={isLoading}
              className="text-xs bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-amber-800/30 text-xs">
          <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                Assigned to Me (HOD)
              </span>
              <span className="text-xl font-bold text-white mt-0.5 block">{myHodAssetsCount}</span>
            </div>
            <UserCheck className="w-6 h-6 text-emerald-400/70" />
          </div>

          <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                Department Team Assets
              </span>
              <span className="text-xl font-bold text-white mt-0.5 block">{teamAssetsCount}</span>
            </div>
            <Users className="w-6 h-6 text-amber-400/70" />
          </div>

          <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400 block">
                Total Visible Assets
              </span>
              <span className="text-xl font-bold text-white mt-0.5 block">{assets.length}</span>
            </div>
            <Boxes className="w-6 h-6 text-blue-400/70" />
          </div>
        </div>
      </div>

      {/* Department Monitoring Agent Installer */}
      <AgentDownloadCard theme="dark" />

      {/* Scope Tabs + Search/Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setScopeTab('all')}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all ${scopeTab === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            All Visible ({assets.length})
          </button>
          <button
            type="button"
            onClick={() => setScopeTab('mine')}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all ${scopeTab === 'mine'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            Assigned to Me ({myHodAssetsCount})
          </button>
          <button
            type="button"
            onClick={() => setScopeTab('team')}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all ${scopeTab === 'team'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
              }`}
          >
            Department Team ({teamAssetsCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, serial #, user, model, specs..."
              className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase">Device type:</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-transparent text-slate-700 font-medium focus:outline-none cursor-pointer text-xs"
            >
              <option value="ALL">All Types</option>
              {deviceTypeOptions.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Clear 16-Column Assets Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        {isLoading ? (
          <div className="p-14 text-center text-slate-400 text-xs font-mono">
            <RefreshCw className="w-4 h-4 inline mr-2 animate-spin text-amber-500" />
            Loading assigned IT assets...
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="p-14 text-center">
            <HardDrive className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">No IT Assets Found</p>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              {searchQuery
                ? 'No assigned assets match your search filter.'
                : 'No IT assets have been assigned to you or your department by IT Admin yet.'}
            </p>
          </div>
        ) : (
          <div>
            <div
              ref={topScrollRef}
              onScroll={handleSyncTopScroll}
              className="overflow-x-auto border-b border-slate-200 bg-slate-50/70"
            >
              <div style={{ width: `${tableScrollWidth}px`, height: '10px' }} />
            </div>

            <div
              ref={tableContainerRef}
              onScroll={handleSyncTableScroll}
              className="overflow-x-auto"
            >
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAssets.map((asset) => {
                    const isMine = isAssignedToCurrentHod(asset);
                    const code = asset.assetCode || asset.assetTag || asset.id;
                    const mobileBadges = getMobileOptionBadges(asset);

                    return (
                      <tr
                        key={asset.id}
                        className={`hover:bg-amber-50/40 transition-colors ${
                          isMine ? 'bg-emerald-50/20' : ''
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700 whitespace-nowrap sticky left-0 bg-white z-10 border-r border-slate-100">
                          {code}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {asset.serialNumber || <span className="text-slate-300">—</span>}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {asset.imeiNumber || <span className="text-slate-300">—</span>}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900">
                              {asset.assignedToName || 'Unassigned'}
                            </span>
                            {isMine && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-2.5 h-2.5" /> You (HOD)
                              </span>
                            )}
                          </div>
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
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
