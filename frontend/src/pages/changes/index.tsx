import React, { useEffect, useState } from 'react';
import { GitPullRequest, Check, X, Clock, ShieldCheck } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { ChangeRequest } from '../../types';

export function ChangesPage() {
  const { user } = useAuthStore();
  const [changes, setChanges] = useState<ChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const isApprover = ['SYSTEM_ADMIN', 'IT_MANAGER'].includes(user?.role || '');

  const fetchChanges = async () => {
    try {
      setLoading(true);
      const res = await api.get('/changes');
      if (res.data) setChanges(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchChanges();
  }, []);

  const handleApprove = async (id: string) => {
    try {
      await api.post(`/changes/${id}/approve`, { comments: 'Approved by CAB / Authorized Manager' });
      fetchChanges();
    } catch (e: any) {
      alert('Approval failed');
    }
  };

  const handleReject = async (id: string) => {
    try {
      await api.post(`/changes/${id}/reject`, { comments: 'Risk profile exceeds threshold' });
      fetchChanges();
    } catch (e: any) {
      alert('Rejection failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">ITIL Change Enablement & CAB</h1>
          <p className="text-xs text-slate-500">Structured change risk assessment, rollback validation, and Change Advisory Board authorization.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {loading ? (
          <p className="text-xs text-slate-400 py-6 text-center">Loading RFCs...</p>
        ) : changes.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-400">No pending change requests in pipeline.</Card>
        ) : (
          changes.map((chg) => (
            <Card key={chg.id} className="hover:shadow-sm">
              <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-blue-600">{chg.changeNumber}</span>
                    <Badge variant={chg.type === 'EMERGENCY' ? 'danger' : 'info'}>{chg.type}</Badge>
                    <Badge variant={chg.status === 'APPROVED' ? 'success' : chg.status === 'REJECTED' ? 'danger' : 'warning'}>
                      {chg.status}
                    </Badge>
                    <span className="text-[10px] font-semibold text-slate-500">Risk: {chg.risk}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{chg.title}</h3>
                  <p className="text-xs text-slate-600">{chg.description}</p>
                  <p className="text-[11px] text-slate-400 pt-1">Requested by: {chg.requestedByName}</p>
                </div>

                {/* Approver Action Panel */}
                <div className="flex items-center gap-2">
                  {isApprover && chg.status === 'SUBMITTED' && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                        onClick={() => handleApprove(chg.id)}
                      >
                        <Check className="w-3.5 h-3.5 mr-1" /> Approve RFC
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-rose-700 border-rose-300 hover:bg-rose-50"
                        onClick={() => handleReject(chg.id)}
                      >
                        <X className="w-3.5 h-3.5 mr-1" /> Reject
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

