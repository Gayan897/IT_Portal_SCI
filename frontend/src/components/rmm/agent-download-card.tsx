import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Laptop,
  Monitor,
  Send,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { captureAndUploadScreenSnapshot, getLastRmmDeviceId } from '../../lib/rmm-session';
import { AnyDeskRdcModal, formatDeskId } from './anydesk-rdc-modal';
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

  // User Device Defect / Error Report Modal
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [errorTitle, setErrorTitle] = useState('');
  const [errorCategory, setErrorCategory] = useState('HARDWARE_DEFECT');
  const [errorSeverity, setErrorSeverity] = useState<'WARNING' | 'CRITICAL'>('CRITICAL');
  const [errorMessage, setErrorMessage] = useState('');
  const [reportingError, setReportingError] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [liveSessionId, setLiveSessionId] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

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

  const handleStartLiveSupport = () => {
    const deskId = String(Math.floor(100000000 + Math.random() * 899999999));
    setLiveSessionId(deskId);
    setReportNotice(
      `Live AnyDesk Desk ID ready: ${formatDeskId(deskId)} — share this ID with IT Support.`,
    );
  };

  const handleShareScreenSnapshot = async () => {
    setSharingScreen(true);
    try {
      const res = await captureAndUploadScreenSnapshot();
      setReportNotice(res.message);
      setTimeout(() => setReportNotice(null), 7000);
    } finally {
      setSharingScreen(false);
    }
  };

  const handleSubmitError = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errorMessage.trim()) return;
    try {
      setReportingError(true);
      await api.post('/rmm/report-error', {
        title: errorTitle.trim(),
        category: errorCategory,
        severity: errorSeverity,
        message: errorMessage.trim(),
      });
      setShowErrorModal(false);
      setErrorTitle('');
      setErrorMessage('');
      setReportNotice('IT Admin & Support Team notified immediately about this device issue.');
      setTimeout(() => setReportNotice(null), 6000);
    } catch {
      setReportNotice('Could not send error alert. Please raise a support ticket.');
    } finally {
      setReportingError(false);
    }
  };

  const isDark = theme === 'dark';

  return (
    <>
      <div
        className={cn(
          'rounded-2xl border p-4 sm:p-5 shadow-xs transition-all space-y-3',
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
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-200',
                  )}
                >
                  <Activity className="w-3 h-3" />
                  Auto-Connected On Login (Active)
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
                Endpoint Health Monitor (Auto-Active) &amp; Issue Reporter
              </h3>
              <p
                className={cn(
                  'text-[11px] leading-relaxed max-w-2xl',
                  isDark ? 'text-slate-300' : 'text-slate-600',
                )}
              >
                Your portal login automatically connects your endpoint to IT RMM for live Online/Offline status &amp; hardware asset linking. Installing the Windows agent also adds a silent <strong>SCI RMM hidden taskbar icon (^)</strong> so you can verify live health anytime and enable remote troubleshooting (RDC / Quick Assist).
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

                <button
                  type="button"
                  onClick={handleStartLiveSupport}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs transition-colors"
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Start Live Support (AnyDesk)</span>
                </button>

                <button
                  type="button"
                  disabled={sharingScreen}
                  onClick={handleShareScreenSnapshot}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-60',
                    isDark
                      ? 'bg-sky-950/70 hover:bg-sky-900/70 border-sky-700/60 text-sky-200'
                      : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700',
                  )}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>{sharingScreen ? 'Capturing...' : 'Share Screen to IT'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowErrorModal(true)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-colors',
                    isDark
                      ? 'bg-rose-950/70 hover:bg-rose-900/70 border-rose-700/60 text-rose-200'
                      : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700',
                  )}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Report PC Error / Defect</span>
                </button>
              </>
            )}
          </div>
        </div>

        {reportNotice && (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{reportNotice}</span>
          </div>
        )}
      </div>

      {/* Modal: Quick Report PC Defect / Error to IT Admin */}
      {showErrorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden text-slate-900">
            <div className="px-5 py-4 border-b border-slate-100 bg-rose-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Notify IT Admin of Device Defect / Error
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Sends an immediate alert notification to all IT Administrators.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowErrorModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitError} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Issue Type</label>
                  <select
                    value={errorCategory}
                    onChange={(e) => setErrorCategory(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="HARDWARE_DEFECT">Hardware Defect (Disk/Display/Battery/Port)</option>
                    <option value="SYSTEM_CRASH">OS Crash / Blue Screen / Slow Hang</option>
                    <option value="SOFTWARE_ERROR">Application / Driver Error</option>
                    <option value="NETWORK_ERROR">Network / Wi-Fi / VPN Failure</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Severity</label>
                  <select
                    value={errorSeverity}
                    onChange={(e) => setErrorSeverity(e.target.value as 'CRITICAL' | 'WARNING')}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white"
                  >
                    <option value="CRITICAL">Critical (Urgent / Blocking Work)</option>
                    <option value="WARNING">Warning (Degraded / Error Popup)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Short Error Summary</label>
                <input
                  type="text"
                  value={errorTitle}
                  onChange={(e) => setErrorTitle(e.target.value)}
                  placeholder="e.g. Laptop showing disk error / Blue Screen / App crash"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Error Details *</label>
                <textarea
                  rows={3}
                  required
                  value={errorMessage}
                  onChange={(e) => setErrorMessage(e.target.value)}
                  placeholder="Describe the error message, defect, or what happened on your computer..."
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 resize-y"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowErrorModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportingError}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {reportingError ? 'Notifying Admin...' : 'Notify IT Admin Now'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {liveSessionId && (
        <AnyDeskRdcModal
          sessionId={liveSessionId}
          role="host"
          localName={user?.displayName || user?.email || 'Employee'}
          remoteLabel="IT Support"
          deviceId={getLastRmmDeviceId() || undefined}
          onClose={() => setLiveSessionId(null)}
        />
      )}
    </>
  );
}
