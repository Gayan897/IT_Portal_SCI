import { create } from 'zustand';

export interface WorkspaceTab {
  id: string;
  type: 'ticket-detail' | 'ticket-create' | 'dashboard' | 'overview' | 'knowledge-base' | 'asset-detail' | 'asset-purchase-records' | 'asset-request' | 'incident-detail' | 'admin' | 'settings' | 'reports' | 'tasks' | 'hod-asset-requests' | 'hod-assets' | 'staff-directory' | 'my-assets' | 'it-assets' | 'hr-onboarding' | 'profile' | 'rmm';
  label: string;
  icon?: string;
  entityId?: string;
  ticketNumber?: string;
  dirty?: boolean;
  // For ticket tabs, store last-seen status for color badge
  status?: string;
  priority?: string;
  requestData?: any;
}

interface WorkspaceState {
  tabs: WorkspaceTab[];
  activeTabId: string | null;

  // Secondary sidebar panel state
  sidebarPanel: 'overviews' | 'notifications' | 'recent' | null;
  mobileNavOpen: boolean;

  // Actions
  openTab: (tab: Omit<WorkspaceTab, 'id'> & { id?: string }) => void;
  closeTab: (tabId: string) => void;
  setActiveTab: (tabId: string) => void;
  updateTab: (tabId: string, updates: Partial<WorkspaceTab>) => void;
  setSidebarPanel: (panel: 'overviews' | 'notifications' | 'recent' | null) => void;
  toggleSidebarPanel: (panel: 'overviews' | 'notifications' | 'recent') => void;
  setMobileNavOpen: (open: boolean) => void;
  toggleMobileNav: () => void;
  closeAllTabs: () => void;
  closeOtherTabs: (keepTabId: string) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  tabs: [],
  activeTabId: null,
  sidebarPanel: null,
  mobileNavOpen: false,

  openTab: (tabData) => {
    const tabId = tabData.id || `${tabData.type}-${tabData.entityId || Date.now()}`;
    const newTab: WorkspaceTab = { ...tabData, id: tabId };
    set({ tabs: [newTab], activeTabId: tabId, mobileNavOpen: false });
  },

  closeTab: (tabId) => {
    const { tabs, activeTabId } = get();
    const idx = tabs.findIndex(t => t.id === tabId);
    const newTabs = tabs.filter(t => t.id !== tabId);

    let newActiveId = activeTabId;
    if (activeTabId === tabId) {
      // Activate the next tab, or the previous, or null
      if (newTabs.length > 0) {
        newActiveId = newTabs[Math.min(idx, newTabs.length - 1)]?.id || null;
      } else {
        newActiveId = null;
      }
    }

    set({ tabs: newTabs, activeTabId: newActiveId });
  },

  setActiveTab: (tabId) => set({ activeTabId: tabId }),

  updateTab: (tabId, updates) => {
    const { tabs } = get();
    set({ tabs: tabs.map(t => t.id === tabId ? { ...t, ...updates } : t) });
  },

  setSidebarPanel: (panel) => set({ sidebarPanel: panel }),

  toggleSidebarPanel: (panel) => {
    const { sidebarPanel } = get();
    set({ sidebarPanel: sidebarPanel === panel ? null : panel, mobileNavOpen: false });
  },

  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),

  toggleMobileNav: () => set((state) => ({ mobileNavOpen: !state.mobileNavOpen })),

  closeAllTabs: () => set({ tabs: [], activeTabId: null }),

  closeOtherTabs: (keepTabId) => {
    const { tabs } = get();
    set({ tabs: tabs.filter(t => t.id === keepTabId), activeTabId: keepTabId });
  },
}));
