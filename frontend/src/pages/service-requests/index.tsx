import React, { useEffect, useState } from 'react';
import { ShoppingBag, ArrowRight, CheckCircle, Clock } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { ServiceCatalogItem } from '../../types';

export function ServiceRequestsPage() {
  const [catalog, setCatalog] = useState<ServiceCatalogItem[]>([]);
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [tab, setTab] = useState<'catalog' | 'requests'>('catalog');
  const [selectedItem, setSelectedItem] = useState<ServiceCatalogItem | null>(null);
  const [justification, setJustification] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchCatalogAndRequests = async () => {
    try {
      const [catRes, reqRes] = await Promise.all([
        api.get('/service-requests/catalog'),
        api.get('/service-requests'),
      ]);
      if (catRes.data) setCatalog(catRes.data);
      if (reqRes.data) setMyRequests(reqRes.data);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchCatalogAndRequests();
  }, []);

  const handleOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    try {
      setSubmitting(true);
      await api.post('/service-requests', {
        catalogItemId: selectedItem.id,
        catalogItemName: selectedItem.name,
        approvalRequired: selectedItem.approvalRequired,
        formData: { justification },
      });
      setSelectedItem(null);
      setJustification('');
      setTab('requests');
      fetchCatalogAndRequests();
    } catch (err: any) {
      alert('Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">IT Service Catalog</h1>
          <p className="text-xs text-slate-500">Self-service fulfillment, hardware allocations, and automated access provisioning.</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('catalog')}
          className={`pb-2 text-xs font-semibold px-2 border-b-2 transition-colors ${
            tab === 'catalog' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Service Catalog ({catalog.length} Available)
        </button>
        <button
          onClick={() => setTab('requests')}
          className={`pb-2 text-xs font-semibold px-2 border-b-2 transition-colors ${
            tab === 'requests' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          My Submissions ({myRequests.length})
        </button>
      </div>

      {tab === 'catalog' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalog.map((item) => (
            <Card key={item.id} className="p-5 flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                  {item.category}
                </span>
                <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-400">Est. Fulfillment: {item.estimatedDays} days</span>
                <Button size="sm" variant="primary" onClick={() => setSelectedItem(item)}>
                  Request <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {myRequests.length === 0 ? (
            <Card className="p-8 text-center text-xs text-slate-400">No requests submitted yet.</Card>
          ) : (
            myRequests.map((req) => (
              <Card key={req.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-blue-600">{req.requestNumber}</span>
                    <Badge variant={req.status === 'APPROVED' ? 'success' : req.status === 'PENDING_APPROVAL' ? 'warning' : 'info'}>
                      {req.status}
                    </Badge>
                  </div>
                  <p className="font-semibold text-slate-800 mt-1">{req.catalogItemName}</p>
                </div>
                <div className="text-right text-slate-400 text-[11px]">
                  Submitted {new Date(req.createdAt).toLocaleDateString()}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Modal to Request Item */}
      {selectedItem && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">Request: {selectedItem.name}</h3>
            <p className="text-xs text-slate-500 mt-1">{selectedItem.description}</p>

            <form onSubmit={handleOrder} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Business Justification / Project Context</label>
                <textarea
                  rows={3}
                  required
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  className="w-full border rounded-lg p-2 text-xs"
                  placeholder="Specify reason for request and manager approval context..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <Button type="button" variant="outline" size="sm" onClick={() => setSelectedItem(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={submitting}>
                  Submit Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

