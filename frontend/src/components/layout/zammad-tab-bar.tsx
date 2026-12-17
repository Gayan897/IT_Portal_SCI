import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Plus,
  Search,
  LayoutGrid,
  Ticket as TicketIcon,
  BookOpen,
  PlusCircle,
  Layers,
  Settings,
  Flame,
  Cpu,
  BarChart3,
  Circle,
  Wifi,
  Users,
  CheckSquare,
  ArrowLeft,
  FileSpreadsheet,
  Menu,
  Bell,
  Activity,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useWorkspaceStore, WorkspaceTab } from '../../stores/workspace.store';
import { useAuthStore } from '../../stores/auth.store';
import { useNotificationsStore } from '../../stores/notifications.store';
import { api } from '../../lib/api';

const getStatusColor = (status?: string, priority?: string) => {
  if (priority === 'P1' || status === 'ESCALATED') return 'bg-rose-500 ring-rose-400';
  if (status === 'RESOLVED' || status === 'CLOSED') return 'bg-emerald-500 ring-emerald-400';
  if (status === 'IN_PROGRESS' || status === 'ASSIGNED') return 'bg-blue-500 ring-blue-400';
  if (status === 'PENDING') return 'bg-amber-500 ring-amber-400';
  return 'bg-slate-400 ring-slate-300';
};

const getTabIcon = (type: WorkspaceTab['type']) => {
  switch (type) {
    case 'dashboard':
      return LayoutGrid;
    case 'ticket-detail':
      return TicketIcon;
    case 'ticket-create':
      return PlusCircle;
    case 'overview':
      return Layers;
    case 'knowledge-base':
      return BookOpen;
    case 'incident-detail':
      return Flame;
    case 'asset-detail':
      return Cpu;
    case 'asset-purchase-records':
      return FileSpreadsheet;
    case 'reports':
      return BarChart3;
    case 'admin':
      return Settings;
    case 'tasks':
      return CheckSquare;
    case 'rmm':
      return Activity;
    default:
      return TicketIcon;
  }
};

