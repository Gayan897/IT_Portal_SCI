import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  UserCheck,
  Send,
  Lock,
  AlertTriangle,
  CheckCircle,
  RotateCcw,
  Sparkles,
  Mail,
  Phone,
  User,
  Building,
  Check,
  Paperclip,
  Zap,
  ExternalLink,
  Image as ImageIcon,
  Edit3,
  X,
  Copy,
  PanelRight,
  Maximize2,
  Calendar,
  Tag,
  Laptop,
  Monitor,
  HardDrive,
  ArrowUpDown,
  History,
  Plus,
  Timer,
  Users,
} from 'lucide-react';
import { Button } from '../ui/button';
import { StatusBadge } from '../ui/status-badge';
import { PriorityBadge } from '../ui/priority-badge';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { formatTimeAgo, cn } from '../../lib/utils';
import { Ticket, TicketPriority, TicketStatus } from '../../types';
import staticAssetsInventory from '../../data/it-assets-inventory.json';

export const DEFAULT_IT_CATEGORIES = [
  { id: 'cat-hw', name: 'Hardware' },
  { id: 'cat-sw', name: 'Software' },
  { id: 'cat-net', name: 'Network / VPN' },
  { id: 'cat-email', name: 'Email / M365' },
  { id: 'cat-access', name: 'Access & Accounts' },
  { id: 'cat-printer', name: 'Printers & Peripherals' },
  { id: 'cat-general', name: 'General Support' },
];

interface SpiceworksTicketWorkspaceProps {
  ticketId: string;
  agents?: any[];
  categories?: any[];
  isFullPage?: boolean;
  onTicketUpdated?: (updatedTicket: Ticket) => void;
  onOpenFullTab?: (ticket: Ticket) => void;
}

