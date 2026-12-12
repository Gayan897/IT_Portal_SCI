import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Plus, CheckCircle2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { api } from '../../lib/api';
import { Problem } from '../../types';

export function ProblemsPage() {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [knownErrors, setKnownErrors] = useState<any[]>([]);
  const [tab, setTab] = useState<'problems' | 'kedb'>('problems');

  useEffect(() => {
    api.get('/problems').then((res) => {
      if (res.data) setProblems(res.data);
    });
    api.get('/problems/known-errors').then((res) => {
      if (res.data) setKnownErrors(res.data);
    });
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Problem Management & KEDB</h1>
          <p className="text-xs text-slate-500">Root-cause investigation, permanent resolutions, and Known Error Database.</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('problems')}
          className={`pb-2 text-xs font-semibold px-2 border-b-2 transition-colors ${
            tab === 'problems' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Active Problem Investigations ({problems.length})
        </button>
        <button
          onClick={() => setTab('kedb')}
          className={`pb-2 text-xs font-semibold px-2 border-b-2 transition-colors ${
            tab === 'kedb' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Known Errors Database ({knownErrors.length})
        </button>
      </div>

      {tab === 'problems' ? (
        <div className="grid grid-cols-1 gap-4">
          {problems.length === 0 ? (
            <Card className="p-8 text-center text-xs text-slate-400">No active root cause investigations logged.</Card>
          ) : (
            problems.map((p) => (
              <Card key={p.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-600">{p.problemNumber}</span>
                    <Badge variant="warning">{p.status}</Badge>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{p.title}</h3>
                  <p className="text-xs text-slate-600">{p.description}</p>

                  {p.rootCause && (
                    <div className="p-3 bg-slate-50 border rounded-lg text-xs space-y-1">
                      <span className="font-bold text-slate-700 block">Identified Root Cause:</span>
                      <p className="text-slate-600">{p.rootCause}</p>
                    </div>
                  )}

                  {p.workaround && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs space-y-1">
                      <span className="font-bold text-emerald-800 block">Validated Workaround:</span>
                      <p className="text-emerald-700">{p.workaround}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {knownErrors.length === 0 ? (
            <Card className="col-span-2 p-8 text-center text-xs text-slate-400">No published known error records.</Card>
          ) : (
            knownErrors.map((ke) => (
              <Card key={ke.id} className="p-5 space-y-2">
                <span className="text-[10px] font-bold uppercase text-purple-600 tracking-wider">KEDB Record</span>
                <h4 className="text-sm font-bold text-slate-800">{ke.title}</h4>
                <p className="text-xs text-slate-600">{ke.description}</p>
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg text-xs text-amber-900">
                  <p className="font-semibold mb-1">Standard Workaround:</p>
                  <p>{ke.workaround}</p>
                </div>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}