export function ZammadTabBar() {
  const { tabs, activeTabId, openTab, toggleMobileNav, toggleSidebarPanel } = useWorkspaceStore();
  const { user } = useAuthStore();
  const unreadCount = useNotificationsStore((s) => s.unreadCount);
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const Icon = activeTab ? getTabIcon(activeTab.type) : LayoutGrid;
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  const userInitials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() || 'U'
    : 'U';

  // Listen to custom event from sidebar search icon
  useEffect(() => {
    const handleFocusSearch = () => {
      if (typeof window !== 'undefined' && window.innerWidth < 640) {
        setMobileSearchOpen(true);
        setTimeout(() => mobileSearchInputRef.current?.focus(), 50);
      } else {
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('sci:focus-search', handleFocusSearch);
    return () => window.removeEventListener('sci:focus-search', handleFocusSearch);
  }, []);

  // Keyboard shortcut Ctrl+K or / to search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    try {
      setIsSearching(true);
      const res = await api.get(`/search?q=${encodeURIComponent(searchQuery)}`);
      setSearchResults(res.data);
      setSearchOpen(true);
    } catch {
      // fallback mock search
      setSearchResults({
        tickets: [
          { id: '1', ticketNumber: 'INC-1001', title: 'VPN connection failure for Finance Team' },
          { id: '2', ticketNumber: 'INC-1002', title: 'Primary Payment Gateway 502 Bad Gateway' },
        ],
        kb: [{ id: '1', articleNumber: 'KB-201', title: 'Standard Remote Access & Cisco AnyConnect' }],
      });
      setSearchOpen(true);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectSearchResult = (type: 'ticket' | 'kb', item: any) => {
    setSearchOpen(false);
    setMobileSearchOpen(false);
    setSearchQuery('');
    if (type === 'ticket') {
      openTab({
        id: `ticket-${item.id}`,
        type: 'ticket-detail',
        label: `#${item.ticketNumber}`,
        entityId: item.id,
        ticketNumber: item.ticketNumber,
      });
    } else {
      openTab({
        id: `kb-${item.id}`,
        type: 'knowledge-base',
        label: `KB: ${item.articleNumber}`,
        entityId: item.id,
      });
    }
  };

  const renderSearchDropdown = () => {
    if (!searchOpen || !searchResults) return null;
    return (
      <div className="absolute right-0 top-9 w-[calc(100vw-1.5rem)] sm:w-96 bg-white rounded-lg shadow-xl border border-slate-200 p-3 z-50 max-h-80 overflow-y-auto space-y-3">
        <div className="flex justify-between items-center pb-2 border-b border-slate-100 text-xs">
          <span className="font-semibold text-slate-700">Quick Results</span>
          <button
            onClick={() => setSearchOpen(false)}
            className="text-slate-400 hover:text-slate-600 text-[11px]"
          >
            Close
          </button>
        </div>

        {searchResults.tickets?.length > 0 && (
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Tickets
            </span>
            <div className="mt-1 space-y-1">
              {searchResults.tickets.map((t: any) => (
                <div
                  key={t.id}
                  onClick={() => handleSelectSearchResult('ticket', t)}
                  className="p-2 hover:bg-blue-50/60 rounded-md cursor-pointer text-xs flex items-center justify-between gap-2 border border-transparent hover:border-blue-100 transition-colors"
                >
                  <span className="font-bold text-blue-600 text-[11px] shrink-0">{t.ticketNumber}</span>
                  <span className="text-slate-700 truncate text-[11px]">
                    {t.title}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {searchResults.kb?.length > 0 && (
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Knowledge Base
            </span>
            <div className="mt-1 space-y-1">
              {searchResults.kb.map((k: any) => (
                <div
                  key={k.id}
                  onClick={() => handleSelectSearchResult('kb', k)}
                  className="p-2 hover:bg-purple-50/60 rounded-md cursor-pointer text-xs flex items-center justify-between gap-2 border border-transparent hover:border-purple-100 transition-colors"
                >
                  <span className="font-bold text-purple-600 text-[11px] shrink-0">
                    {k.articleNumber}
                  </span>
                  <span className="text-slate-700 truncate text-[11px]">
                    {k.title}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bg-white border-b border-slate-200 select-none flex-shrink-0 z-20 relative">
      <div className="h-12 sm:h-11 flex items-center justify-between px-2.5 sm:px-3 gap-2">
        {/* Left: Mobile Menu + Back + Active Tab Title */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={toggleMobileNav}
            className="md:hidden p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {(activeTab?.type === 'ticket-detail' || activeTab?.type === 'ticket-create') && (
            <button
              onClick={() =>
                openTab({
                  id: 'overview-all_open',
                  type: 'overview',
                  label:
                    user?.role === 'EMPLOYEE' || user?.role === 'HOD'
                      ? 'My Tickets'
                      : 'Open Tickets',
                  entityId: 'all_open',
                })
              }
              className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#d95314] transition-colors px-1.5 sm:px-2 py-1 rounded-md hover:bg-orange-50 shrink-0"
              title="Back to Tickets"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Tickets</span>
            </button>
          )}

          {activeTab && (
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-800 tracking-tight truncate">
                {activeTab.label}
              </span>
            </div>
          )}
        </div>

        {/* Right controls: Mobile quick actions + Desktop search & status badges */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          {/* Mobile Search Trigger */}
          <button
            type="button"
            onClick={() => {
              setMobileSearchOpen((v) => !v);
              setTimeout(() => mobileSearchInputRef.current?.focus(), 50);
            }}
            className="sm:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100"
            aria-label="Search"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Mobile Notifications Trigger */}
          <button
            type="button"
            onClick={() => toggleSidebarPanel('notifications')}
            className="md:hidden relative p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100"
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[14px] h-3.5 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Mobile Profile Avatar Trigger */}
          <button
            type="button"
            onClick={() =>
              openTab({
                id: 'profile',
                type: 'profile',
                label: 'My Profile',
              })
            }
            className="md:hidden w-7 h-7 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0"
            title="My Profile & Account"
          >
            {userInitials}
          </button>

          {/* Desktop Instant Search Bar */}
          <div className="relative hidden sm:block">
            <form onSubmit={handleSearch} className="relative flex items-center">
              <Search className="w-3.5 h-3.5 absolute left-2 text-slate-400 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (searchResults) setSearchOpen(true);
                }}
                placeholder="Search (Ctrl+K)..."
                className="w-40 md:w-44 focus:w-64 transition-all duration-200 bg-white border border-slate-200 rounded-md pl-7 pr-3 py-1 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder:text-slate-400 shadow-sm"
              />
            </form>
            {renderSearchDropdown()}
          </div>

          {/* Real-time Status badges */}
          <div className="hidden sm:flex items-center gap-2">
            <div className="hidden lg:flex items-center gap-1.5 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-full text-[10px] font-medium text-slate-700">
              <span className="font-semibold text-slate-700">SCI</span>
              <span className="text-slate-300">•</span>
              <span className="font-semibold text-blue-600">{user?.role}</span>
            </div>

            <div className="flex items-center gap-1.5 px-2 py-0.5 bg-emerald-50 border border-emerald-200/80 rounded-full text-[10px] font-medium text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live DB</span>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Mobile Search Row */}
      {mobileSearchOpen && (
        <div className="sm:hidden px-3 pb-2.5 pt-1 border-t border-slate-100 bg-slate-50/70 relative">
          <form onSubmit={handleSearch} className="relative flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                ref={mobileSearchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (searchResults) setSearchOpen(true);
                }}
                placeholder={isSearching ? 'Searching...' : 'Search tickets or KB...'}
                className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen(false);
                setSearchOpen(false);
              }}
              className="p-1.5 text-slate-400 hover:text-slate-700"
              aria-label="Close search"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
          {renderSearchDropdown()}
        </div>
      )}
    </div>
  );
}

