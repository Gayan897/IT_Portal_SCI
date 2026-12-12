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
  Award,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuthStore();

  // Port / Portal awareness:
  // Port 5173: Employee Self-Service Desk
  // Port 5174: IT Management & Admin Console
  // Port 5175: Head of Department (HOD) Portal
  const portalMode = import.meta.env.VITE_PORTAL_MODE;
  const queryPortal = new URLSearchParams(window.location.search).get('portal');
  const hostname = window.location.hostname.toLowerCase();
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
  const isLocalPortMode = isLocalHost && ['5173', '5174', '5175'].includes(window.location.port);

  const isPort5174 =
    window.location.port === '5174' ||
    portalMode === '5174' ||
    queryPortal === '5174' ||
    (!isLocalHost && (hostname.includes('sci-itsm-admin') || hostname.includes('frontend-admin')));
  const isPort5175 =
    window.location.port === '5175' ||
    portalMode === '5175' ||
    queryPortal === '5175' ||
    (!isLocalHost && (hostname.includes('sci-itsm-hod') || hostname.includes('frontend-hod')));

  const deskPortalUrl =
    import.meta.env.VITE_DESK_URL ||
    (isLocalPortMode ? 'http://localhost:5173' : '/login');
  const adminPortalUrl =
    import.meta.env.VITE_ADMIN_URL ||
    (isLocalPortMode ? 'http://localhost:5174' : '/login?portal=5174');
  const hodPortalUrl =
    import.meta.env.VITE_HOD_URL ||
    (isLocalPortMode ? 'http://localhost:5175' : '/login?portal=5175');

  // Login Form States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Perform Login with strict Port-Based Role Boundaries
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

      // Enforce Portal Restrictions
      if (isPort5175) {
        // HOD Portal is exclusively for Head of Department (HOD) (or System Admin / IT Manager supervision)
        if (
          user.role !== 'HOD' &&
          user.role !== 'SYSTEM_ADMIN' &&
          user.role !== 'IT_MANAGER'
        ) {
          setError(
            'Access Denied: This portal is exclusively for Department Heads (HOD). Regular employees must sign in via the Employee Portal (Port 5173).',
          );
          setIsLoading(false);
          return;
        }
      } else if (isPort5174) {
        // Management & Admin Console is for IT Staff (IT Manager & IT Assistant) and System Admin
        if (
          user.role !== 'SYSTEM_ADMIN' &&
          user.role !== 'IT_MANAGER' &&
          user.role !== 'IT_ASSISTANT'
        ) {
          setError(
            'Access Denied: This console is reserved for IT Staff (IT Manager & IT Assistant) and Administration. Department Heads must sign in via the HOD Portal (Port 5175), and Employees via Port 5173.',
          );
          setIsLoading(false);
          return;
        }
      } else {
        // Employee Portal (5173) is exclusively for regular Employees
        if (user.role === 'HOD') {
          setError(
            'Access Denied: Head of Department (HOD) accounts must sign in via the dedicated HOD Portal (Port 5175).',
          );
          setIsLoading(false);
          return;
        }
        if (
          user.role === 'SYSTEM_ADMIN' ||
          user.role === 'IT_MANAGER' ||
          user.role === 'IT_ASSISTANT'
        ) {
          setError(
            'Access Denied: IT Staff accounts (IT Manager, IT Assistant, Administrator) must sign in via the dedicated IT Management Console (Port 5174).',
          );
          setIsLoading(false);
          return;
        }
      }

      login(user, accessToken, refreshToken);
      navigate('/');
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
      {/* ── 1. ULTRA-CRISP LOW-BLUR BACKGROUND (Subtle 1.5px blur: photos stay sharp and recognizable) ── */}
      <div
        className="absolute inset-0 w-full h-full bg-cover bg-center bg-no-repeat transition-all duration-700 pointer-events-none"
        style={{
          backgroundImage: "url('/login-bg.jpg')",
          filter: 'blur(1.5px)',
          transform: 'scale(1.02)',
        }}
      />

      {/* ── 2. ELEGANT DARK GLASS OVERLAY (Clear vignette so photos remain clearly visible) ── */}
      <div className="absolute inset-0 bg-slate-950/45 backdrop-contrast-[1.05] pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-slate-950/70 pointer-events-none" />

      {/* ── 3. AMBIENT GLOW MESH ORBS (Port-themed) ── */}
      <div
        className={`absolute -top-32 -left-32 w-96 h-96 rounded-full blur-[110px] pointer-events-none opacity-40 animate-pulse ${
          isPort5175
            ? 'bg-amber-500/40'
            : isPort5174
            ? 'bg-purple-600/40'
            : 'bg-blue-600/40'
        }`}
      />
      <div
        className={`absolute -bottom-32 -right-32 w-96 h-96 rounded-full blur-[110px] pointer-events-none opacity-30 animate-pulse ${
          isPort5175
            ? 'bg-yellow-500/30'
            : isPort5174
            ? 'bg-indigo-600/30'
            : 'bg-cyan-500/30'
        }`}
        style={{ animationDelay: '2s' }}
      />

      {/* ── CSS KEYFRAMES & ANIMATIONS ── */}
      <style>{`
        @keyframes modernCardEntrance {
          0% {
            opacity: 0;
            transform: translateY(28px) scale(0.96);
          }
          100% {
            opacity: 1;
            transform: translateY(0px) scale(1);
          }
        }
        @keyframes floatSubtle {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-5px);
          }
        }
        @keyframes borderShimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        .login-card-animated {
          animation: modernCardEntrance 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards, floatSubtle 6s ease-in-out infinite 0.75s;
        }
      `}</style>

      {/* ── 4. MODERN TRANSPARENT GLASS CARD ── */}
      <div className="relative z-10 w-full max-w-[480px] login-card-animated">
        <div
          className="rounded-3xl border border-white/20 shadow-2xl overflow-hidden transition-all duration-300"
          style={{
            background: 'rgba(11, 18, 33, 0.62)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow:
              isPort5175
                ? '0 25px 50px -12px rgba(0,0,0,0.7), 0 0 35px -5px rgba(245,158,11,0.25), inset 0 1px 0 rgba(255,255,255,0.18)'
                : isPort5174
                ? '0 25px 50px -12px rgba(0,0,0,0.7), 0 0 35px -5px rgba(168,85,247,0.25), inset 0 1px 0 rgba(255,255,255,0.18)'
                : '0 25px 50px -12px rgba(0,0,0,0.7), 0 0 35px -5px rgba(59,130,246,0.25), inset 0 1px 0 rgba(255,255,255,0.18)',
          }}
        >
          {/* Animated top shimmer bar */}
          <div
            className={`h-1.5 w-full bg-gradient-to-r ${
              isPort5175
                ? 'from-amber-400 via-yellow-300 to-amber-500'
                : isPort5174
                ? 'from-purple-500 via-indigo-400 to-purple-600'
                : 'from-blue-500 via-cyan-400 to-blue-600'
            }`}
            style={{
              backgroundSize: '200% 200%',
              animation: 'borderShimmer 4s ease infinite',
            }}
          />

          <div className="p-5 sm:p-9">
            {/* Header / Brand & Port Pill */}
            <div className="text-center mb-6">
              {/* Badge */}
              <div
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase mb-3 border backdrop-blur-md shadow-sm transition-all"
                style={{
                  background: isPort5175
                    ? 'rgba(245, 158, 11, 0.15)'
                    : isPort5174
                    ? 'rgba(168, 85, 247, 0.15)'
                    : 'rgba(59, 130, 246, 0.15)',
                  borderColor: isPort5175
                    ? 'rgba(245, 158, 11, 0.35)'
                    : isPort5174
                    ? 'rgba(168, 85, 247, 0.35)'
                    : 'rgba(59, 130, 246, 0.35)',
                  color: isPort5175
                    ? '#fbbf24'
                    : isPort5174
                    ? '#c084fc'
                    : '#60a5fa',
                }}
              >
                <span className="relative flex h-2 w-2">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      isPort5175 ? 'bg-amber-400' : isPort5174 ? 'bg-purple-400' : 'bg-blue-400'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      isPort5175 ? 'bg-amber-500' : isPort5174 ? 'bg-purple-500' : 'bg-blue-500'
                    }`}
                  />
                </span>
                <span>
                  {isPort5175
                    ? 'Port 5175 • HOD Executive Portal'
                    : isPort5174
                    ? 'Port 5174 • IT Management Console'
                    : 'Port 5173 • Employee Service Desk'}
                </span>
              </div>

              {/* Icon & Title */}
              <div className="flex items-center justify-center gap-2.5 mb-1.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-lg ${
                    isPort5175
                      ? 'bg-gradient-to-br from-amber-400 to-yellow-600 shadow-amber-500/30'
                      : isPort5174
                      ? 'bg-gradient-to-br from-purple-500 to-indigo-600 shadow-purple-500/30'
                      : 'bg-gradient-to-br from-blue-500 to-cyan-600 shadow-blue-500/30'
                  }`}
                >
                  {isPort5175 ? (
                    <Award className="w-5 h-5" strokeWidth={2.3} />
                  ) : isPort5174 ? (
                    <ShieldCheck className="w-5 h-5" strokeWidth={2.3} />
                  ) : (
                    <Hexagon className="w-5 h-5" strokeWidth={2.3} />
                  )}
                </div>
                <h1 className="text-2xl font-black tracking-tight text-white drop-shadow-sm">
                  Steradian Capital
                </h1>
              </div>

              <p className="text-xs text-slate-300 font-medium">
                {isPort5175
                  ? 'Head of Department Asset Monitoring & Request Approvals'
                  : isPort5174
                  ? 'IT Management, Provisioning & Technical Governance'
                  : 'Enterprise IT Service Desk & Requisition Portal'}
              </p>
            </div>

            {/* Corporate Provisioning / Security Notice */}
            <div
              className="mb-5 p-3.5 rounded-2xl border text-xs backdrop-blur-md"
              style={{
                background: isPort5175
                  ? 'rgba(245, 158, 11, 0.12)'
                  : isPort5174
                  ? 'rgba(168, 85, 247, 0.12)'
                  : 'rgba(59, 130, 246, 0.12)',
                borderColor: isPort5175
                  ? 'rgba(245, 158, 11, 0.35)'
                  : isPort5174
                  ? 'rgba(168, 85, 247, 0.35)'
                  : 'rgba(59, 130, 246, 0.35)',
                color: isPort5175
                  ? '#fef3c7'
                  : isPort5174
                  ? '#f3e8ff'
                  : '#dbeafe',
              }}
            >
              <div
                className="font-bold flex items-center gap-1.5 mb-1 text-xs"
                style={{
                  color: isPort5175 ? '#fbbf24' : isPort5174 ? '#c084fc' : '#60a5fa',
                }}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isPort5175
                    ? 'Provisioned HOD Access'
                    : isPort5174
                    ? 'Authorized IT Staff Console'
                    : 'Managed User Account Access'}
                </span>
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {isPort5175
                  ? 'HOD accounts are created by the IT Manager. Enter your company email and the secure temporary password dispatched to your inbox.'
                  : isPort5174
                  ? 'IT Staff and Administrator accounts are provisioned by System Administration. Enter your authorized credentials.'
                  : 'User accounts and login credentials are provided by the IT Administrator and dispatched directly to your official working email.'}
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
                    placeholder={
                      isPort5175
                        ? 'hod.department@company.com'
                        : isPort5174
                        ? 'int.it@steradiancapital.com'
                        : 'employee@steradiancapital.com'
                    }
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
                className={`w-full py-2.5 rounded-2xl text-xs font-bold text-white shadow-xl transition-all duration-200 ${
                  isPort5175
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-600 hover:to-yellow-700 shadow-amber-500/30'
                    : isPort5174
                    ? 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 shadow-purple-600/30'
                    : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/30'
                }`}
                isLoading={isLoading}
              >
                Sign In to {isPort5175 ? 'HOD Portal' : isPort5174 ? 'IT Console' : 'Service Desk'}{' '}
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>

            {/* Footer & Portal Switcher Links */}
            <div className="mt-6 pt-4 border-t border-white/10 text-center space-y-3">
              <p className="text-[10px] text-slate-400 leading-relaxed">
                {isPort5175
                  ? 'HOD Executive Portal • Confidential sandbox with strict department data isolation.'
                  : isPort5174
                  ? 'IT Management & Console • Restricted to IT Staff & System Administration.'
                  : 'Employee Helpdesk • Requisitions, Incident Ticketing & Support.'}
              </p>

              {/* Modern Glass Navigation Pills */}
              <div className="inline-flex flex-wrap justify-center items-center gap-1.5 p-1 rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-md text-[11px]">
                <a
                  href={deskPortalUrl}
                  className={`px-2.5 py-1 rounded-xl transition-all font-medium ${
                    !isPort5174 && !isPort5175
                      ? 'bg-blue-600/80 text-white font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Desk :5173
                </a>
                <a
                  href={adminPortalUrl}
                  className={`px-2.5 py-1 rounded-xl transition-all font-medium ${
                    isPort5174
                      ? 'bg-purple-600/80 text-white font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  IT :5174
                </a>
                <a
                  href={hodPortalUrl}
                  className={`px-2.5 py-1 rounded-xl transition-all font-medium ${
                    isPort5175
                      ? 'bg-amber-600/80 text-white font-bold shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  HOD :5175
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
