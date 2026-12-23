import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Hexagon,
  ArrowRight,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { sendRmmSessionCheckin } from '../../lib/rmm-session';
import { useAuthStore } from '../../stores/auth.store';
import { useWorkspaceStore } from '../../stores/workspace.store';

function resolvePortalForRole(role?: string): { route: string; tabLabel: string } {
  switch (role) {
    case 'HOD':
      return { route: '/', tabLabel: 'Department Command' };
    case 'IT_MANAGER':
    case 'IT_ASSISTANT':
    case 'SYSTEM_ADMIN':
      return { route: '/', tabLabel: 'Dashboard' };
    case 'EMPLOYEE':
    default:
      return { route: '/', tabLabel: 'Self-Service Desk' };
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const openTab = useWorkspaceStore((s) => s.openTab);

  // Login Form States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Unified Sign-In: automatically route user to their role's portal
  const performLogin = async (targetEmail: string, targetPass: string) => {
    setError(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      const res = await api.post('/auth/login', {
        email: targetEmail.trim(),
        password: targetPass,
      });

      const user = res.data?.user;
      const accessToken = res.data?.accessToken;
      const refreshToken = res.data?.refreshToken;

      if (!user || !accessToken) {
        setError('Authentication failed. Please verify your credentials.');
        setIsLoading(false);
        return;
      }

      login(user, accessToken, refreshToken);
      void sendRmmSessionCheckin();
      const targetPortal = resolvePortalForRole(user.role);
      openTab({
        id: 'dashboard',
        type: 'dashboard',
        label: targetPortal.tabLabel,
      });
      navigate(targetPortal.route, { replace: true });
    } catch (err: any) {
      const serverMsg =
        err?.response?.data?.message || err?.message || 'Invalid email or password';

      if (!err.response || err.code === 'ERR_NETWORK') {
        setError('Unable to reach the server. Please check your connection or contact IT support.');
      } else {
        setError(Array.isArray(serverMsg) ? serverMsg.join(', ') : serverMsg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(email, password);
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center py-6 sm:py-10 px-3 sm:px-6 lg:px-8 font-['Inter',sans-serif] relative overflow-hidden text-slate-100 select-none">
      {/* Crisp Background Image */}
      <div
        className="absolute inset-0 w-full h-full bg-cover bg-center bg-no-repeat transition-all duration-700 pointer-events-none"
        style={{
          backgroundImage: "url('/login-bg.jpg')",
          filter: 'brightness(0.92) contrast(1.04) saturate(1.05)',
        }}
      />

      {/* Refined Corporate Scrim & Vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(135deg, rgba(2, 6, 23, 0.70) 0%, rgba(15, 23, 42, 0.34) 48%, rgba(2, 6, 23, 0.66) 100%)',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/45 pointer-events-none" />

      {/* Subtle Enterprise Grid Texture */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Soft Static Radial Highlight */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 60% 45% at 50% 18%, rgba(59, 130, 246, 0.14) 0%, transparent 70%)',
        }}
      />

      <style>{`
        @keyframes modernCardEntrance {
          0% {
            opacity: 0;
            transform: translateY(20px) scale(0.98);
          }
          100% {
            opacity: 1;
            transform: translateY(0px) scale(1);
          }
        }
        @keyframes borderShimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        .login-card-animated {
          animation: modernCardEntrance 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {/* Sign-In Card */}
      <div className="relative z-10 w-full max-w-[460px] login-card-animated">
        <div
          className="rounded-2xl border border-white/15 shadow-2xl overflow-hidden transition-all duration-300"
          style={{
            background: 'rgba(10, 17, 32, 0.78)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            boxShadow:
              '0 24px 48px -12px rgba(2, 6, 23, 0.72), 0 0 0 1px rgba(255, 255, 255, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
          }}
        >
          {/* Animated top shimmer bar */}
          <div
            className="h-1 w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-500"
            style={{
              backgroundSize: '200% 200%',
              animation: 'borderShimmer 6s ease infinite',
            }}
          />

          <div className="p-5 sm:p-9">
            {/* Header */}
            <div className="text-center mb-6">
              <div
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase mb-3 border backdrop-blur-sm shadow-sm"
                style={{
                  background: 'rgba(59, 130, 246, 0.15)',
                  borderColor: 'rgba(59, 130, 246, 0.35)',
                  color: '#60a5fa',
                }}
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-blue-400" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
                </span>
                <span>Unified ITSM &amp; Service Portal</span>
              </div>

              <div className="flex items-center justify-center gap-2.5 mb-1.5">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-lg bg-gradient-to-br from-blue-500 to-cyan-600 shadow-blue-500/30">
                  <Hexagon className="w-5 h-5" strokeWidth={2.3} />
                </div>
                <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-sm">
                  Steradian Capital
                </h1>
              </div>

              <p className="text-xs text-slate-300 font-medium">
                Enterprise IT Service Desk, HOD Approvals &amp; Management Console
              </p>
            </div>

            {/* Unified Access Notice */}
            <div
              className="mb-5 p-3.5 rounded-2xl border text-xs backdrop-blur-sm"
              style={{
                background: 'rgba(59, 130, 246, 0.12)',
                borderColor: 'rgba(59, 130, 246, 0.35)',
                color: '#dbeafe',
              }}
            >
              <div className="font-bold flex items-center gap-1.5 mb-1 text-xs text-blue-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Single Sign-In Portal</span>
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                Enter your official company email and password. You will be automatically directed to your assigned portal (Service Desk, HOD Portal, or IT Console).
              </p>
            </div>

            {/* Feedback Alerts */}
            {error && (
              <div className="p-3 mb-4 bg-rose-950/70 border border-rose-500/50 rounded-2xl text-xs text-rose-200 font-medium flex items-start gap-2 shadow-sm animate-fadeIn">
                <ShieldAlert className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 mb-4 bg-emerald-950/70 border border-emerald-500/50 rounded-2xl text-xs text-emerald-200 font-medium flex items-start gap-2 shadow-sm animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* SIGN IN FORM */}
            <form className="space-y-4" onSubmit={handleLoginSubmit}>
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Working Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-900/60 border border-white/10 rounded-2xl pl-10 pr-3.5 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:bg-slate-900/90 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/60 transition-all shadow-inner"
                    placeholder="name@steradiancapital.com"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-900/60 border border-white/10 rounded-2xl pl-10 pr-3.5 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:bg-slate-900/90 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/60 transition-all shadow-inner"
                    placeholder="Enter your confidential password"
                  />
                </div>
              </div>

              <Button
                type="submit"
                className="w-full py-2.5 rounded-2xl text-xs font-bold text-white shadow-xl transition-all duration-200 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/30"
                isLoading={isLoading}
              >
                Sign In <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>

            {/* Footer */}
            <div className="mt-6 pt-4 border-t border-white/10 text-center">
              <p className="text-[10px] text-slate-400 leading-relaxed">
                Role-based workspace routing • Employee Desk, HOD Approvals &amp; IT Operations
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
