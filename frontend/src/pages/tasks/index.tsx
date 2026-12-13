import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Plus,
  Calendar,
  Clock,
  AlertCircle,
  CheckCircle2,
  Play,
  RotateCcw,
  Trash2,
  User,
  Filter,
  Check,
  X,
  Sparkles,
  ArrowRight,
  Shield,
  Layers,
  Search,
  MessageSquare,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Building2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth.store';
import { DailyTask, TaskStatus, TaskPriority, ChecklistItem } from '../../types';
import { Button } from '../../components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/card';
import { formatTimeAgo, cn } from '../../lib/utils';
import { COMPANY_DEPARTMENT_DATA, getCompanyByName } from '../../data/company-departments';

const ALL_COMPANY_DEPARTMENTS = Array.from(
  new Set(COMPANY_DEPARTMENT_DATA.flatMap((c) => c.departments.map((d) => d.name))),
).sort();

function getDepartmentOptionsForCompany(companyName: string): string[] {
  if (!companyName || companyName === 'all') {
    return ALL_COMPANY_DEPARTMENTS;
  }
  return getCompanyByName(companyName)?.departments.map((d) => d.name) || [];
}

export function TasksPage() {
  const { user } = useAuthStore();
  const isItManager = user?.role === 'IT_MANAGER';
  const isSysAdmin = user?.role === 'SYSTEM_ADMIN';
  const isItAssistant = user?.role === 'IT_ASSISTANT';

  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [agents, setAgents] = useState<any[]>([]);

  // Filters
  const [dateFilter, setDateFilter] = useState<'today' | 'tomorrow' | 'week' | 'all'>('today');
  const [selectedAssignee, setSelectedAssignee] = useState<string>('all');
  const [selectedPriority, setSelectedPriority] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedCompany, setSelectedCompany] = useState<string>('all');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals & Drawers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [actionTaskId, setActionTaskId] = useState<string | null>(null);
  const [actionType, setActionType] = useState<'complete' | 'block' | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});

  // Form State
  const todayStr = new Date().toISOString().split('T')[0];
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState('Morning IT Routine & Health Check');
  const [newCompany, setNewCompany] = useState('');
  const [newDepartment, setNewDepartment] = useState('');
  const [newPriority, setNewPriority] = useState<TaskPriority>('MEDIUM');
  const [newAssignedToId, setNewAssignedToId] = useState('');
  const [newStartDate, setNewStartDate] = useState(todayStr);
  const [newEndDate, setNewEndDate] = useState(todayStr);
  const [checklistItems, setChecklistItems] = useState<{ id: string; text: string; done: boolean }[]>([]);
  const [newChecklistText, setNewChecklistText] = useState('');

  const filterDepartmentOptions = useMemo(
    () => getDepartmentOptionsForCompany(selectedCompany),
    [selectedCompany],
  );

  const createDepartmentOptions = useMemo(
    () => getDepartmentOptionsForCompany(newCompany),
    [newCompany],
  );

  const categories = [
    'Morning IT Routine & Health Check',
    'Network, Firewall & Wi-Fi Check',
    'Server & Backup Verification',
    'Workstation & Hardware Setup',
    'Asset Inventory & Labelling',
    'Security & Active Directory Audit',
    'User Onboarding & Provisioning',
    'General IT Operations',
  ];

  const fetchTasks = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();

      if (dateFilter === 'today') {
        params.append('date', todayStr);
      } else if (dateFilter === 'tomorrow') {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        params.append('date', tomorrow.toISOString().split('T')[0]);
      }

      if (selectedAssignee !== 'all') {
        params.append('assignedToId', selectedAssignee);
      }
      if (selectedPriority !== 'all') {
        params.append('priority', selectedPriority);
      }
      if (selectedCategory !== 'all') {
        params.append('category', selectedCategory);
      }
      if (selectedCompany !== 'all') {
        params.append('company', selectedCompany);
      }
      if (selectedDepartment !== 'all') {
        params.append('department', selectedDepartment);
      }
      if (searchTerm) {
        params.append('search', searchTerm);
      }

      const [res, statsRes] = await Promise.all([
        api.get(`/tasks?${params.toString()}`),
        api.get('/tasks/stats'),
      ]);

      if (res.data?.data) {
        setTasks(res.data.data);
      } else if (Array.isArray(res.data)) {
        setTasks(res.data);
      }

      if (statsRes.data?.data) {
        setStats(statsRes.data.data);
      }
    } catch (err) {
      console.error('Failed to load tasks', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAgents = async () => {
    try {
      // Fetch real assignees from /tasks/assignees (role-aware endpoint from Firestore)
      const res = await api.get('/tasks/assignees');
      const list = res.data?.data || res.data || [];
      setAgents(list);

      if (isItAssistant) {
        // IT Assistant can only assign to themselves - auto-lock
        const selfAgent = list.find((a: any) => a.isSelf);
        if (selfAgent) setNewAssignedToId(selfAgent.id);
        else if (user) setNewAssignedToId(user.id);
      } else if (isItManager || isSysAdmin) {
        // Default new assignee to IT Assistant
        const asst = list.find((a: any) => a.role === 'IT_ASSISTANT');
        if (asst) setNewAssignedToId(asst.id);
        else if (list.length > 0) setNewAssignedToId(list[0].id);
      }
    } catch (err) {
      console.error('Failed to fetch assignable agents', err);
      // Fallback: try /users/agents
      try {
        const res = await api.get('/users/agents');
        const list = res.data?.data || res.data || [];
        setAgents(list);
      } catch (_) {}
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [dateFilter, selectedAssignee, selectedPriority, selectedCategory, selectedCompany, selectedDepartment]);

  useEffect(() => {
    fetchAgents();
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTasks();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    if (newStartDate && newEndDate && newEndDate < newStartDate) {
      alert('End date cannot be earlier than start date.');
      return;
    }

    try {
      setCreatingTask(true);
      const selectedAgent = agents.find((a) => a.id === newAssignedToId);

      await api.post('/tasks', {
        title: newTitle.trim(),
        description: newDescription.trim(),
        category: newCategory,
        company: newCompany,
        department: newDepartment,
        priority: newPriority,
        assignedToId: newAssignedToId || user?.id,
        assignedToName: selectedAgent?.displayName || user?.displayName,
        assignedToEmail: selectedAgent?.email || user?.email,
        assignedToRole: selectedAgent?.role || user?.role,
        startDate: newStartDate,
        endDate: newEndDate,
        dueDate: newEndDate,
        checklist: checklistItems,
      });

      setShowCreateModal(false);
      resetForm();
      fetchTasks();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to create task');
    } finally {
      setCreatingTask(false);
    }
  };

  const resetForm = () => {
    setNewTitle('');
    setNewDescription('');
    setNewCategory('Morning IT Routine & Health Check');
    setNewCompany('');
    setNewDepartment('');
    setNewPriority('MEDIUM');
    setNewStartDate(todayStr);
    setNewEndDate(todayStr);
    setChecklistItems([]);
    setNewChecklistText('');
  };

  const applyTemplate = (type: 'morning' | 'backup' | 'workstation') => {
    if (type === 'morning') {
      setNewTitle('Daily Morning Infrastructure & Service Health Check');
      setNewCategory('Morning IT Routine & Health Check');
      setNewPriority('HIGH');
      setChecklistItems([
        { id: '1', text: 'Verify core network switches & Wi-Fi controller status', done: false },
        { id: '2', text: 'Check FortiGate VPN gateway throughput & active tunnel count', done: false },
        { id: '3', text: 'Inspect server room ambient temperature & UPS battery telemetry', done: false },
        { id: '4', text: 'Verify email flow and Microsoft 365 tenant service health', done: false },
      ]);
    } else if (type === 'backup') {
      setNewTitle('Daily Backup Verification & Storage Health Audit');
      setNewCategory('Server & Backup Verification');
      setNewPriority('HIGH');
      setChecklistItems([
        { id: '1', text: 'Verify Synology NAS overnight snapshot completion', done: false },
        { id: '2', text: 'Confirm offsite Cloud backup synchronization', done: false },
        { id: '3', text: 'Check storage volume capacity & free disk threshold (>20%)', done: false },
      ]);
    } else if (type === 'workstation') {
      setNewTitle('New Staff Workstation Provisioning & Security Hardening');
      setNewCategory('Workstation & Hardware Setup');
      setNewPriority('MEDIUM');
      setChecklistItems([
        { id: '1', text: 'Deploy Windows 11 Enterprise corporate image', done: false },
        { id: '2', text: 'Join Active Directory domain & configure BitLocker encryption', done: false },
        { id: '3', text: 'Install Microsoft 365, Antivirus, and FortiClient VPN', done: false },
        { id: '4', text: 'Affix corporate ITAM asset barcode sticker', done: false },
      ]);
    }
  };

  const handleAddChecklistItem = () => {
    if (!newChecklistText.trim()) return;
    setChecklistItems([
      ...checklistItems,
      { id: Date.now().toString(), text: newChecklistText.trim(), done: false },
    ]);
    setNewChecklistText('');
  };

  const handleToggleChecklist = async (taskId: string, itemId: string, currentDone: boolean) => {
    try {
      await api.patch(`/tasks/${taskId}/checklist/${itemId}`, { done: !currentDone });
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id === taskId) {
            const updatedChecklist = (t.checklist || []).map((c) =>
              c.id === itemId ? { ...c, done: !currentDone } : c,
            );
            return { ...t, checklist: updatedChecklist };
          }
          return t;
        }),
      );
    } catch (err) {
      console.error('Failed to toggle checklist item', err);
    }
  };

  const handleStatusChange = async (taskId: string, newStatus: TaskStatus, notes?: string, blockReason?: string) => {
    try {
      await api.patch(`/tasks/${taskId}/status`, {
        status: newStatus,
        notes,
        blockReason,
      });
      setActionTaskId(null);
      setActionType(null);
      setActionNote('');
      fetchTasks();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update task status');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!confirm('Are you sure you want to delete this daily task?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete task');
    }
  };

  const toggleTaskExpanded = (id: string) => {
    setExpandedTaskIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Group tasks by status for Kanban Board
  const todoTasks = tasks.filter((t) => t.status === 'TODO');
  const inProgressTasks = tasks.filter((t) => t.status === 'IN_PROGRESS');
  const blockedTasks = tasks.filter((t) => t.status === 'BLOCKED');
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED');

  return (
    <div className="space-y-6 font-['Inter',sans-serif]">
      {/* 1. Header with Role Telemetry & Action Buttons */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-950 text-blue-300 border border-blue-800">
              IT DAILY OPERATIONS
            </span>
            <span className="text-xs text-slate-400">•</span>
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Connected to Cloud Firestore (sci-ticketing)
            </span>
          </div>

          <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <span>Daily Operational Tasks & Checklists</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isItManager
              ? 'Delegate maintenance routines, verify checklist execution, and monitor IT Assistant throughput.'
              : isItAssistant
              ? 'Execute scheduled maintenance routines, update task progress, and log daily checklist resolutions.'
              : 'Global IT daily operations monitor and scheduled maintenance board.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={() => setShowCreateModal(true)}
            variant="primary"
            size="sm"
            className="shadow-sm"
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            <span>Create Daily Task</span>
          </Button>
        </div>
      </div>

      {/* 2. Today's Operational Telemetry Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
            Scheduled Today
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-slate-900">
              {stats?.today?.total || tasks.length}
            </span>
            <Calendar className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Active daily roster</p>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider block">
            Completed Today
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-emerald-600">
              {stats?.today?.completed || completedTasks.length}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-[10px] text-emerald-600 font-medium mt-1">
            {stats?.today?.completionRate || (tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : 0)}% completion rate
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[11px] font-semibold text-blue-700 uppercase tracking-wider block">
            In Progress
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-blue-600">
              {stats?.today?.inProgress || inProgressTasks.length}
            </span>
            <Clock className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-[10px] text-blue-500 mt-1">Actively underway</p>
        </div>

        <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider block">
            To Do / Pending
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-amber-600">
              {stats?.today?.todo || todoTasks.length}
            </span>
            <CheckSquare className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-[10px] text-amber-600 mt-1">Queued for execution</p>
        </div>

        <div className="col-span-2 sm:col-span-1 p-3.5 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[11px] font-semibold text-rose-700 uppercase tracking-wider block">
            Blocked / Impediments
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold text-rose-600">
              {stats?.today?.blocked || blockedTasks.length}
            </span>
            <AlertCircle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-[10px] text-rose-500 mt-1">Requiring supervisor attention</p>
        </div>
      </div>

      {/* 3. Filter Toolbar */}
      <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs">
        {/* Date Presets */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          <button
            onClick={() => setDateFilter('today')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap',
              dateFilter === 'today'
                ? 'bg-blue-600 text-white font-semibold shadow-sm'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            Today ({todayStr})
          </button>
          <button
            onClick={() => setDateFilter('tomorrow')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap',
              dateFilter === 'tomorrow'
                ? 'bg-blue-600 text-white font-semibold shadow-sm'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            Tomorrow
          </button>
          <button
            onClick={() => setDateFilter('all')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap',
              dateFilter === 'all'
                ? 'bg-blue-600 text-white font-semibold shadow-sm'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            All Dates ({tasks.length})
          </button>
        </div>

        {/* Dropdown Filters */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:flex-wrap w-full md:w-auto">
          {/* Assignee Filter - Hidden for IT Assistant (they only see own tasks) */}
          {!isItAssistant && (
            <select
              value={selectedAssignee}
              onChange={(e) => setSelectedAssignee(e.target.value)}
              className="w-full sm:w-auto p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">Assignee: All Team</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label || `${a.displayName} (${a.role})`}
                </option>
              ))}
            </select>
          )}
          {isItAssistant && (
            <span className="col-span-2 sm:col-span-1 px-2 py-1.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 font-semibold flex items-center gap-1.5">
              <User className="w-3 h-3 shrink-0" />
              <span className="truncate">My Assigned Tasks ({user?.displayName})</span>
            </span>
          )}

          {/* Company Filter */}
          <select
            value={selectedCompany}
            onChange={(e) => {
              setSelectedCompany(e.target.value);
              setSelectedDepartment('all');
            }}
            className="w-full sm:w-auto p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 sm:max-w-[160px]"
          >
            <option value="all">Company: All</option>
            {COMPANY_DEPARTMENT_DATA.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Department Filter */}
          <select
            value={selectedDepartment}
            onChange={(e) => setSelectedDepartment(e.target.value)}
            className="w-full sm:w-auto p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 sm:max-w-[170px]"
          >
            <option value="all">Department: All</option>
            {filterDepartmentOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          {/* Priority Filter */}
          <select
            value={selectedPriority}
            onChange={(e) => setSelectedPriority(e.target.value)}
            className="w-full sm:w-auto p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="all">Priority: All</option>
            <option value="HIGH">High Priority</option>
            <option value="MEDIUM">Medium Priority</option>
            <option value="LOW">Low Priority</option>
          </select>

          {/* Search Box */}
          <form onSubmit={handleSearchSubmit} className="relative flex items-center col-span-2 sm:col-span-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full sm:w-44 pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </form>
        </div>
      </div>

      {/* 4. Kanban 4-Column Workflow Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Column 1: TO DO */}
        <TaskColumn
          title="To Do / Scheduled"
          badgeColor="bg-slate-200 text-slate-700"
          count={todoTasks.length}
          tasks={todoTasks}
          onStatusChange={handleStatusChange}
          onDelete={handleDeleteTask}
          onToggleChecklist={handleToggleChecklist}
          expandedMap={expandedTaskIds}
          onToggleExpand={toggleTaskExpanded}
          onOpenCompleteModal={(id) => {
            setActionTaskId(id);
            setActionType('complete');
          }}
          onOpenBlockModal={(id) => {
            setActionTaskId(id);
            setActionType('block');
          }}
          isManager={isItManager || isSysAdmin}
        />

        {/* Column 2: IN PROGRESS */}
        <TaskColumn
          title="In Progress"
          badgeColor="bg-blue-100 text-blue-800 border border-blue-200"
          count={inProgressTasks.length}
          tasks={inProgressTasks}
          onStatusChange={handleStatusChange}
          onDelete={handleDeleteTask}
          onToggleChecklist={handleToggleChecklist}
          expandedMap={expandedTaskIds}
          onToggleExpand={toggleTaskExpanded}
          onOpenCompleteModal={(id) => {
            setActionTaskId(id);
            setActionType('complete');
          }}
          onOpenBlockModal={(id) => {
            setActionTaskId(id);
            setActionType('block');
          }}
          isManager={isItManager || isSysAdmin}
        />

        {/* Column 3: BLOCKED */}
        <TaskColumn
          title="Blocked / Blockers"
          badgeColor="bg-rose-100 text-rose-800 border border-rose-200"
          count={blockedTasks.length}
          tasks={blockedTasks}
          onStatusChange={handleStatusChange}
          onDelete={handleDeleteTask}
          onToggleChecklist={handleToggleChecklist}
          expandedMap={expandedTaskIds}
          onToggleExpand={toggleTaskExpanded}
          onOpenCompleteModal={(id) => {
            setActionTaskId(id);
            setActionType('complete');
          }}
          onOpenBlockModal={(id) => {
            setActionTaskId(id);
            setActionType('block');
          }}
          isManager={isItManager || isSysAdmin}
        />

        {/* Column 4: COMPLETED */}
        <TaskColumn
          title="Completed & Verified"
          badgeColor="bg-emerald-100 text-emerald-800 border border-emerald-200"
          count={completedTasks.length}
          tasks={completedTasks}
          onStatusChange={handleStatusChange}
          onDelete={handleDeleteTask}
          onToggleChecklist={handleToggleChecklist}
          expandedMap={expandedTaskIds}
          onToggleExpand={toggleTaskExpanded}
          onOpenCompleteModal={(id) => {
            setActionTaskId(id);
            setActionType('complete');
          }}
          onOpenBlockModal={(id) => {
            setActionTaskId(id);
            setActionType('block');
          }}
          isManager={isItManager || isSysAdmin}
        />
      </div>

      {/* 5. CREATE TASK MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Create Daily Operational Task</h3>
                <p className="text-[11px] text-slate-500">
                  {isItAssistant
                    ? 'Create a daily task for yourself. Tasks are auto-assigned to you.'
                    : 'Assign maintenance routine or daily task to IT Assistant or self.'}
                </p>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Template Buttons */}
            <div className="px-6 pt-3 pb-1 bg-blue-50/50 border-b border-blue-100 flex items-center gap-2 overflow-x-auto text-[11px]">
              <span className="font-semibold text-blue-900 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                Templates:
              </span>
              <button
                type="button"
                onClick={() => applyTemplate('morning')}
                className="px-2 py-1 bg-white border border-blue-200 rounded-md text-blue-700 hover:bg-blue-50 font-medium whitespace-nowrap shadow-2xs"
              >
                Morning Infrastructure
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('backup')}
                className="px-2 py-1 bg-white border border-blue-200 rounded-md text-blue-700 hover:bg-blue-50 font-medium whitespace-nowrap shadow-2xs"
              >
                Backup & Storage Audit
              </button>
              <button
                type="button"
                onClick={() => applyTemplate('workstation')}
                className="px-2 py-1 bg-white border border-blue-200 rounded-md text-blue-700 hover:bg-blue-50 font-medium whitespace-nowrap shadow-2xs"
              >
                Workstation Provisioning
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateTask} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Task Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Inspect FortiGate VPN & verify backup snapshots"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description & Scope</label>
                <textarea
                  rows={2}
                  placeholder="Specific details, server targets, or troubleshooting instructions..."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Company</label>
                  <select
                    value={newCompany}
                    onChange={(e) => {
                      const nextComp = e.target.value;
                      setNewCompany(nextComp);
                      const nextDepts = nextComp
                        ? getCompanyByName(nextComp)?.departments.map((d) => d.name) || []
                        : [];
                      if (newDepartment && nextComp && !nextDepts.includes(newDepartment)) {
                        setNewDepartment('');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">All Companies (Group-Wide)</option>
                    {COMPANY_DEPARTMENT_DATA.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Department</label>
                  <select
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">All Departments / General</option>
                    {createDepartmentOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="HIGH">High (Urgent Attention)</option>
                    <option value="MEDIUM">Medium (Standard Routine)</option>
                    <option value="LOW">Low (Secondary Routine)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Assignee</label>
                {isItAssistant ? (
                  /* IT Assistant: Locked to self - read only */
                  <div className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-700 flex items-center gap-2 cursor-not-allowed">
                    <div className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[9px]">
                      {user?.displayName?.[0] || 'A'}
                    </div>
                    <span className="font-medium">{user?.displayName || 'Myself'}</span>
                    <span className="text-[10px] text-slate-400 ml-auto">(IT Assistant - Myself)</span>
                  </div>
                ) : (
                  /* IT Manager / SysAdmin: Choose from real DB agents */
                  <select
                    value={newAssignedToId}
                    onChange={(e) => setNewAssignedToId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label || `${a.displayName} (${a.role})`}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Start Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={newStartDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setNewStartDate(nextStart);
                      if (newEndDate && nextStart && newEndDate < nextStart) {
                        setNewEndDate(nextStart);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    End Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={newStartDate}
                    value={newEndDate}
                    onChange={(e) => setNewEndDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Subtask Checklist Builder */}
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Subtask Checklist ({checklistItems.length} items)
                </label>
                <div className="space-y-1.5 mb-2">
                  {checklistItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-400">#{idx + 1}</span>
                        <span className="text-slate-800">{item.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setChecklistItems(checklistItems.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-red-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add checklist subtask (e.g. Test ping 8.8.8.8)..."
                    value={newChecklistText}
                    onChange={(e) => setNewChecklistText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddChecklistItem();
                      }
                    }}
                    className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddChecklistItem}
                  >
                    Add
                  </Button>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={creatingTask}>
                  Create &amp; Assign Task
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. STATUS ACTION MODAL (Complete or Block with Note) */}
      {actionTaskId && actionType && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-sm font-bold text-slate-900 mb-1 flex items-center gap-2">
              {actionType === 'complete' ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Mark Task as Completed</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-rose-600" />
                  <span>Report Task as Blocked</span>
                </>
              )}
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              {actionType === 'complete'
                ? 'Provide resolution comments or summary of actions taken.'
                : 'Explain the root impediment, missing credentials, or pending vendor action.'}
            </p>

            <textarea
              rows={3}
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              placeholder={
                actionType === 'complete'
                  ? 'e.g. Successfully inspected switches. All green. No anomalies.'
                  : 'e.g. Waiting on ISP technician to replace optic fiber cable on switch port 2.'
              }
              className="w-full p-2.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            />

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActionTaskId(null);
                  setActionType(null);
                  setActionNote('');
                }}
              >
                Cancel
              </Button>
              <Button
                variant={actionType === 'complete' ? 'primary' : 'danger'}
                size="sm"
                onClick={() => {
                  if (actionType === 'complete') {
                    handleStatusChange(actionTaskId, 'COMPLETED', actionNote);
                  } else {
                    handleStatusChange(actionTaskId, 'BLOCKED', undefined, actionNote);
                  }
                }}
              >
                {actionType === 'complete' ? 'Confirm Completion' : 'Mark as Blocked'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface TaskColumnProps {
  title: string;
  badgeColor: string;
  count: number;
  tasks: DailyTask[];
  onStatusChange: (id: string, status: TaskStatus) => void;
  onDelete: (id: string) => void;
  onToggleChecklist: (taskId: string, itemId: string, done: boolean) => void;
  expandedMap: Record<string, boolean>;
  onToggleExpand: (id: string) => void;
  onOpenCompleteModal: (id: string) => void;
  onOpenBlockModal: (id: string) => void;
  isManager: boolean;
}

function TaskColumn({
  title,
  badgeColor,
  count,
  tasks,
  onStatusChange,
  onDelete,
  onToggleChecklist,
  expandedMap,
  onToggleExpand,
  onOpenCompleteModal,
  onOpenBlockModal,
  isManager,
}: TaskColumnProps) {
  return (
    <div className="bg-slate-100/70 border border-slate-200/80 rounded-2xl p-3 flex flex-col min-h-[160px] md:min-h-[500px]">
      {/* Column Header */}
      <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-200/80">
        <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
          <span>{title}</span>
        </h3>
        <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full', badgeColor)}>
          {count}
        </span>
      </div>

      {/* Task Cards Container */}
      <div className="flex-1 space-y-2.5 overflow-y-auto">
        {tasks.length === 0 ? (
          <div className="h-32 flex flex-col items-center justify-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
            <span>No tasks in this state</span>
          </div>
        ) : (
          tasks.map((task) => {
            const isExpanded = expandedMap[task.id];
            const checklist = task.checklist || [];
            const doneItems = checklist.filter((c) => c.done).length;

            return (
              <div
                key={task.id}
                className="bg-white rounded-xl border border-slate-200 shadow-xs hover:shadow-sm transition-all p-3 space-y-2.5"
              >
                {/* Card Top: Badges & Actions */}
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">
                      {task.taskNumber}
                    </span>
                    <span
                      className={cn(
                        'font-bold px-1.5 py-0.5 rounded',
                        task.priority === 'HIGH'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : task.priority === 'MEDIUM'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-slate-50 text-slate-600 border border-slate-200',
                      )}
                    >
                      {task.priority}
                    </span>
                  </div>

                  {isManager && (
                    <button
                      onClick={() => onDelete(task.id)}
                      title="Delete Task"
                      className="text-slate-300 hover:text-red-500 p-0.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Title & Category */}
                <div>
                  <h4 className="text-xs font-bold text-slate-900 leading-snug">
                    {task.title}
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    <span className="inline-block text-[10px] text-slate-500 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                      {task.category}
                    </span>
                    {(task.company || task.department) && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                        <Building2 className="w-2.5 h-2.5" />
                        {task.company || 'All Companies'}
                        {task.department ? ` • ${task.department}` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {/* Description if present */}
                {task.description && (
                  <p className="text-[11px] text-slate-600 leading-relaxed line-clamp-2">
                    {task.description}
                  </p>
                )}

                {/* Block Reason Warning if BLOCKED */}
                {task.status === 'BLOCKED' && task.blockReason && (
                  <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-[10px] space-y-0.5">
                    <span className="font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 text-rose-600" />
                      Blocker Reported:
                    </span>
                    <p className="italic">{task.blockReason}</p>
                  </div>
                )}

                {/* Completion Note if COMPLETED */}
                {task.status === 'COMPLETED' && task.completionNotes && (
                  <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] space-y-0.5">
                    <span className="font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Resolution Summary:
                    </span>
                    <p className="italic">{task.completionNotes}</p>
                  </div>
                )}

                {/* Checklist Section */}
                {checklist.length > 0 && (
                  <div className="border-t border-slate-100 pt-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onToggleExpand(task.id)}
                      className="w-full flex items-center justify-between text-slate-600 hover:text-slate-900"
                    >
                      <span className="font-semibold text-[10px] uppercase text-slate-400">
                        Checklist ({doneItems}/{checklist.length})
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3 h-3 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3 h-3 text-slate-400" />
                      )}
                    </button>

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round((doneItems / checklist.length) * 100)}%`,
                        }}
                      />
                    </div>

                    {/* Expanded Checklist Items */}
                    {isExpanded && (
                      <div className="space-y-1.5 mt-2">
                        {checklist.map((item) => (
                          <label
                            key={item.id}
                            className="flex items-start gap-2 p-1.5 rounded hover:bg-slate-50 cursor-pointer select-none text-[11px]"
                          >
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() => onToggleChecklist(task.id, item.id, item.done)}
                              className="mt-0.5 h-3.5 w-3.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300"
                            />
                            <span
                              className={cn(
                                'text-slate-700 leading-snug',
                                item.done && 'line-through text-slate-400',
                              )}
                            >
                              {item.text}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Card Bottom: Assignee & Date */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <div className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[9px]">
                      {task.assignedToName?.[0] || 'A'}
                    </div>
                    <span className="font-semibold text-slate-700 truncate max-w-[90px]">
                      {task.assignedToName}
                    </span>
                  </div>

                  <span className="text-slate-400">
                    {task.startDate && task.endDate && task.startDate !== task.endDate
                      ? `${task.startDate} → ${task.endDate}`
                      : task.startDate || task.endDate || task.dueDate}
                  </span>
                </div>

                {/* Workflow Execution Action Buttons */}
                <div className="pt-1 flex items-center gap-1.5">
                  {task.status === 'TODO' && (
                    <button
                      onClick={() => onStatusChange(task.id, 'IN_PROGRESS')}
                      className="flex-1 py-1 px-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px] flex items-center justify-center gap-1 transition-colors"
                    >
                      <Play className="w-3 h-3" />
                      <span>Start Task</span>
                    </button>
                  )}

                  {task.status === 'IN_PROGRESS' && (
                    <>
                      <button
                        onClick={() => onOpenCompleteModal(task.id)}
                        className="flex-1 py-1 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] flex items-center justify-center gap-1 shadow-2xs transition-colors"
                      >
                        <Check className="w-3 h-3" />
                        <span>Complete</span>
                      </button>
                      <button
                        onClick={() => onOpenBlockModal(task.id)}
                        className="py-1 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] flex items-center justify-center gap-1 transition-colors"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>Block</span>
                      </button>
                    </>
                  )}

                  {task.status === 'BLOCKED' && (
                    <button
                      onClick={() => onStatusChange(task.id, 'IN_PROGRESS')}
                      className="flex-1 py-1 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] flex items-center justify-center gap-1 shadow-2xs transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Unblock &amp; Resume</span>
                    </button>
                  )}

                  {task.status === 'COMPLETED' && (
                    <button
                      onClick={() => onStatusChange(task.id, 'IN_PROGRESS')}
                      className="w-full py-1 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium text-[10px] flex items-center justify-center gap-1 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reopen Task</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

