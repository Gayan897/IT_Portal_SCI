import React, { useState } from 'react';
import { Search, Bell, LogOut, ShieldAlert } from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';
import { useNotificationsStore } from '../../stores/notifications.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { api } from '../../lib/api';
import { useNavigate } from 'react-router-dom';

export function Topbar() {
  const { user, logout } = useAuthStore();
  const unreadCount = useNotificationsStore((s) => s.unreadCount);
  const { setSidebarPanel } = useWorkspaceStore();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [isSearching, setIsSearching] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchTerm.trim()) return;

    try {
      setIsSearching(true);
      const res = await api.get(`/search?q=${encodeURIComponent(searchTerm)}`);
      setSearchResults(res.data);
    } catch (e) {
      // ignore
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between z-20 relative">
      {/* Search Input */}
      <div className="relative w-96">
        <form onSubmit={handleSearch} className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search tickets, assets, KB articles (Press Enter)..."
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-4 py-1.5 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
          />
        </form>

        {/* Global Search Flyout */}
        {searchResults && (
          <div className="absolute top-12 left-0 w-[480px] bg-white rounded-xl shadow-xl border border-slate-200 p-4 z-50 max-h-96 overflow-y-auto space-y-3">
            <div className="flex justify-between items-center pb-2 border-b">
              <span className="text-xs font-bold text-slate-700">Search Results</span>
              <button onClick={() => setSearchResults(null)} className="text-xs text-slate-400 hover:text-slate-600">
                Close
              </button>
            </div>

            {searchResults.tickets?.length > 0 && (
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400">Tickets</span>
                <div className="mt-1 space-y-1">
                  {searchResults.tickets.map((t: any) => (
                    <div
                      key={t.id}
                      onClick={() => {
                        navigate(`/tickets/${t.id}`);
                        setSearchResults(null);
                      }}
                      className="p-2 hover:bg-slate-50 rounded-lg cursor-pointer text-xs flex justify-between"
                    >
                      <span className="font-semibold text-blue-600">{t.ticketNumber}</span>
                      <span className="text-slate-600 truncate max-w-[280px]">{t.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {searchResults.kb?.length > 0 && (
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400">Knowledge Base</span>
                <div className="mt-1 space-y-1">
                  {searchResults.kb.map((k: any) => (
                    <div
                      key={k.id}
                      onClick={() => {
                        navigate('/knowledge-base');
                        setSearchResults(null);
                      }}
                      className="p-2 hover:bg-slate-50 rounded-lg cursor-pointer text-xs flex justify-between"
                    >
                      <span className="font-semibold text-purple-600">{k.articleNumber}</span>
                      <span className="text-slate-600 truncate max-w-[280px]">{k.title}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {searchResults.tickets?.length === 0 && searchResults.kb?.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-4">No results found for "{searchTerm}"</p>
            )}
          </div>
        )}
      </div>

      {/* Right side controls */}
      <div className="flex items-center gap-4">
        {/* Real-time Status Badge */}
        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200/80 rounded-full text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Realtime Live
        </div>

        {/* Notifications Icon */}
        <button
          onClick={() => setSidebarPanel('notifications')}
          className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg relative"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-[10px] font-bold text-white flex items-center justify-center absolute -top-0.5 -right-0.5 ring-2 ring-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {/* User Info & Logout */}
        <div className="flex items-center gap-3 pl-2 border-l border-slate-200">
          <div className="text-right">
            <p className="text-xs font-bold text-slate-800 leading-tight">{user?.displayName}</p>
            <p className="text-[10px] text-slate-400 uppercase font-semibold">{user?.role?.replace('_', ' ')}</p>
          </div>

          <button
            onClick={() => logout()}
            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

