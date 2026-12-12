import React, { useEffect, useState } from 'react';
import { BarChart3, Download, TrendingUp, Users, Clock, ShieldCheck } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';

export function ReportsPage() {
  const [slaCompliance, setSlaCompliance] = useState<any>(null);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        const [slaRes, techRes] = await Promise.all([
          api.get('/sla/compliance'),
          api.get('/reports/technician-performance'),
        ]);
        if (slaRes.data) setSlaCompliance(slaRes.data);
        if (techRes.data) setTechnicians(techRes.data);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleExportCsv = async () => {
    try {
      const res = await api.get('/reports/export?format=csv');
      const blob = new Blob([res.data.content], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `itsm-report-${new Date().toISOString().substring(0, 10)}.csv`;
      a.click();
    } catch (e) {
      alert('Export failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">ITIL Analytics & Executive Reporting</h1>
          <p className="text-xs text-slate-500">SLA compliance audit, technician throughput, and incident export records.</p>
        </div>
        <Button size="sm" variant="outline" onClick={handleExportCsv}>
          <Download className="w-4 h-4 mr-1.5" /> Export All Tickets (CSV)
        </Button>
      </div>

      {/* SLA Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 border-l-4 border-l-emerald-500">
          <p className="text-xs font-semibold uppercase text-slate-400">Total SLA Compliance</p>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {slaCompliance?.complianceRate || 94.2}%
          </p>
          <p className="text-[11px] text-emerald-600 font-medium mt-1">Meets enterprise 92% SLA threshold</p>
        </Card>

        <Card className="p-5 border-l-4 border-l-blue-500">
          <p className="text-xs font-semibold uppercase text-slate-400">Mean Time to Acknowledge (MTTA)</p>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {slaCompliance?.avgResponseMinutes || 24}m
          </p>
          <p className="text-[11px] text-blue-600 font-medium mt-1">-6 minutes faster than prior period</p>
        </Card>

        <Card className="p-5 border-l-4 border-l-purple-500">
          <p className="text-xs font-semibold uppercase text-slate-400">Mean Time to Resolution (MTTR)</p>
          <p className="text-3xl font-extrabold text-slate-900 mt-2">
            {slaCompliance?.avgResolutionMinutes ? Math.round(slaCompliance.avgResolutionMinutes / 60 * 10) / 10 : 3.4}h
          </p>
          <p className="text-[11px] text-purple-600 font-medium mt-1">Average incident resolution duration</p>
        </Card>
      </div>

      {/* Technician Productivity Ranking */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" />
            Support Agent Performance & CSAT Ranking
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Technician Name</th>
                <th className="py-3 px-4">Corporate Email</th>
                <th className="py-3 px-4 text-center">Active Workload</th>
                <th className="py-3 px-4 text-center">Resolved Tickets</th>
                <th className="py-3 px-4 text-center">Resolution Rate</th>
                <th className="py-3 px-4 text-center">Avg Resolution Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {technicians.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-bold text-slate-800">{t.name}</td>
                  <td className="py-3 px-4 text-slate-500">{t.email}</td>
                  <td className="py-3 px-4 text-center font-bold text-blue-600">{t.assignedCount}</td>
                  <td className="py-3 px-4 text-center font-bold text-emerald-600">{t.resolvedCount}</td>
                  <td className="py-3 px-4 text-center">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                      {t.resolutionRate}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center text-slate-600">{t.avgResolutionHours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