export function SpiceworksTicketWorkspace({
  ticketId,
  agents: propAgents,
  categories: propCategories,
  isFullPage = false,
  onTicketUpdated,
  onOpenFullTab,
}: SpiceworksTicketWorkspaceProps) {
  const { user } = useAuthStore();
  const { updateTab, openTab } = useWorkspaceStore();

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingField, setSavingField] = useState<string | null>(null);

  // Inline title edit
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Composer state
  const [composerMode, setComposerMode] = useState<'email' | 'note' | 'time'>('email');
  const [commentText, setCommentText] = useState('');
  const [timeMinutesDraft, setTimeMinutesDraft] = useState('15');
  const [nextStatus, setNextStatus] = useState<TicketStatus | ''>('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [replyFiles, setReplyFiles] = useState<{ file: File; preview: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showMacros, setShowMacros] = useState(false);

  // Workspace organization tabs: keep conversation/reply clean and isolate heavy audit activity
  const [centerTab, setCenterTab] = useState<'conversation' | 'activity'>('conversation');
  const [composerOpen, setComposerOpen] = useState(false);

  // Feed display toggles (Spiceworks style)
  const [feedSort, setFeedSort] = useState<'newest' | 'oldest'>('newest');
  const [showSidebar, setShowSidebar] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );

  // Reference lists
  const [agents, setAgents] = useState<any[]>(propAgents || []);
  const [categories, setCategories] = useState<any[]>(
    propCategories && propCategories.length > 0 ? propCategories : DEFAULT_IT_CATEGORIES,
  );
  const [assetsList, setAssetsList] = useState<any[]>(staticAssetsInventory as any[]);
  const [senderHistory, setSenderHistory] = useState<Ticket[]>([]);

  // CC email input
  const [ccInput, setCcInput] = useState('');
  const [copiedTicketNum, setCopiedTicketNum] = useState(false);

  // AI Brief
  const [aiSummary, setAiSummary] = useState<any>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const isTechnician = ['SYSTEM_ADMIN', 'IT_MANAGER', 'IT_ASSISTANT'].includes(user?.role || '');

  const fetchTicket = async (silent = false) => {
    if (!ticketId) return;
    try {
      if (!silent) setLoading(true);
      const res = await api.get(`/tickets/${ticketId}`);
      if (res.data) {
        setTicket(res.data);
        setTitleDraft(res.data.title || '');
        if (onTicketUpdated) onTicketUpdated(res.data);
        updateTab(`ticket-${ticketId}`, {
          label: `#${res.data.ticketNumber}`,
          status: res.data.status,
          priority: res.data.priority,
        });
        updateTab(`ticket-detail-${ticketId}`, {
          label: `#${res.data.ticketNumber}`,
          status: res.data.status,
          priority: res.data.priority,
        });
      }
    } catch (err) {
      console.error('Failed to load ticket workspace:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    setAiSummary(null);
    setEditingTitle(false);
    setCommentText('');
    setNextStatus('');
    setReplyFiles([]);
    setCenterTab('conversation');
    setComposerOpen(false);
    fetchTicket();
  }, [ticketId]);

  // Load requester's full ticket history when viewing a ticket as technician
  useEffect(() => {
    if (!isTechnician || !ticket) {
      setSenderHistory([]);
      return;
    }
    const params = new URLSearchParams({ view: 'all', sort: 'updated_at-desc', limit: '8' });
    if (ticket.requesterEmail) params.append('requesterEmail', ticket.requesterEmail);
    else if (ticket.requesterId) params.append('requesterId', ticket.requesterId);
    else if (ticket.requesterName) params.append('requesterName', ticket.requesterName);

    api
      .get(`/tickets?${params.toString()}`)
      .then((res) => {
        if (Array.isArray(res.data?.data)) {
          setSenderHistory(res.data.data);
        }
      })
      .catch(() => {});
  }, [isTechnician, ticket?.id, ticket?.requesterEmail, ticket?.requesterId, ticket?.requesterName]);

  useEffect(() => {
    if (propAgents && propAgents.length > 0) {
      setAgents(propAgents);
    } else if (isTechnician) {
      api
        .get('/users/agents')
        .then((res) => {
          if (Array.isArray(res.data)) setAgents(res.data);
        })
        .catch(() => {});
    }

    if (propCategories && propCategories.length > 0) {
      setCategories(propCategories);
    } else {
      api
        .get('/categories')
        .then((res) => {
          if (Array.isArray(res.data) && res.data.length > 0) {
            setCategories(res.data);
          }
        })
        .catch(() => {});
    }

    if (isTechnician) {
      api
        .get('/assets')
        .then((res) => {
          if (Array.isArray(res.data)) {
            setAssetsList(res.data);
          }
        })
        .catch(() => {});
    }
  }, [isTechnician]);

  // Match requester's IT assets automatically from inventory
  const requesterDevices = useMemo(() => {
    if (!ticket) return [];
    const norm = (str: string) => (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const reqName = norm(ticket.requesterName || '');
    const reqEmail = (ticket.requesterEmail || '').toLowerCase().trim();

    return assetsList.filter((a) => {
      if (a.allocationStatus !== 'ASSIGNED_ACTIVE') return false;
      if (ticket.requesterId && a.assignedToId === ticket.requesterId) return true;
      if (reqEmail && a.assignedToEmail && a.assignedToEmail.toLowerCase() === reqEmail) return true;
      if (reqName && a.assignedToName) {
        const aNorm = norm(a.assignedToName);
        if (aNorm === reqName) return true;
        if (reqName.length >= 5 && aNorm.length >= 5 && (reqName.includes(aNorm) || aNorm.includes(reqName))) {
          return true;
        }
      }
      return false;
    });
  }, [ticket, assetsList]);

  const linkedAssets = useMemo(() => {
    if (!ticket?.assetIds || ticket.assetIds.length === 0) return [];
    return assetsList.filter((a) => ticket.assetIds!.includes(a.id));
  }, [ticket?.assetIds, assetsList]);

  const handlePatchFields = async (updates: Record<string, any>, fieldKey: string) => {
    if (!ticket) return;
    try {
      setSavingField(fieldKey);
      const res = await api.patch(`/tickets/${ticket.id}`, updates);
      if (res.data) {
        setTicket(res.data);
        if (onTicketUpdated) onTicketUpdated(res.data);
      } else {
        await fetchTicket(true);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || `Failed to update ${fieldKey}`);
    } finally {
      setSavingField(null);
    }
  };

  const handleDirectStatusChange = async (newStatus: TicketStatus) => {
    if (!ticket || newStatus === ticket.status) return;
    try {
      setSavingField('status');
      if (
        (ticket.status === 'CLOSED' || ticket.status === 'CANCELLED') &&
        newStatus !== 'REOPENED'
      ) {
        await api.post(`/tickets/${ticket.id}/reopen`, { reason: `Reopened to ${newStatus}` });
      }

      if (newStatus === 'IN_PROGRESS') {
        await api.post(`/tickets/${ticket.id}/start`, {});
      } else if (newStatus === 'PENDING') {
        await api.post(`/tickets/${ticket.id}/pending`, { reason: 'Waiting on user response' });
      } else if (newStatus === 'RESOLVED') {
        await api.post(`/tickets/${ticket.id}/resolve`, { resolution: 'Resolved by IT support' });
      } else if (newStatus === 'CLOSED') {
        await api.post(`/tickets/${ticket.id}/close`, {});
      } else if (newStatus === 'REOPENED') {
        await api.post(`/tickets/${ticket.id}/reopen`, { reason: 'Ticket reopened' });
      } else {
        await api.patch(`/tickets/${ticket.id}/status`, { status: newStatus });
      }
      await fetchTicket(true);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update ticket status');
    } finally {
      setSavingField(null);
    }
  };

  const handleAssignAgent = async (agentId: string) => {
    if (!ticket) return;
    const matched = agents.find((a) => a.id === agentId);
    const resolvedName =
      agentId === ''
        ? ''
        : matched?.displayName || (agentId === user?.id ? user?.displayName : '') || 'IT Staff';

    try {
      setSavingField('assignee');
      const res = await api.post(`/tickets/${ticket.id}/assign`, {
        assignedToId: agentId,
        assignedToName: resolvedName,
      });
      if (res.data) {
        setTicket(res.data);
        if (onTicketUpdated) onTicketUpdated(res.data);
      } else {
        await fetchTicket(true);
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to assign ticket');
    } finally {
      setSavingField(null);
    }
  };

  const handleSaveTitle = async () => {
    if (!ticket) return;
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === ticket.title) {
      setTitleDraft(ticket.title);
      setEditingTitle(false);
      return;
    }
    await handlePatchFields({ title: trimmed }, 'title');
    setEditingTitle(false);
  };

  const handleAddTimeMinutes = async (mins: number) => {
    if (!ticket || mins <= 0) return;
    const current = ticket.timeSpentMinutes || 0;
    await handlePatchFields({ timeSpentMinutes: current + mins }, 'time');
  };

  const handleToggleLinkedAsset = async (assetId: string) => {
    if (!ticket) return;
    const currentIds = ticket.assetIds || [];
    const nextIds = currentIds.includes(assetId)
      ? currentIds.filter((id) => id !== assetId)
      : [...currentIds, assetId];
    await handlePatchFields({ assetIds: nextIds }, 'assets');
  };

  const handleAddCc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket) return;
    const email = ccInput.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    const existing = ticket.ccEmails || [];
    if (!existing.includes(email)) {
      await handlePatchFields({ ccEmails: [...existing, email] }, 'cc');
    }
    setCcInput('');
  };

  const handleRemoveCc = async (email: string) => {
    if (!ticket) return;
    const next = (ticket.ccEmails || []).filter((c) => c !== email);
    await handlePatchFields({ ccEmails: next }, 'cc');
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket) return;
    if (!commentText.trim() && replyFiles.length === 0) return;

    try {
      setSubmittingComment(true);
      const isInternal = composerMode === 'note' || composerMode === 'time';
      const mins = parseInt(timeMinutesDraft, 10) || 0;

      if (composerMode === 'time' && mins > 0) {
        const current = ticket.timeSpentMinutes || 0;
        await api.patch(`/tickets/${ticket.id}`, { timeSpentMinutes: current + mins });
      }

      if (commentText.trim()) {
        const contentToSend =
          composerMode === 'time'
            ? `[Work / Time Log: ${mins} mins]\n${commentText}`
            : commentText;

        await api.post(`/tickets/${ticket.id}/comments`, {
          content: contentToSend,
          isInternal: isInternal && isTechnician,
        });
      }

      // Upload attached images/files if any
      if (replyFiles.length > 0) {
        for (const rf of replyFiles) {
          const fileUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve((reader.result as string) || '');
            reader.readAsDataURL(rf.file);
          });
          await api.post(`/tickets/${ticket.id}/attachments`, {
            fileName: rf.file.name,
            fileUrl,
            fileSize: rf.file.size,
            mimeType: rf.file.type,
          });
        }
      }

      // Apply optional status transition alongside reply
      if (nextStatus && nextStatus !== ticket.status) {
        await handleDirectStatusChange(nextStatus);
      } else {
        await fetchTicket(true);
      }

      setCommentText('');
      setNextStatus('');
      replyFiles.forEach((rf) => URL.revokeObjectURL(rf.preview));
      setReplyFiles([]);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to submit update');
    } finally {
      setSubmittingComment(false);
    }
  };

  const generateAiSummary = async () => {
    if (!ticket) return;
    try {
      setLoadingAi(true);
      const res = await api.get(`/ai/summarize/${ticket.id}`);
      setAiSummary(res.data);
    } catch {
      setAiSummary({
        executiveSummary: `Requester ${ticket.requesterName} reported "${ticket.title}". Status is ${ticket.status} (${ticket.priority}). Review attached diagnostics and coordinate resolution.`,
      });
    } finally {
      setLoadingAi(false);
    }
  };

  // Separate human conversation comments from full audit activity trail
  const conversationComments = useMemo(() => {
    if (!ticket) return [];
    const list = (ticket.comments || []).filter((c) => isTechnician || !c.isInternal);
    return [...list].sort((a, b) => {
      const diff = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      return feedSort === 'newest' ? -diff : diff;
    });
  }, [ticket, isTechnician, feedSort]);

  const auditActivities = useMemo(() => {
    if (!ticket) return [];
    const list = ticket.activities || [];
    return [...list].sort((a, b) => {
      const diff = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      return feedSort === 'newest' ? -diff : diff;
    });
  }, [ticket, feedSort]);

  const isViewingOwnRequest =
    !isTechnician || (Boolean(user?.id) && user?.id === ticket?.requesterId);

  const replyRecipientName = useMemo(() => {
    if (!ticket) return '';
    if (!isViewingOwnRequest) {
      return ticket.requesterName || 'the requester';
    }
    if (ticket.assignedToName && ticket.assignedToId !== user?.id) {
      return ticket.assignedToName;
    }
    const lastStaffReply = [...(ticket.comments || [])]
      .reverse()
      .find(
        (c) =>
          !c.isInternal &&
          c.authorName &&
          c.authorId !== ticket.requesterId &&
          c.authorId !== user?.id,
      );
    return lastStaffReply?.authorName || 'IT Support';
  }, [ticket, isViewingOwnRequest, user?.id]);

  const formatMinutes = (mins?: number) => {
    const m = mins || 0;
    if (m < 60) return `${m}m`;
    const hrs = Math.floor(m / 60);
    const rem = m % 60;
    return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-white text-slate-400 text-xs">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-[#F26522] border-t-transparent rounded-full animate-spin" />
          <span>Loading ticket details...</span>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-white text-slate-400 p-8 text-center">
        <p className="text-sm font-semibold text-slate-700">Ticket not found</p>
        <p className="text-xs mt-1">Select a ticket from the queue list to inspect or respond.</p>
      </div>
    );
  }

  const isClosed = ['RESOLVED', 'CLOSED', 'CANCELLED'].includes(ticket.status);
  const isOverdue =
    !isClosed &&
    ((ticket.dueDate && ticket.dueDate < new Date().toISOString().slice(0, 10)) ||
      (ticket.slaResolutionDeadline && ticket.slaResolutionDeadline < new Date().toISOString()));

  return (
    <div className="h-full flex flex-col bg-white overflow-hidden">
      {/* ================================================================= */}
      {/* 1. SPICEWORKS TOP TICKET HEADER & QUICK TRIAGE ACTIONS            */}
      {/* ================================================================= */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-3 flex flex-col gap-2.5 flex-shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
          {/* Left: Ticket Number + Editable Summary */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(ticket.ticketNumber);
                  setCopiedTicketNum(true);
                  setTimeout(() => setCopiedTicketNum(false), 1500);
                }}
                title="Copy Ticket Number"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-50 text-[#d95314] border border-orange-200 font-mono font-bold text-xs hover:bg-orange-100 transition-colors"
              >
                <span>{ticket.ticketNumber}</span>
                {copiedTicketNum ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-2.5 h-2.5 opacity-60" />
                )}
              </button>
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
              {isOverdue && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  <AlertTriangle className="w-3 h-3" /> Past Due
                </span>
              )}
              <span className="text-[11px] text-slate-400">
                Updated {formatTimeAgo(ticket.updatedAt || ticket.createdAt)}
              </span>
            </div>

            {editingTitle && isTechnician ? (
              <div className="flex items-center gap-2 mt-1">
                <input
                  type="text"
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTitle();
                    if (e.key === 'Escape') {
                      setTitleDraft(ticket.title);
                      setEditingTitle(false);
                    }
                  }}
                  className="flex-1 text-base font-bold text-slate-900 bg-slate-50 border border-orange-400 rounded-md px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                />
                <Button size="sm" variant="primary" onClick={handleSaveTitle} className="bg-[#F26522] hover:bg-[#d95314]">
                  Save
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(ticket.title);
                    setEditingTitle(false);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 group">
                <h1
                  onClick={() => isTechnician && setEditingTitle(true)}
                  className={cn(
                    'text-base font-bold text-slate-900 leading-snug',
                    isTechnician && 'cursor-pointer hover:text-[#d95314] transition-colors',
                  )}
                  title={isTechnician ? 'Click to edit summary' : ticket.title}
                >
                  {ticket.title}
                </h1>
                {isTechnician && (
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-700 transition-opacity"
                    title="Edit Summary"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right: Spiceworks Quick Actions */}
          <div className="flex items-center gap-1.5 flex-shrink-0 flex-wrap">
            {isTechnician && (
              <>
                {ticket.assignedToId !== user?.id && !isClosed && (
                  <button
                    type="button"
                    onClick={() => handleAssignAgent(user?.id || '')}
                    disabled={savingField === 'assignee'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-orange-50 text-[#d95314] border border-orange-200 hover:bg-orange-100 transition-colors"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{ticket.assignedToId ? 'Take Over' : 'Accept'}</span>
                  </button>
                )}

                {!isClosed && ticket.status !== 'PENDING' && (
                  <button
                    type="button"
                    onClick={() => handleDirectStatusChange('PENDING')}
                    disabled={savingField === 'status'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-white text-slate-700 border border-slate-200 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800 transition-colors"
                  >
                    <Clock className="w-3.5 h-3.5 text-amber-500" />
                    <span>Wait on User</span>
                  </button>
                )}

                {ticket.status === 'PENDING' && (
                  <button
                    type="button"
                    onClick={() => handleDirectStatusChange('IN_PROGRESS')}
                    disabled={savingField === 'status'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Resume Work</span>
                  </button>
                )}

                {!isClosed ? (
                  <button
                    type="button"
                    onClick={() => handleDirectStatusChange('CLOSED')}
                    disabled={savingField === 'status'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs transition-colors"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Close Ticket</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDirectStatusChange('REOPENED')}
                    disabled={savingField === 'status'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reopen</span>
                  </button>
                )}
              </>
            )}

            {!isTechnician && ticket.status === 'RESOLVED' && (
              <>
                <button
                  type="button"
                  onClick={() => handleDirectStatusChange('CLOSED')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <CheckCircle className="w-3.5 h-3.5" /> Confirm &amp; Close
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectStatusChange('REOPENED')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reopen
                </button>
              </>
            )}

            {onOpenFullTab && !isFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullTab(ticket)}
                title="Open Ticket in Full Tab"
                className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSidebar((s) => !s)}
              title={showSidebar ? 'Hide Details Sidebar' : 'Show Details Sidebar'}
              className={cn(
                'p-1.5 rounded-md border transition-colors',
                showSidebar
                  ? 'border-orange-200 bg-orange-50 text-[#d95314]'
                  : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100',
              )}
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. BODY: TABBED CONVERSATION / ACTIVITY + DETAILS SIDEBAR         */}
      {/* ================================================================= */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* CENTER COLUMN: Pinned Sub-Tabs + Scrollable Content + Docked Composer */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-slate-50/70">
          {/* Workspace Section Tabs + Quick Action */}
          <div className="px-3 sm:px-4 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setCenterTab('conversation')}
                className={cn(
                  'px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5',
                  centerTab === 'conversation'
                    ? 'bg-white text-[#d95314] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Conversation ({conversationComments.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setCenterTab('activity')}
                className={cn(
                  'px-3 py-1 rounded-md font-semibold transition-all flex items-center gap-1.5',
                  centerTab === 'activity'
                    ? 'bg-white text-[#d95314] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <History className="w-3.5 h-3.5" />
                <span>Audit Activity ({auditActivities.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFeedSort((s) => (s === 'newest' ? 'oldest' : 'newest'))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowUpDown className="w-3 h-3 text-[#F26522]" />
                <span>{feedSort === 'newest' ? 'Newest' : 'Oldest'}</span>
              </button>

              {centerTab === 'conversation' && (
                <button
                  type="button"
                  onClick={() => setComposerOpen((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors',
                    composerOpen
                      ? 'bg-slate-200 text-slate-800'
                      : 'bg-[#F26522] text-white hover:bg-[#d95314]',
                  )}
                >
                  <Send className="w-3 h-3" />
                  <span>
                    {composerOpen ? 'Hide Reply Box' : isTechnician ? 'Reply / Note' : 'Reply'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Body for Active Tab */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
            {centerTab === 'conversation' ? (
              <>
                {/* Original Ticket Request Card */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-full bg-orange-100 text-[#d95314] border border-orange-200 font-bold flex items-center justify-center text-[11px] shrink-0">
                        {ticket.requesterName?.[0] || 'U'}
                      </div>
                      <div className="min-w-0 truncate">
                        <span className="font-bold text-slate-900">{ticket.requesterName}</span>
                        <span className="text-slate-400 ml-1.5 text-[11px]">
                          • {ticket.departmentName || 'Staff'} • {ticket.channel || 'Portal'}
                        </span>
                      </div>
                    </div>
                    <span
                      className="text-[11px] text-slate-400 shrink-0"
                      title={new Date(ticket.createdAt).toLocaleString()}
                    >
                      {formatTimeAgo(ticket.createdAt)}
                    </span>
                  </div>

                  <div className="p-3.5 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {ticket.description}
                  </div>

                  {ticket.attachments && ticket.attachments.length > 0 && (
                    <div className="px-4 pb-3.5 border-t border-slate-100 pt-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 mb-2">
                        <ImageIcon className="w-3.5 h-3.5 text-[#F26522]" />
                        <span>Attachments ({ticket.attachments.length})</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ticket.attachments.map((att: any, idx: number) => {
                          const isImage =
                            att.mimeType?.startsWith('image/') ||
                            att.fileUrl?.startsWith('data:image');
                          return (
                            <div
                              key={att.id || idx}
                              className="group relative border border-slate-200 rounded-lg overflow-hidden bg-slate-50 hover:shadow-sm transition-all max-w-[140px]"
                            >
                              {isImage ? (
                                <a
                                  href={att.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block aspect-video w-32 bg-slate-900/5 overflow-hidden"
                                >
                                  <img
                                    src={att.fileUrl}
                                    alt={att.fileName || 'Attachment'}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                </a>
                              ) : (
                                <div className="w-32 h-14 flex items-center justify-center bg-slate-100 text-slate-400">
                                  <Paperclip className="w-4 h-4" />
                                </div>
                              )}
                              <div className="p-1 text-[10px] bg-white border-t border-slate-100 flex items-center justify-between gap-1">
                                <span className="truncate text-slate-700 font-medium" title={att.fileName}>
                                  {att.fileName || 'File'}
                                </span>
                                <a
                                  href={att.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:text-blue-800 flex-shrink-0"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* AI Summary if requested */}
                {aiSummary && (
                  <div className="p-3 bg-gradient-to-r from-orange-50/70 to-amber-50/50 border border-orange-200 rounded-xl text-xs space-y-1 shadow-2xs">
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#F26522]" />
                        AI Ticket Summary
                      </span>
                      <button
                        type="button"
                        onClick={() => setAiSummary(null)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-slate-700 leading-relaxed text-[11px]">
                      {aiSummary.executiveSummary}
                    </p>
                  </div>
                )}

                {/* Human Replies & Internal Notes Only (Clean & Uncluttered) */}
                {conversationComments.length === 0 ? (
                  <div className="bg-white/80 border border-dashed border-slate-200 rounded-xl p-5 text-center text-xs text-slate-400">
                    {isTechnician ? (
                      <>
                        No replies or notes yet. Click{' '}
                        <strong className="text-slate-600">Reply / Note</strong> to respond.
                      </>
                    ) : (
                      <>
                        No replies yet. Click{' '}
                        <strong className="text-slate-600">Reply</strong> to message {replyRecipientName}.
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {conversationComments.map((comment) => {
                      const isNote = comment.isInternal;
                      return (
                        <div
                          key={comment.id}
                          className={cn(
                            'rounded-xl border shadow-2xs overflow-hidden',
                            isNote ? 'bg-amber-50/85 border-amber-200' : 'bg-white border-slate-200',
                          )}
                        >
                          <div
                            className={cn(
                              'px-3.5 py-1.5 border-b flex items-center justify-between text-xs',
                              isNote
                                ? 'bg-amber-100/70 border-amber-200'
                                : 'bg-slate-50/80 border-slate-100',
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <div
                                className={cn(
                                  'w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold',
                                  isNote
                                    ? 'bg-amber-200 text-amber-900'
                                    : 'bg-slate-200 text-slate-700',
                                )}
                              >
                                {comment.authorName?.[0] || 'A'}
                              </div>
                              <span className="font-semibold text-slate-900 text-[11px]">
                                {comment.authorName}
                              </span>
                              {isNote && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-amber-200/90 text-amber-950 text-[10px] font-bold">
                                  <Lock className="w-2.5 h-2.5" /> Internal Note
                                </span>
                              )}
                            </div>
                            <span
                              className="text-[11px] text-slate-400"
                              title={new Date(comment.createdAt).toLocaleString()}
                            >
                              {formatTimeAgo(comment.createdAt)}
                            </span>
                          </div>
                          <div className="p-3 text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                            {comment.content}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              /* DEDICATED AUDIT ACTIVITY TAB (Never crowds description or replies) */
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-[#F26522]" />
                    Complete Ticket Audit Log ({auditActivities.length} events)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Chronological field &amp; status updates
                  </span>
                </div>

                {auditActivities.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No activity records yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {auditActivities.map((act) => (
                      <div
                        key={act.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-2 h-2 rounded-full bg-[#F26522] shrink-0" />
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">
                              {act.performedByName || 'System'}
                            </span>{' '}
                            <span className="text-slate-600">
                              {act.action === 'CREATED'
                                ? 'created this ticket'
                                : act.action === 'ASSIGNED' || act.action === 'UNASSIGNED'
                                ? `set Assignee to "${act.newValue || 'Unassigned'}"`
                                : act.action === 'STATUS_CHANGED'
                                ? `changed Status from ${act.oldValue} to ${act.newValue}`
                                : act.action === 'COMMENT_ADDED'
                                ? 'posted a public reply'
                                : act.action === 'INTERNAL_NOTE_ADDED'
                                ? 'added an internal note'
                                : `updated ${act.field} to "${act.newValue}"`}
                            </span>
                          </div>
                        </div>
                        <span
                          className="text-[11px] text-slate-400 font-mono shrink-0"
                          title={new Date(act.createdAt).toLocaleString()}
                        >
                          {formatTimeAgo(act.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* DOCKED BOTTOM COMPOSER (Always accessible when expanded, compact pill when collapsed) */}
          {composerOpen ? (
            <div className="bg-white border-t border-slate-200 shadow-lg flex-shrink-0">
              <form onSubmit={handleAddComment}>
                <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setComposerMode('email')}
                      className={cn(
                        'flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors text-[11px]',
                        composerMode === 'email'
                          ? 'bg-white text-[#d95314] border border-orange-200 shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-200/60',
                      )}
                    >
                      <Mail className="w-3 h-3" />
                      <span>Public Reply</span>
                    </button>

                    {isTechnician && (
                      <button
                        type="button"
                        onClick={() => setComposerMode('note')}
                        className={cn(
                          'flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors text-[11px]',
                          composerMode === 'note'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300 shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-200/60',
                        )}
                      >
                        <Lock className="w-3 h-3 text-amber-700" />
                        <span>Internal Note</span>
                      </button>
                    )}

                    {isTechnician && (
                      <button
                        type="button"
                        onClick={() => setComposerMode('time')}
                        className={cn(
                          'flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors text-[11px]',
                          composerMode === 'time'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs'
                            : 'text-slate-600 hover:bg-slate-200/60',
                        )}
                      >
                        <Timer className="w-3 h-3 text-emerald-600" />
                        <span>Log Time</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isTechnician && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowMacros((s) => !s)}
                          className="flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 px-2 py-0.5 rounded hover:bg-slate-200/60"
                        >
                          <Zap className="w-3 h-3 text-amber-500" />
                          <span>Macros</span>
                        </button>

                        {showMacros && (
                          <div className="absolute right-0 bottom-7 w-64 bg-white rounded-lg shadow-xl border border-slate-200 p-1.5 z-50 text-xs space-y-1">
                            <p className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase">
                              Quick Replies
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setCommentText((p) =>
                                  p
                                    ? `${p}\n\nHello, we have received your ticket and our IT team is actively investigating. We will update you shortly.`
                                    : 'Hello,\n\nWe have received your ticket and our IT team is actively investigating. We will update you shortly.',
                                );
                                setShowMacros(false);
                              }}
                              className="w-full text-left px-2 py-1.5 hover:bg-orange-50 rounded text-slate-700 text-[11px]"
                            >
                              Acknowledge &amp; Investigating
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCommentText((p) =>
                                  p
                                    ? `${p}\n\nCould you please reboot your workstation and let us know if the issue persists?`
                                    : 'Hello,\n\nCould you please reboot your workstation and let us know if the issue persists?',
                                );
                                setShowMacros(false);
                              }}
                              className="w-full text-left px-2 py-1.5 hover:bg-orange-50 rounded text-slate-700 text-[11px]"
                            >
                              Request Reboot / Diagnostic Check
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCommentText((p) =>
                                  p
                                    ? `${p}\n\nThis issue has now been resolved on our end. Please verify access and reply if anything else is needed.`
                                    : 'Hello,\n\nThis issue has now been resolved on our end. Please verify access and reply if anything else is needed.',
                                );
                                setShowMacros(false);
                              }}
                              className="w-full text-left px-2 py-1.5 hover:bg-orange-50 rounded text-slate-700 text-[11px]"
                            >
                              Resolution Confirmation
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setComposerOpen(false)}
                      className="p-1 rounded text-slate-400 hover:text-slate-700"
                      title="Minimize reply box"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className={cn('p-3 space-y-2', composerMode === 'note' && 'bg-amber-50/40')}>
                  {composerMode === 'time' && (
                    <div className="flex items-center gap-2 text-xs bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1">
                      <Timer className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="font-semibold text-emerald-900">Minutes:</span>
                      <input
                        type="number"
                        min={1}
                        max={480}
                        value={timeMinutesDraft}
                        onChange={(e) => setTimeMinutesDraft(e.target.value)}
                        className="w-16 bg-white border border-emerald-300 rounded px-2 py-0.5 text-xs font-mono text-slate-900"
                      />
                    </div>
                  )}

                  <textarea
                    rows={3}
                    autoFocus
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      composerMode === 'note'
                        ? 'Add a private internal note (visible only to IT staff)...'
                        : composerMode === 'time'
                        ? 'Summarize troubleshooting steps or call discussion...'
                        : `Write a public reply to ${replyRecipientName}...`
                    }
                    className={cn(
                      'w-full p-2.5 text-xs rounded-lg border focus:outline-none transition-colors resize-none',
                      composerMode === 'note'
                        ? 'bg-white border-amber-300 focus:ring-2 focus:ring-amber-400/50'
                        : 'bg-white border-slate-200 focus:ring-2 focus:ring-[#F26522]/30 focus:border-[#F26522]',
                    )}
                  />

                  {replyFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {replyFiles.map((rf, idx) => (
                        <div
                          key={idx}
                          className="relative w-14 h-14 rounded-md border border-slate-200 overflow-hidden bg-slate-50"
                        >
                          <img src={rf.preview} alt={rf.file.name} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(rf.preview);
                              setReplyFiles((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center text-[10px]"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          setReplyFiles((prev) => [
                            ...prev,
                            ...files.map((file) => ({ file, preview: URL.createObjectURL(file) })),
                          ]);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-600 hover:bg-slate-100 border border-slate-200"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                        <span>Attach</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {isTechnician && (
                        <select
                          value={nextStatus}
                          onChange={(e) => setNextStatus(e.target.value as TicketStatus)}
                          className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-[11px] text-slate-700 focus:outline-none"
                        >
                          <option value="">Keep ({ticket.status})</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="PENDING">Waiting on User</option>
                          <option value="RESOLVED">Resolved</option>
                          <option value="CLOSED">Closed</option>
                        </select>
                      )}

                      <Button
                        type="submit"
                        size="sm"
                        isLoading={submittingComment}
                        disabled={!commentText.trim() && replyFiles.length === 0}
                        className={cn(
                          'text-xs font-semibold text-white',
                          composerMode === 'note'
                            ? 'bg-amber-600 hover:bg-amber-700'
                            : composerMode === 'time'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-[#F26522] hover:bg-[#d95314]',
                        )}
                      >
                        <Send className="w-3.5 h-3.5 mr-1" />
                        {composerMode === 'note'
                          ? 'Save Note'
                          : composerMode === 'time'
                          ? 'Log Time'
                          : 'Send Reply'}
                      </Button>
                    </div>
                  </div>
                </div>
              </form>
            </div>
          ) : (
            <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setComposerMode('email');
                  setComposerOpen(true);
                }}
                className="flex-1 text-left px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-orange-50/40 border border-slate-200 text-xs text-slate-500 hover:text-slate-800 transition-colors"
              >
                Write a reply to {replyRecipientName}...
              </button>
              {isTechnician && (
                <button
                  type="button"
                  onClick={() => {
                    setComposerMode('note');
                    setComposerOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Lock className="w-3 h-3" />
                  <span>Note</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* 3. SPICEWORKS RIGHT ATTRIBUTES & CONTEXT SIDEBAR                  */}
        {/* ================================================================= */}
        {showSidebar && (
          <>
            <div
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px] z-30 lg:hidden"
              onClick={() => setShowSidebar(false)}
            />
            <aside className="fixed inset-y-0 right-0 z-40 w-[85vw] max-w-[300px] shadow-2xl lg:static lg:w-64 xl:w-72 lg:shadow-none bg-white border-l border-slate-200 flex flex-col overflow-y-auto divide-y divide-slate-100 flex-shrink-0 text-xs">
              {/* Inline Attributes Section */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Ticket Details
                  </h3>
                  <div className="flex items-center gap-2">
                    {savingField && (
                      <span className="text-[10px] font-medium text-[#d95314] animate-pulse">
                        Saving {savingField}...
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowSidebar(false)}
                      className="lg:hidden p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      aria-label="Close ticket details"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

              {/* Status */}
              <div>
                <label className="text-[11px] text-slate-500 font-semibold block mb-1">Status</label>
                {isTechnician ? (
                  <select
                    value={ticket.status}
                    onChange={(e) => handleDirectStatusChange(e.target.value as TicketStatus)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30"
                  >
                    <option value="NEW">New (Open)</option>
                    <option value="ASSIGNED">Assigned (Open)</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="PENDING">Waiting on User</option>
                    <option value="ESCALATED">Escalated</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="CLOSED">Closed</option>
                    <option value="REOPENED">Reopened</option>
                  </select>
                ) : (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-md">
                    <StatusBadge status={ticket.status} />
                  </div>
                )}
              </div>

              {/* Assignee */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-slate-500 font-semibold">Assignee</label>
                  {isTechnician && ticket.assignedToId !== user?.id && (
                    <button
                      type="button"
                      onClick={() => handleAssignAgent(user?.id || '')}
                      className="text-[10px] font-semibold text-[#d95314] hover:underline"
                    >
                      Assign to me
                    </button>
                  )}
                </div>
                {isTechnician ? (
                  <select
                    value={ticket.assignedToId || ''}
                    onChange={(e) => handleAssignAgent(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30"
                  >
                    <option value="">-- Unassigned --</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.displayName} ({a.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-md font-medium text-slate-800">
                    {ticket.assignedToName || 'Unassigned'}
                  </div>
                )}
              </div>

              {/* Priority */}
              <div>
                <label className="text-[11px] text-slate-500 font-semibold block mb-1">Priority</label>
                {isTechnician ? (
                  <select
                    value={ticket.priority}
                    onChange={(e) =>
                      handlePatchFields({ priority: e.target.value as TicketPriority }, 'priority')
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30"
                  >
                    <option value="P1">P1 - Critical (Urgent)</option>
                    <option value="P2">P2 - High</option>
                    <option value="P3">P3 - Medium</option>
                    <option value="P4">P4 - Low</option>
                  </select>
                ) : (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-md">
                    <PriorityBadge priority={ticket.priority} />
                  </div>
                )}
              </div>

              {/* Category */}
              <div>
                <label className="text-[11px] text-slate-500 font-semibold flex items-center gap-1 mb-1">
                  <Tag className="w-3 h-3 text-slate-400" />
                  <span>Category</span>
                </label>
                {isTechnician ? (
                  <select
                    value={ticket.categoryId || ''}
                    onChange={(e) => {
                      const cat = categories.find((c) => c.id === e.target.value);
                      handlePatchFields(
                        {
                          categoryId: e.target.value,
                          categoryName: cat?.name || e.target.value,
                        },
                        'category',
                      );
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30"
                  >
                    {!categories.some((c) => c.id === ticket.categoryId) && ticket.categoryId && (
                      <option value={ticket.categoryId}>
                        {ticket.categoryName || ticket.categoryId}
                      </option>
                    )}
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-md font-medium text-slate-800">
                    {ticket.categoryName || 'General Support'}
                  </div>
                )}
              </div>

              {/* Due Date */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-slate-500 font-semibold flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-400" />
                    <span>Due Date</span>
                  </label>
                  {isTechnician && ticket.dueDate && (
                    <button
                      type="button"
                      onClick={() => handlePatchFields({ dueDate: null }, 'dueDate')}
                      className="text-[10px] text-slate-400 hover:text-rose-600"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {isTechnician ? (
                  <input
                    type="date"
                    value={ticket.dueDate ? ticket.dueDate.slice(0, 10) : ''}
                    onChange={(e) =>
                      handlePatchFields({ dueDate: e.target.value || null }, 'dueDate')
                    }
                    className="w-full bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#F26522]/30"
                  />
                ) : (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-md text-slate-700">
                    {ticket.dueDate ? ticket.dueDate.slice(0, 10) : 'Not set'}
                  </div>
                )}
              </div>

              {/* Time Spent (Spiceworks style quick time tracker) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-slate-500 font-semibold flex items-center gap-1">
                    <Timer className="w-3 h-3 text-slate-400" />
                    <span>Time Spent</span>
                  </label>
                  <span className="font-mono font-bold text-slate-800">
                    {formatMinutes(ticket.timeSpentMinutes)}
                  </span>
                </div>
                {isTechnician && (
                  <div className="flex items-center gap-1">
                    {[15, 30, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleAddTimeMinutes(m)}
                        className="flex-1 py-1 rounded bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-200 text-[11px] font-mono font-semibold text-slate-700 hover:text-[#d95314] transition-colors"
                      >
                        +{m >= 60 ? '1h' : `${m}m`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Contact / Requester & Linked Devices */}
            <div className="p-4 space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Contact &amp; Organization</span>
                <User className="w-3.5 h-3.5 text-slate-400" />
              </h3>

              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-full bg-orange-100 border border-orange-200 text-[#d95314] font-bold flex items-center justify-center text-xs shrink-0">
                  {ticket.requesterName?.[0] || 'U'}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 truncate">{ticket.requesterName}</p>
                  {ticket.requesterEmail && (
                    <p className="text-[11px] text-slate-500 truncate">{ticket.requesterEmail}</p>
                  )}
                  <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                    <Building className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">
                      {ticket.company ? `${ticket.company} • ` : ''}
                      {ticket.departmentName || 'Staff'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Requester's Hardware Devices (Spiceworks Inventory Integration) */}
              {isTechnician && (requesterDevices.length > 0 || linkedAssets.length > 0) && (
                <div className="pt-2 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Related IT Hardware ({requesterDevices.length})
                  </span>
                  <div className="space-y-1.5">
                    {requesterDevices.map((asset) => {
                      const isLinked = (ticket.assetIds || []).includes(asset.id);
                      const isLaptop = (asset.type || '').toUpperCase() === 'LAPTOP';
                      const isMonitor = (asset.type || '').toUpperCase() === 'MONITOR';
                      return (
                        <div
                          key={asset.id}
                          className={cn(
                            'p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 transition-colors',
                            isLinked
                              ? 'bg-orange-50/70 border-orange-300'
                              : 'bg-slate-50 border-slate-200',
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isLaptop ? (
                              <Laptop className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            ) : isMonitor ? (
                              <Monitor className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                            ) : (
                              <HardDrive className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-slate-800 truncate">
                                {asset.assetCode || asset.assetTag}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {asset.model} • SN: {asset.serialNumber || 'N/A'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleLinkedAsset(asset.id)}
                            className={cn(
                              'px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 border',
                              isLinked
                                ? 'bg-[#F26522] text-white border-[#F26522]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-orange-300',
                            )}
                          >
                            {isLinked ? 'Linked ✓' : '+ Link'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Sender's Full Ticket History */}
              {isTechnician && senderHistory.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Sender Ticket History ({senderHistory.length})
                    </span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {senderHistory.map((ht) => {
                      const isCurrent = ht.id === ticket.id;
                      return (
                        <button
                          key={ht.id}
                          type="button"
                          disabled={isCurrent}
                          onClick={() => {
                            if (onOpenFullTab) {
                              onOpenFullTab(ht);
                            } else {
                              openTab({
                                id: `ticket-${ht.id}`,
                                type: 'ticket-detail',
                                label: `#${ht.ticketNumber}`,
                                entityId: ht.id,
                                ticketNumber: ht.ticketNumber,
                                status: ht.status,
                                priority: ht.priority,
                              });
                            }
                          }}
                          className={cn(
                            'w-full text-left p-2 rounded-lg border text-[11px] transition-colors',
                            isCurrent
                              ? 'bg-orange-50/70 border-orange-200 cursor-default'
                              : 'bg-slate-50 border-slate-200 hover:border-orange-300 hover:bg-white',
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-bold text-[#d95314]">
                              {ht.ticketNumber}
                            </span>
                            <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600">
                              {ht.status}
                            </span>
                          </div>
                          <div className="text-slate-700 font-medium truncate mt-0.5">
                            {ht.title}
                          </div>
                          <div className="text-[9px] text-slate-400 mt-0.5">
                            {formatTimeAgo(ht.updatedAt || ht.createdAt)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* CCs / Watchers */}
            <div className="p-4 space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>CCs / Watchers</span>
                <Users className="w-3.5 h-3.5 text-slate-400" />
              </h3>

              {ticket.ccEmails && ticket.ccEmails.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {ticket.ccEmails.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px]"
                    >
                      <span className="truncate max-w-[160px]">{email}</span>
                      {isTechnician && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCc(email)}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {isTechnician && (
                <form onSubmit={handleAddCc} className="flex gap-1">
                  <input
                    type="email"
                    value={ccInput}
                    onChange={(e) => setCcInput(e.target.value)}
                    placeholder="Add CC email..."
                    className="flex-1 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-[11px] text-slate-800 focus:outline-none focus:border-[#F26522]"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                    title="Add CC"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>

            {/* SLA & AI Assist */}
            <div className="p-4 space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>SLA &amp; Copilot</span>
                <Clock className="w-3.5 h-3.5 text-slate-400" />
              </h3>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between items-center p-2 rounded bg-slate-50 border border-slate-100">
                  <span className="text-slate-500">Resolution Due:</span>
                  <span className="font-semibold text-slate-800">
                    {ticket.slaResolutionDeadline
                      ? new Date(ticket.slaResolutionDeadline).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '4 Hours'}
                  </span>
                </div>
                {ticket.slaPaused && (
                  <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>SLA paused (Waiting on user)</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={generateAiSummary}
                disabled={loadingAi}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs shadow-2xs transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F26522]" />
                <span>{loadingAi ? 'Summarizing...' : 'AI Quick Summary'}</span>
              </button>
            </div>
          </aside>
          </>
        )}
      </div>
    </div>
  );
}
