import React, { useEffect, useState } from 'react';
import { Flame, ShieldAlert, Plus, CheckCircle } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { Incident } from '../../types';

export function IncidentsPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('CRITICAL');
  const [isMajor, setIsMajor] = useState(true);

  const fetchIncidents = async () => {
    try {
      setLoading(true);
      const res = await api.get('/incidents');
      if (res.data) setIncidents(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/incidents', {
        title,
        description,
        severity,
        isMajor,
        affectedServices: ['Corporate VPN Gateway', 'Core Auth SSO'],
      });
      setShowCreateModal(false);
      setTitle('');
      setDescription('');
      fetchIncidents();
    } catch (err: any) {
      alert('Failed to register incident');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Enterprise Incident Management</h1>
          <p className="text-xs text-slate-500">Major incident command, war room coordination, and business impact mitigation.</p>
        </div>
        <Button variant="danger" size="sm" onClick={() => setShowCreateModal(true)}>
          <Flame className="w-4 h-4 mr-1.5" /> Declare Major Incident
        </Button>
      </div>

      {/* Incidents Stream */}
      <div className="grid grid-cols-1 gap-4">
        {loading ? (
          <p className="text-xs text-slate-400 py-6 text-center">Loading incidents...</p>
        ) : incidents.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-400">
            No active major incidents. All corporate infrastructure operating normally.
          </Card>
        ) : (
          incidents.map((inc) => (
            <Card key={inc.id} className="border-l-4 border-l-rose-500 hover:shadow-md transition-shadow">
              <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-rose-600">{inc.incidentNumber}</span>
                    <Badge variant={inc.severity === 'CRITICAL' ? 'danger' : 'warning'}>
                      {inc.severity}
                    </Badge>
                    <Badge variant="purple">{inc.status}</Badge>
                    {inc.isMajor && (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-red-100 text-red-800 rounded">
                        MAJOR INCIDENT
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{inc.title}</h3>
                  <p className="text-xs text-slate-600 max-w-2xl">{inc.description}</p>
                </div>

                <div className="text-right sm:border-l sm:pl-6 border-slate-100 text-xs text-slate-500 space-y-1">
                  <p className="font-semibold text-slate-800">Commander: {inc.commanderName || 'Unassigned'}</p>
                  <p>{inc.relatedTicketIds?.length || 0} associated tickets</p>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Modal to Declare Incident */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Flame className="w-5 h-5 text-rose-600" /> Declare Major Incident
            </h3>
            <form onSubmit={handleCreate} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Incident Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full border rounded-lg p-2 text-xs"
                  placeholder="e.g. AWS Production US-East-1 Cluster Outage"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="w-full border rounded-lg p-2 text-xs"
                >
                  <option value="CRITICAL">Critical (Catastrophic service disruption)</option>
                  <option value="HIGH">High (Severely degraded performance)</option>
                  <option value="MEDIUM">Medium (Non-critical partial impact)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Impact Description</label>
                <textarea
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full border rounded-lg p-2 text-xs"
                  placeholder="Describe blast radius, affected customers, and current containment actions..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger" size="sm">
                  Broadcast & Mobilize Incident Team
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

