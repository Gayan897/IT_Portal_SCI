import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Ticket,
  AlertTriangle,
  Flame,
  GitPullRequest,
  ShoppingBag,
  BookOpen,
  BarChart3,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';
import { cn } from '../../lib/utils';

export function Sidebar() {
  const { user } = useAuthStore();
  const isAdminOrManager = user?.role === 'SYSTEM_ADMIN' || user?.role === 'IT_MANAGER';

  const navSections = [
    {
      title: 'OVERVIEW',
      items: [
        { name: 'Dashboard', to: '/', icon: LayoutDashboard },
      ],
    },
    {
      title: 'SERVICE MANAGEMENT',
      items: [
        { name: 'Tickets', to: '/tickets', icon: Ticket },
        { name: 'Incidents', to: '/incidents', icon: Flame },
        { name: 'Problems', to: '/problems', icon: AlertTriangle },
        { name: 'Change Requests', to: '/changes', icon: GitPullRequest },
        { name: 'Service Catalog', to: '/service-requests', icon: ShoppingBag },
      ],
    },
    {
      title: 'RESOURCES',
      items: [
        { name: 'Knowledge Base', to: '/knowledge-base', icon: BookOpen },
      ],
    },
    {
      title: 'ANALYTICS',
      items: [
        { name: 'Reports & SLAs', to: '/reports', icon: BarChart3 },
      ],
    },
  ];

  if (isAdminOrManager) {
    navSections.push({
      title: 'ADMINISTRATION',
      items: [
        { name: 'Settings & SLA', to: '/admin', icon: Settings },
      ],
    });
  }

  return (
    <aside className="w-64 bg-slate-900 flex-shrink-0 flex flex-col border-r border-slate-800 select-none">
      {/* Brand */}
      <div className="h-16 flex items-center px-6 gap-3 border-b border-slate-800">
        <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold shadow-md shadow-blue-500/20">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-bold tracking-tight text-white leading-tight">SCI ITSM</span>
          <span className="text-[10px] uppercase font-semibold tracking-wider text-blue-400">Enterprise Service Desk</span>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
        {navSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <h4 className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {section.title}
            </h4>
            <div className="space-y-0.5 pt-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors',
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60',
                      )
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.name}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* User profile footer */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/40 flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-bold text-xs">
          {user?.firstName?.[0] || 'U'}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-slate-200 truncate">{user?.displayName || 'User'}</p>
          <p className="text-[10px] text-slate-400 truncate">{user?.role?.replace('_', ' ')}</p>
        </div>
      </div>
    </aside>
  );
}

