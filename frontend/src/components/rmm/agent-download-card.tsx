import React, { useEffect, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Download,
  Laptop,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { cn } from '../../lib/utils';

interface SelfServiceInstallerInfo {
  ownerName: string;
  ownerEmail: string;
  ownerRole: string;
  company: string;
  department: string;
  ps1DownloadUrl: string;
  batDownloadUrl: string;
  oneLineInstallCmd: string;
}

export function AgentDownloadCard({
  theme = 'light',
  className,
}: {
  theme?: 'light' | 'dark';
  className?: string;
}) {
  const { user } = useAuthStore();
  const [info, setInfo] = useState<SelfServiceInstallerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoading(true);
        const res = await api.get('/rmm/my-agent-installer');
        if (active && res.data) {
          setInfo(res.data);
        }
      } catch {
        // Ignore if user session is transitioning
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user?.id, user?.company, user?.departmentName]);

  const handleCopyCommand = () => {
    if (!info?.oneLineInstallCmd) return;
    navigator.clipboard.writeText(info.oneLineInstallCmd);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  const isDark = theme === 'dark';

  return (
    <div
      className={cn(
        'rounded-2xl border p-4 sm:p-5 shadow-xs transition-all',
        isDark
          ? 'bg-gradient-to-r from-slate-900 via-slate-900 to-orange-950/50 border-slate-800 text-white'
          : 'bg-gradient-to-r from-orange-50/70 via-white to-slate-50 border-orange-200 text-slate-900',
        className,
      )}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={cn(
              'w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border',
              isDark
                ? 'bg-[#F26522]/20 border-[#F26522]/40 text-orange-400'
                : 'bg-[#F26522] border-orange-500 text-white shadow-xs',
            )}
          >
            <Laptop className="w-5 h-5" />
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border',
                  isDark
                    ? 'bg-orange-500/15 text-orange-300 border-orange-500/30'
                    : 'bg-orange-100 text-[#d95314] border-orange-200',
                )}
              >
                <Activity className="w-3 h-3" />
                IT Monitoring Agent • Windows PC / Laptop
              </span>
              {info && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                    isDark
                      ? 'bg-slate-800 text-slate-300 border-slate-700'
                      : 'bg-slate-100 text-slate-700 border-slate-200',
                  )}
                >
                  <ShieldCheck className="w-3 h-3 text-emerald-500" />
                  Pre-tagged: {info.ownerName || user?.displayName} ({info.ownerRole || user?.role}) • {info.company}
                  {info.department ? ` • ${info.department}` : ''}
                </span>
              )}
            </div>

            <h3
              className={cn(
                'text-sm sm:text-base font-bold',
                isDark ? 'text-white' : 'text-slate-900',
              )}
            >
              Download &amp; Install SCI Endpoint Health Agent on Your Computer
            </h3>
            <p
              className={cn(
                'text-[11px] leading-relaxed max-w-2xl',
                isDark ? 'text-slate-300' : 'text-slate-600',
              )}
            >
              Helps IT Support monitor your laptop/PC disk health, hardware specs, and installed software so low-disk or performance issues are fixed proactively. Download and double-click the <strong>.bat installer</strong> (run as Administrator if prompted).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {loading || !info ? (
            <span
              className={cn(
                'text-xs font-medium px-3 py-2 rounded-xl border',
                isDark
                  ? 'border-slate-700 text-slate-400'
                  : 'border-slate-200 text-slate-500',
              )}
            >
              Preparing installer...
            </span>
          ) : (
            <>
              <a
                href={info.batDownloadUrl}
                download="Install-SCI-RMM-Agent.bat"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#F26522] hover:bg-[#d95314] text-white text-xs font-bold shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Agent (.bat)</span>
              </a>

              <a
                href={info.ps1DownloadUrl}
                download="Install-SCI-RMM-Agent.ps1"
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors',
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700',
                )}
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>.ps1 Script</span>
              </a>

              <button
                type="button"
                onClick={handleCopyCommand}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors',
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700',
                )}
              >
                {copiedCmd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copied Cmd</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy PowerShell Cmd</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
