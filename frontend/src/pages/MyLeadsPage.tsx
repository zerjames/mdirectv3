import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Loader2,
  Shield,
  ArrowRightLeft,
  ArrowUpDown,
  Calendar,
  SlidersHorizontal,
  RotateCcw,
  CheckCircle2,
  CheckSquare,
  Crosshair,
  ArrowRight,
  X,
  Layers,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  api,
  AssignableRm,
  formatDateID,
  formatIDR,
  isAbortError,
  Lead,
  LeadBoardResponse,
  LeadBoardStaff,
  reportApiError,
  User,
} from '../api';
import { CustomerLeadCard, groupCustomerLeads, isLeadEligible } from '../components/CustomerLeadCard';
import { BatchActivityModal } from '../components/BatchActivityModal';
import { FollowUpProgress } from '../components/FollowUpProgress';
import { BulkReassignModal } from '../components/BulkReassignModal';
import {
  getDateKeyInTimeZone,
  MyLeadsQuickFilter,
  resolveWorkSchedule,
} from '../utils/displayFormat';

type StageKey = 'Open' | 'Pending' | 'Closed';
type ColumnOrderMode = 'open-first' | 'pending-first';
type GroupByKey = 'none' | 'leadsType' | 'segment' | 'product' | 'channel' | 'source';
type LeadSortBy = 'priority' | 'date-desc' | 'date-asc' | 'due-asc';

interface MyLeadsPageProps {
  mode: 'my' | 'downline';
  user?: User;
  downlineNik?: string;
  initialQuickFilter?: MyLeadsQuickFilter;
  onQuickFilterChange?: (qf: MyLeadsQuickFilter) => void;
  onSummaryChange?: (total: number, totalAmount: number) => void;
  onEligibleCountChange?: (count: number) => void;
  onNewLead: () => void;
  followUpSignal?: number;
  onOpenLead: (leadId: string) => void;
  onBackToTeam?: () => void;
  onStaffLoaded?: (staff: User) => void;
}

const STAGE_META: Record<
  StageKey,
  {
    label: string;
    subtitle: string;
    dotClass: string;
    columnClass: string;
    headerClass: string;
    titleClass: string;
    counterClass: string;
    amountClass: string;
    cardClass: string;
    groupHeaderClass: string;
    groupBadgeClass: string;
    activeTabClass: string;
    inactiveTabClass: string;
    emptyText: string;
  }
> = {
  Open: {
    label: 'Open',
    subtitle: 'Prospek baru & belum follow up',
    dotClass: 'bg-[#5B2C91]',
    columnClass: 'bg-[#FAF8FD] border-[#DDD6FE]',
    headerClass: 'bg-[#F4EFFB] border-b border-[#DDD6FE]',
    titleClass: 'text-[#3B1A66]',
    counterClass: 'bg-white border border-[#DDD6FE] text-[#5B2C91]',
    amountClass: 'text-[#5B2C91]',
    cardClass: 'border-[#DDD6FE] border-l-[3px] border-l-[#5B2C91] hover:border-[#5B2C91]/70',
    groupHeaderClass: 'bg-[#F3ECFC] border-[#DDD6FE] text-[#4C1D95]',
    groupBadgeClass: 'bg-white border border-[#DDD6FE] text-[#5B2C91]',
    activeTabClass: 'bg-[#5B2C91] border-[#5B2C91] text-white',
    inactiveTabClass: 'bg-[#FAF8FD] border-[#DDD6FE] text-[#5B2C91] hover:bg-[#EDE9FE]',
    emptyText: 'Belum ada lead pada tahap Open.',
  },
  Pending: {
    label: 'Pending',
    subtitle: 'Dalam proses tindak lanjut',
    dotClass: 'bg-[#C59B48]',
    columnClass: 'bg-[#FFFDF5] border-[#F3D58D]',
    headerClass: 'bg-[#FEF7E0] border-b border-[#F3D58D]',
    titleClass: 'text-[#7C5310]',
    counterClass: 'bg-white border border-[#F3D58D] text-[#9A6B1E]',
    amountClass: 'text-[#9A6B1E]',
    cardClass: 'border-[#F3D58D] border-l-[3px] border-l-[#C59B48] hover:border-[#C59B48]',
    groupHeaderClass: 'bg-[#FDF4D7] border-[#F3D58D] text-[#7C5310]',
    groupBadgeClass: 'bg-white border border-[#F3D58D] text-[#9A6B1E]',
    activeTabClass: 'bg-[#C59B48] border-[#C59B48] text-white',
    inactiveTabClass: 'bg-[#FFFDF5] border-[#F3D58D] text-[#9A6B1E] hover:bg-[#FEF3C7]',
    emptyText: 'Belum ada lead pada tahap Pending.',
  },
  Closed: {
    label: 'Closed',
    subtitle: 'Dikelompokkan berdasarkan tanggal',
    dotClass: 'bg-[#059669]',
    columnClass: 'bg-[#F0FDF4] border-[#BBF7D0]',
    headerClass: 'bg-[#E3FAEC] border-b border-[#BBF7D0]',
    titleClass: 'text-[#065F46]',
    counterClass: 'bg-white border border-[#BBF7D0] text-[#059669]',
    amountClass: 'text-[#059669]',
    cardClass: 'border-[#BBF7D0] border-l-[3px] border-l-[#059669] hover:border-[#059669]/70',
    groupHeaderClass: 'bg-[#DCFCE7] border-[#BBF7D0] text-[#065F46]',
    groupBadgeClass: 'bg-white border border-[#BBF7D0] text-[#059669]',
    activeTabClass: 'bg-[#059669] border-[#059669] text-white',
    inactiveTabClass: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#059669] hover:bg-[#DCFCE7]',
    emptyText: 'Belum ada lead yang ditutup.',
  },
};

const EMPTY_BOARD: LeadBoardResponse = {
  columns: {
    Open: { stage: 'Open', count: 0, subtotalAmount: 0, items: [], groups: [] },
    Pending: { stage: 'Pending', count: 0, subtotalAmount: 0, items: [], groups: [] },
    Closed: { stage: 'Closed', count: 0, subtotalAmount: 0, items: [], groups: [] },
  },
  quickFilterCounts: { all: 0, followUp: 0, overdue: 0, priority: 0 },
  summary: {
    total: 0,
    totalAmount: 0,
    overdueCount: 0,
    activeOpenPendingCount: 0,
    isPastArchiveDateFilter: false,
  },
  availableSources: [],
  staff: null,
};

export function MyLeadsPage({
  mode,
  user,
  downlineNik,
  initialQuickFilter = 'all',
  onQuickFilterChange,
  onSummaryChange,
  onEligibleCountChange,
  onNewLead,
  followUpSignal,
  onOpenLead,
  onBackToTeam: _onBackToTeam,
  onStaffLoaded,
}: MyLeadsPageProps) {
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityCustomerId, setActivityCustomerId] = useState<string>();
  const [selectionMode, setSelectionMode] = useState<boolean>(false);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [highlightedLeadId, setHighlightedLeadId] = useState<string | null>(null);
  const [jumpCursor, setJumpCursor] = useState<number>(0);
  const [channelFilter, setChannelFilter] = useState('ALL');
  const followUpSignalSeen = useRef(followUpSignal || 0);
  const highlightTimerRef = useRef<number | null>(null);
  const [board, setBoard] = useState<LeadBoardResponse>(EMPTY_BOARD);
  const [rmOptions, setRmOptions] = useState<AssignableRm[]>([]);
  const [loadingRms, setLoadingRms] = useState(false);
  const [reassignTargetLead, setReassignTargetLead] = useState<Lead | null>(null);
  const [reassignRmId, setReassignRmId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [reassignSubmitting, setReassignSubmitting] = useState(false);
  const [reassignError, setReassignError] = useState('');
  const [reassignNotice, setReassignNotice] = useState('');
  const [bulkReassignOpen, setBulkReassignOpen] = useState(false);

  const [quickFilter, setQuickFilter] = useState<MyLeadsQuickFilter>(initialQuickFilter);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [groupBy, setGroupBy] = useState<GroupByKey>('none');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [sortBy, setSortBy] = useState<LeadSortBy>('priority');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [columnOrder, setColumnOrder] = useState<ColumnOrderMode>('open-first');
  const [filterPanelOpen, setFilterPanelOpen] = useState<boolean>(false);
  const [mobileDateOpen, setMobileDateOpen] = useState<boolean>(false);
  const [mobileStage, setMobileStage] = useState<StageKey>('Open');
  const [loading, setLoading] = useState<boolean>(true);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Preserve selectionMode and selectedLeadIds across search & filter changes; only reset on scope switch
  useEffect(() => {
    setSelectedLeadIds([]);
    setSelectionMode(false);
    setHighlightedLeadId(null);
    setJumpCursor(0);
  }, [mode, downlineNik]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileDateRef = useRef<HTMLDivElement | null>(null);
  const onStaffLoadedRef = useRef(onStaffLoaded);
  onStaffLoadedRef.current = onStaffLoaded;

  const branchTimeZone = useMemo(() => resolveWorkSchedule(user, null).timezone, [user]);
  const todayKey = useMemo(() => getDateKeyInTimeZone(new Date(), branchTimeZone), [branchTimeZone]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    if (!filterPanelOpen) return;
    function handleOutside(e: MouseEvent) {
      if (window.innerWidth < 1024) return;
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterPanelOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setFilterPanelOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [filterPanelOpen]);

  useEffect(() => {
    if (!mobileDateOpen) return;
    function handleOutside(e: MouseEvent) {
      if (mobileDateRef.current && !mobileDateRef.current.contains(e.target as Node)) {
        setMobileDateOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileDateOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [mobileDateOpen]);

  useEffect(() => {
    setQuickFilter(initialQuickFilter);
  }, [initialQuickFilter]);

  useEffect(() => {
    setStatusFilter('ALL');
    setSourceFilter('ALL');
    setChannelFilter('ALL');
    setSelectedDate('');
    setSortBy('priority');
    setSearchQuery('');
    setDebouncedSearch('');
    setReassignNotice('');
    setReassignTargetLead(null);
    if (mode === 'downline') {
      setQuickFilter('all');
    }
  }, [mode, downlineNik]);

  // Fetch directly from PostgreSQL-backed GET /api/v1/leads/board with AbortController
  useEffect(() => {
    if (mode === 'downline' && !downlineNik) return;
    const controller = new AbortController();
    setLoading(true);

    api
      .leadsBoard(
        {
          scope: mode === 'downline' ? 'downline' : 'my',
          memberId: mode === 'downline' ? downlineNik : undefined,
          quickFilter,
          status: statusFilter,
          source: sourceFilter,
          channel: channelFilter,
          search: debouncedSearch || undefined,
          datePreset: selectedDate ? 'custom' : 'today',
          endDate: selectedDate || undefined,
          groupBy,
          sort: sortBy,
        },
        { signal: controller.signal }
      )
      .then((res) => {
        const safe = res || EMPTY_BOARD;
        setBoard(safe);
        if (mode === 'downline' && safe.staff) {
          onStaffLoadedRef.current?.({
            userId: safe.staff.userId,
            username: safe.staff.username || safe.staff.salesAccount,
            salesAccount: safe.staff.salesAccount,
            nik: safe.staff.nik,
            name: safe.staff.name,
            position: safe.staff.position,
            unitId: safe.staff.unitId,
            unitCode: safe.staff.unitCode,
            unitName: safe.staff.unitName,
            region: safe.staff.region,
            role: safe.staff.role,
            mktCodes: safe.staff.unitCode || safe.staff.salesAccount,
            attendanceToday: safe.staff.attendanceToday,
          });
        }
      })
      .catch((error) => {
        if (!isAbortError(error)) reportApiError(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [
    mode,
    downlineNik,
    quickFilter,
    statusFilter,
    sourceFilter,
    channelFilter,
    debouncedSearch,
    selectedDate,
    groupBy,
    sortBy,
    reloadNonce,
  ]);

  const orderedStages: StageKey[] = useMemo(
    () => (columnOrder === 'open-first' ? ['Open', 'Pending', 'Closed'] : ['Pending', 'Open', 'Closed']),
    [columnOrder]
  );

  const staff: LeadBoardStaff | null = board.staff || null;
  const columns = board.columns || EMPTY_BOARD.columns;
  const quickFilterCounts = board.quickFilterCounts || EMPTY_BOARD.quickFilterCounts;
  const summaryStats = board.summary || EMPTY_BOARD.summary;
  const knownSources = board.availableSources || [];

  const canQuickReassign = Boolean(
    mode === 'downline' &&
      staff &&
      staff.role === 'RM' &&
      (!user || user.canMonitorTeam || user.role === 'SPV' || user.role === 'HQ')
  );

  const isStaffOnLeave = Boolean(staff?.onLeave);
  const activeOpenPendingCount = Number(summaryStats.activeOpenPendingCount ?? 0);
  const eligibleLeadCount = useMemo(() => {
    const allItems = [
      ...(columns.Open?.items || []),
      ...(columns.Pending?.items || []),
      ...(columns.Closed?.items || []),
    ];
    return allItems.filter((lead) => isLeadEligible(lead, todayKey)).length;
  }, [columns, todayKey]);

  useEffect(() => {
    onEligibleCountChange?.(eligibleLeadCount);
  }, [eligibleLeadCount, onEligibleCountChange]);

  useEffect(() => {
    if (followUpSignal !== undefined && followUpSignal !== followUpSignalSeen.current) {
      followUpSignalSeen.current = followUpSignal;
      if (mode !== 'my') return;
      if (!selectionMode) {
        if (eligibleLeadCount > 0) {
          setSelectionMode(true);
        }
      } else if (selectedLeadIds.length > 0) {
        setActivityCustomerId(undefined);
        setActivityOpen(true);
      } else {
        setSelectionMode(false);
      }
    }
  }, [followUpSignal, mode, selectionMode, selectedLeadIds.length, eligibleLeadCount]);

  useEffect(() => {
    if (!canQuickReassign) {
      setRmOptions([]);
      return;
    }
    let active = true;
    setLoadingRms(true);
    api
      .assignableRms()
      .then((list) => {
        if (active) setRmOptions(list);
      })
      .catch((error) => {
        if (active) {
          setRmOptions([]);
          reportApiError(error);
        }
      })
      .finally(() => {
        if (active) setLoadingRms(false);
      });
    return () => {
      active = false;
    };
  }, [canQuickReassign]);

  useEffect(() => {
    onSummaryChange?.(summaryStats.total, summaryStats.totalAmount);
  }, [summaryStats.total, summaryStats.totalAmount, onSummaryChange]);

  useEffect(() => {
    if (quickFilter !== 'overdue') return;
    if ((columns[mobileStage]?.count ?? 0) > 0) return;
    const firstWithItems = orderedStages.find((st) => (columns[st]?.count ?? 0) > 0);
    if (firstWithItems) setMobileStage(firstWithItems);
  }, [quickFilter, columns, mobileStage, orderedStages]);

  useEffect(() => {
    setCollapsedGroups({});
  }, [groupBy, mode, downlineNik]);

  async function openReassignModal(lead: Lead) {
    try {
      const detail = await api.leadDetail(lead.leadId);
      if (!detail.canReassign) {
        window.alert('Anda tidak memiliki akses memindahkan lead ini.');
        return;
      }
      setReassignTargetLead(detail.lead);
      setReassignRmId('');
      setReassignReason('');
      setReassignError('');
    } catch (error) {
      reportApiError(error);
    }
  }

  function closeReassignModal() {
    if (reassignSubmitting) return;
    setReassignTargetLead(null);
    setReassignRmId('');
    setReassignReason('');
    setReassignError('');
  }

  async function handleQuickReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!reassignTargetLead) return;
    if (!reassignRmId) {
      setReassignError('Silakan pilih akun RM tujuan terlebih dahulu.');
      return;
    }
    setReassignSubmitting(true);
    setReassignError('');
    try {
      const res = await api.reassignLead(reassignTargetLead.leadId, {
        targetUserId: reassignRmId,
        reason: reassignReason.trim() || undefined,
      });
      setReassignNotice(
        `${reassignTargetLead.clientName}: ${res.message} Riwayat pemindahan otomatis tercatat pada Pipeline History.`
      );
      setReassignTargetLead(null);
      setReassignRmId('');
      setReassignReason('');
      setReloadNonce((n) => n + 1);
    } catch (err: unknown) {
      setReassignError(err instanceof Error ? err.message : 'Gagal memindahkan lead ke RM tujuan.');
    } finally {
      setReassignSubmitting(false);
    }
  }

  function handleChangeReferenceDate(nextDate: string) {
    if (!nextDate || nextDate === todayKey) {
      setSelectedDate('');
      return;
    }
    setSelectedDate(nextDate);
  }

  const advancedFilterCount = useMemo(() => {
    let n = 0;
    if (sortBy !== 'priority') n += 1;
    if (statusFilter !== 'ALL') n += 1;
    if (sourceFilter !== 'ALL') n += 1;
    if (channelFilter !== 'ALL') n += 1;
    if (groupBy !== 'none') n += 1;
    if (columnOrder !== 'open-first') n += 1;
    return n;
  }, [sortBy, statusFilter, sourceFilter, channelFilter, groupBy, columnOrder]);

  const isDateFilterActive = Boolean(selectedDate && selectedDate !== todayKey);
  const effectiveAsOfDate = useMemo(
    () => selectedDate || board.asOfDate || todayKey,
    [selectedDate, board.asOfDate, todayKey]
  );

  const formattedAsOfDate = useMemo(
    () => formatDateID(`${effectiveAsOfDate}T12:00:00`),
    [effectiveAsOfDate]
  );

  const formattedAsOfShortDate = useMemo(() => {
    const d = new Date(`${effectiveAsOfDate}T12:00:00`);
    if (Number.isNaN(d.getTime())) return effectiveAsOfDate;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }).replace(/\./g, '');
  }, [effectiveAsOfDate]);

  const isSearchDebouncing = searchQuery.trim() !== debouncedSearch;
  const isBoardLoading = loading || isSearchDebouncing;

  const hasActiveFilters =
    quickFilter !== 'all' ||
    advancedFilterCount > 0 ||
    isDateFilterActive ||
    searchQuery.trim().length > 0;

  function handleSelectQuickFilter(next: MyLeadsQuickFilter) {
    setQuickFilter(next);
    onQuickFilterChange?.(next);
    if (next === 'follow-up' && mobileStage === 'Closed') {
      setMobileStage('Open');
    }
  }

  function toggleGroupCollapse(groupKey: string) {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  }

  function handleResetFilters() {
    setQuickFilter('all');
    onQuickFilterChange?.('all');
    setStatusFilter('ALL');
    setSourceFilter('ALL');
    setChannelFilter('ALL');
    setGroupBy('none');
    setCollapsedGroups({});
    setColumnOrder('open-first');
    setSelectedDate('');
    setSortBy('priority');
    setSearchQuery('');
    setDebouncedSearch('');
    setFilterPanelOpen(false);
    setMobileDateOpen(false);
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedLeadIds([]);
    setHighlightedLeadId(null);
    setJumpCursor(0);
  }

  function toggleLeadSelection(lead: Lead) {
    setSelectedLeadIds((ids) =>
      ids.includes(lead.leadId) ? ids.filter((id) => id !== lead.leadId) : [...ids, lead.leadId]
    );
  }

  function toggleCustomerSelection(leads: Lead[]) {
    setSelectedLeadIds((ids) => {
      const allSelected = leads.every((l) => ids.includes(l.leadId));
      if (allSelected) {
        return ids.filter((id) => !leads.some((l) => l.leadId === id));
      }
      const next = new Set(ids);
      leads.forEach((l) => next.add(l.leadId));
      return Array.from(next);
    });
  }

  function jumpToSelectedLead() {
    if (selectedLeadIds.length === 0) return;
    const idx = jumpCursor % selectedLeadIds.length;
    const targetId = selectedLeadIds[idx];
    setJumpCursor((idx + 1) % selectedLeadIds.length);

    const targetStage = orderedStages.find((st) =>
      (columns[st]?.items || []).some((item) => item.leadId === targetId)
    );
    if (targetStage && mobileStage !== targetStage) {
      setMobileStage(targetStage);
    }

    window.setTimeout(() => {
      const nodes = document.querySelectorAll<HTMLElement>(`[data-lead-id="${targetId}"]`);
      const visibleNode = Array.from(nodes).find((el) => el.offsetParent !== null) || nodes[0];
      if (visibleNode) {
        visibleNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setHighlightedLeadId(targetId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedLeadId((curr) => (curr === targetId ? null : curr));
      }, 2000);
    }, 90);
  }

  function renderCustomerCards(items: Lead[], _stage: StageKey) {
    return groupCustomerLeads(items).map((group) => (
      <CustomerLeadCard
        key={group.customerId}
        group={group}
        today={todayKey}
        date={board.asOfDate}
        showProgress
        readOnly={mode === 'downline'}
        selectedIds={selectionMode ? selectedLeadIds : []}
        highlightedLeadId={highlightedLeadId}
        onToggle={mode === 'my' && selectionMode ? toggleLeadSelection : undefined}
        onToggleCustomer={mode === 'my' && selectionMode ? toggleCustomerSelection : undefined}
        onFollowCustomer={
          mode === 'my' && !selectionMode
            ? (customerId) => {
                setActivityCustomerId(customerId);
                setActivityOpen(true);
              }
            : undefined
        }
        onOpenLead={onOpenLead}
        onReassign={canQuickReassign ? openReassignModal : undefined}
      />
    ));
  }

  function renderSkeletonCards(count: number) {
    return (
      <div className="space-y-2.5" aria-busy="true" aria-label="Memuat daftar leads">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)] animate-pulse"
          >
            <div className="flex items-center gap-2.5 border-b border-[#F3F4F6] bg-[#FCFAFE] px-3.5 py-3">
              <div className="h-10 w-10 rounded-full bg-[#EDE9FE] shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3.5 w-2/3 rounded bg-[#E5E7EB]" />
                <div className="h-2.5 w-1/2 rounded bg-[#F3F4F6]" />
              </div>
              <div className="h-5 w-11 rounded-full bg-[#EDE9FE] shrink-0" />
            </div>
            <div className="px-3.5 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="h-3.5 w-28 rounded bg-[#EDE9FE]" />
                <div className="h-4 w-14 rounded-full bg-[#F3F4F6]" />
              </div>
              <div className="h-2.5 w-3/4 rounded bg-[#F3F4F6]" />
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="h-3 w-20 rounded bg-[#F3F4F6]" />
                <div className="h-3.5 w-24 rounded bg-[#E5E7EB]" />
              </div>
              <div className="pt-2 border-t border-[#F3F4F6]">
                <div className="h-8 w-full rounded-lg bg-[#EDE9FE]/80" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  function renderColumnBody(stage: StageKey, isMobileView = false) {
    if (isBoardLoading) {
      return renderSkeletonCards(isMobileView ? 2 : stage === 'Closed' ? 1 : 2);
    }

    const col = columns[stage] || { stage, count: 0, subtotalAmount: 0, items: [], groups: [] };
    const items = col.items || [];
    const groups = col.groups || [];
    const meta = STAGE_META[stage];

    if (items.length === 0) {
      if (hasActiveFilters) {
        return (
          <div
            className={`${
              isMobileView ? 'bg-white border border-[#E5E7EB] rounded-xl py-10 px-5' : 'py-10 px-4'
            } text-center space-y-3`}
          >
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#F4EFFB] text-[#5B2C91]">
              <Search className="h-4 w-4" />
            </div>
            <div className="space-y-1">
              <div className="text-[13px] font-semibold text-[#111827]">
                {searchQuery.trim()
                  ? `Tidak ada hasil untuk "${searchQuery.trim()}"`
                  : `Tidak ada lead ${meta.label} sesuai filter`}
              </div>
              <p className="text-[12px] text-[#6B7280] leading-relaxed">
                Ubah kata kunci pencarian atau reset filter untuk melihat kembali daftar leads.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-4 text-[12.5px] font-semibold text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset Filter</span>
            </button>
          </div>
        );
      }

      if (isMobileView) {
        return (
          <div className="bg-white border border-[#E5E7EB] rounded-xl py-10 px-5 text-center space-y-2.5 text-[13px] text-[#6B7280]">
            <div>
              {mode === 'downline'
                ? `${staff?.name || 'RM ini'} belum punya lead.`
                : stage === 'Closed'
                ? 'Belum ada lead Closed hari ini.'
                : 'Belum ada lead. Tambahkan lead pertamamu.'}
            </div>
            {stage === 'Open' && mode === 'my' && (
              <button
                type="button"
                onClick={onNewLead}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-4 text-[12.5px] font-semibold text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Tambah lead</span>
              </button>
            )}
          </div>
        );
      }
      return (
        <div className="py-12 px-4 text-center space-y-2">
          <div className="text-[13px] text-[#6B7280]">
            {stage === 'Closed'
              ? isDateFilterActive
                ? `Belum ada lead Closed ${formattedAsOfShortDate}`
                : 'Belum ada lead Closed hari ini'
              : 'Belum ada lead'}
          </div>
          {stage === 'Open' && mode === 'my' && (
            <button
              type="button"
              onClick={onNewLead}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#5B2C91] hover:text-[#4A1E7A] hover:underline transition-colors"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Tambah lead</span>
            </button>
          )}
        </div>
      );
    }

    if (groupBy !== 'none' && groups.length > 0) {
      return (
        <div className="space-y-3">
          {groups.map((grp) => {
            const isExpanded = !collapsedGroups[grp.key];
            return (
              <div key={grp.key}>
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroupCollapse(grp.key)}
                  className={`w-full min-h-[40px] lg:min-h-0 flex items-center justify-between gap-2 px-3 py-2 lg:px-2.5 lg:py-1.5 rounded-lg border text-left transition-all cursor-pointer hover:brightness-[0.97] focus:outline-none focus:ring-2 focus:ring-[#5B2C91]/25 ${meta.groupHeaderClass}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 lg:w-3.5 lg:h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 lg:w-3.5 lg:h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-[11.5px] lg:text-[11px] font-bold uppercase tracking-wide truncate">
                      {grp.label}
                    </span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums shrink-0 ${meta.groupBadgeClass}`}
                  >
                    {isMobileView ? (
                      <FollowUpProgress done={grp.followedUpCount} total={grp.count} date={board.asOfDate} />
                    ) : selectionMode ? (
                      `${grp.items.filter((item) => selectedLeadIds.includes(item.leadId)).length}/${grp.count}`
                    ) : (
                      grp.count
                    )}
                  </span>
                </button>
                {isExpanded && (
                  <div className="mt-2.5 space-y-2.5">
                    {renderCustomerCards(grp.items, stage)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (stage === 'Closed' && groups.length > 0) {
      return (
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.key} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#065F46]/80">
                  <Calendar className="w-3 h-3 text-[#059669]" />
                  <span>{group.label}</span>
                </span>
                <span className="text-[11px] font-semibold text-[#065F46]/80 tabular-nums">
                  {isMobileView ? (
                    <FollowUpProgress done={group.followedUpCount} total={group.count} date={board.asOfDate} />
                  ) : selectionMode ? (
                    `${group.items.filter((item) => selectedLeadIds.includes(item.leadId)).length}/${group.count}`
                  ) : (
                    group.count
                  )}
                </span>
              </div>
              <div className="space-y-2.5">{renderCustomerCards(group.items, 'Closed')}</div>
            </div>
          ))}
        </div>
      );
    }

    return <div className="space-y-2.5">{renderCustomerCards(items, stage)}</div>;
  }

  function renderColumnHeader(stage: StageKey, compact?: boolean) {
    const meta = STAGE_META[stage];
    const col = columns[stage] || { stage, count: 0, subtotalAmount: 0, items: [], groups: [] };
    const colItems = col.items || [];
    const selectedInStage = selectionMode
      ? colItems.filter((item) => selectedLeadIds.includes(item.leadId)).length
      : 0;
    const headerLabel =
      stage === 'Closed'
        ? isDateFilterActive
          ? `Closed ${formattedAsOfShortDate}`
          : 'Closed hari ini'
        : meta.label;

    return (
      <div className={`shrink-0 ${meta.headerClass} ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3'}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`} />
            <h2 className={`text-[13px] font-bold tracking-tight ${meta.titleClass}`}>{headerLabel}</h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${meta.counterClass}`}
            >
              {selectionMode ? `${selectedInStage}/${col.count}` : col.count}
            </span>
          </div>

          {col.count > 0 && (
            <span className={`text-[11.5px] font-semibold tabular-nums truncate ${meta.amountClass}`}>
              {formatIDR(col.subtotalAmount)}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 lg:space-y-4 min-w-0">
      {activityOpen && (
        <BatchActivityModal
          initialIds={selectedLeadIds}
          initialCustomerId={activityCustomerId}
          rmName={user?.name || user?.salesAccount}
          workSchedule={user?.workSchedule}
          onClose={() => {
            setActivityOpen(false);
            setActivityCustomerId(undefined);
          }}
          onSaved={() => {
            setActivityOpen(false);
            setActivityCustomerId(undefined);
            setSelectedLeadIds([]);
            setSelectionMode(false);
            setHighlightedLeadId(null);
            setReloadNonce((n) => n + 1);
          }}
        />
      )}
      {mode === 'downline' && (
        <div className="hidden lg:flex lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0 text-[13px] text-[#6B7280] tabular-nums">
            {staff && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8FD] border border-[#DDD6FE] text-[11px] font-semibold text-[#5B2C91]">
                <Shield className="w-3 h-3 shrink-0" />
                <span>{staff.salesAccount}</span>
              </span>
            )}
            {staff && isStaffOnLeave && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F4F6] border border-[#D1D5DB] text-[11px] font-semibold text-[#4B5563]">
                <span>Cuti</span>
              </span>
            )}
            <span>
              {summaryStats.total} leads · {formatIDR(summaryStats.totalAmount)}
              {canQuickReassign && summaryStats.total > 0 ? ' · Klik Pindahkan Lead untuk oper ke RM lain' : ''}
            </span>
          </div>

          {canQuickReassign && isStaffOnLeave && staff && (
            <button
              type="button"
              disabled={activeOpenPendingCount === 0}
              title={
                activeOpenPendingCount === 0
                  ? 'Tidak ada lead aktif (Open/Pending) untuk dipindahkan'
                  : `Oper semua ${activeOpenPendingCount} lead aktif ke RM lain`
              }
              onClick={() => setBulkReassignOpen(true)}
              className="h-[38px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              <ArrowRightLeft className="w-4 h-4 shrink-0" />
              <span>Oper Semua Lead Aktif ({activeOpenPendingCount})</span>
            </button>
          )}
        </div>
      )}

      {mode === 'downline' && canQuickReassign && isStaffOnLeave && staff && (
        <div className="lg:hidden flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F4F6] border border-[#D1D5DB] text-[11px] font-semibold text-[#4B5563]">
              <span>Cuti</span>
            </span>
          </div>
          <button
            type="button"
            disabled={activeOpenPendingCount === 0}
            onClick={() => setBulkReassignOpen(true)}
            className="w-full min-h-[42px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <ArrowRightLeft className="w-4 h-4 shrink-0" />
            <span>Oper Semua Lead Aktif ({activeOpenPendingCount})</span>
          </button>
        </div>
      )}

      {reassignNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-[10px] px-4 py-3 flex items-start justify-between gap-3 text-[12px] text-emerald-800 font-medium">
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="break-words">{reassignNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setReassignNotice('')}
            aria-label="Tutup notifikasi"
            className="text-emerald-700 hover:text-emerald-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MOBILE (< lg) Compact 2-Row Toolbar */}
      <div className="lg:hidden bg-white border border-[#E5E7EB] rounded-xl p-3 space-y-2.5 min-w-0">
        {/* Mobile Row 1: Search Input + Filter Icon + Follow Up Banyak Icon */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, CIF"
              aria-label="Cari nama, CIF"
              className="w-full h-[42px] pl-9 pr-12 rounded-lg border border-[#E5E7EB] bg-[#FAFAFC] focus:bg-white text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#5B2C91] focus:outline-none transition-colors"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {isBoardLoading && (
                <Loader2
                  aria-label="Memuat hasil pencarian"
                  className="w-3.5 h-3.5 text-[#5B2C91] animate-spin shrink-0"
                />
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="text-[#9CA3AF] hover:text-[#374151]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label="Filter leads"
            aria-expanded={filterPanelOpen}
            aria-controls="myleads-filter-bottom-sheet"
            onClick={() => {
              setMobileDateOpen(false);
              setFilterPanelOpen(true);
            }}
            className={`relative w-[42px] h-[42px] rounded-lg border inline-flex items-center justify-center shrink-0 transition-colors ${
              filterPanelOpen || advancedFilterCount > 0
                ? 'bg-[#FAF8FD] border-[#5B2C91] text-[#5B2C91]'
                : 'bg-white border-[#E5E7EB] text-[#374151]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            {advancedFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#5B2C91] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                {advancedFilterCount}
              </span>
            )}
          </button>

          {mode === 'my' && (
            <button
              type="button"
              aria-label="Follow Up Banyak"
              aria-pressed={selectionMode}
              disabled={!selectionMode && (eligibleLeadCount === 0 || isBoardLoading)}
              title={
                !selectionMode && eligibleLeadCount === 0
                  ? 'Tidak ada lead aktif yang dapat di-follow-up'
                  : selectionMode
                  ? 'Keluar mode pilih Follow Up Banyak'
                  : 'Follow Up Banyak'
              }
              onClick={() => {
                if (selectionMode) {
                  exitSelectionMode();
                } else {
                  setMobileDateOpen(false);
                  setSelectionMode(true);
                }
              }}
              className={`w-[42px] h-[42px] rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:opacity-50 disabled:cursor-not-allowed text-white inline-flex items-center justify-center shrink-0 transition-all ${
                selectionMode ? 'ring-2 ring-[#5B2C91]/35 ring-offset-1' : ''
              }`}
            >
              <CheckSquare className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>

        {/* Short hint directly below Row 1 when Follow Up Banyak selection mode is active */}
        {mode === 'my' && selectionMode && (
          <div className="rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]">
            <div className="min-w-0 text-[#3B1A66] leading-snug">
              <span className="font-semibold">Mode pilih aktif:</span>{' '}
              <span>centang lead untuk follow-up sekaligus ({selectedLeadIds.length} dipilih).</span>
            </div>
            <button
              type="button"
              onClick={exitSelectionMode}
              className="shrink-0 rounded-md border border-[#D1D5DB] bg-white px-2 py-1 text-[11px] font-semibold text-[#374151] hover:bg-[#F9FAFB]"
            >
              Batal
            </button>
          </div>
        )}

        {/* Mobile Row 2: Quick Filter Dropdown (with overdue red dot) + Date Popover Trigger */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#F3F4F6] min-w-0">
          <div className="relative min-w-0">
            <select
              id="myleads-quick-filter-mobile"
              aria-label="Filter cepat leads"
              value={quickFilter}
              onChange={(e) => handleSelectQuickFilter(e.target.value as MyLeadsQuickFilter)}
              className={`w-full h-[38px] pl-2.5 pr-7 rounded-lg border text-[12px] font-medium focus:border-[#5B2C91] focus:outline-none transition-colors truncate ${
                quickFilter === 'overdue'
                  ? 'bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]'
                  : quickFilter !== 'all'
                  ? 'bg-[#FAF8FD] border-[#5B2C91] text-[#5B2C91]'
                  : 'bg-white border-[#E5E7EB] text-[#111827]'
              }`}
            >
              <option value="all">Semua ({quickFilterCounts.all})</option>
              <option value="follow-up">Perlu follow up ({quickFilterCounts.followUp})</option>
              <option value="overdue">Overdue ({quickFilterCounts.overdue})</option>
              <option value="priority">Prioritas ({quickFilterCounts.priority})</option>
            </select>
            {(quickFilterCounts.overdue > 0 || summaryStats.overdueCount > 0) && (
              <span
                data-testid="mobile-overdue-dot"
                aria-label="Ada lead overdue"
                className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#DC2626] ring-2 ring-white"
              />
            )}
          </div>

          <div className="relative min-w-0" ref={mobileDateRef}>
            <button
              type="button"
              id="myleads-date-trigger-mobile"
              aria-expanded={mobileDateOpen}
              aria-controls="myleads-mobile-date-popover"
              aria-label="Pilih tanggal acuan"
              onClick={() => setMobileDateOpen((open) => !open)}
              className={`w-full h-[38px] px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center justify-between gap-1.5 transition-colors min-w-0 ${
                mobileDateOpen || isDateFilterActive
                  ? 'bg-[#FAF8FD] border-[#5B2C91] text-[#5B2C91]'
                  : 'bg-white border-[#E5E7EB] text-[#111827]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-[#5B2C91] shrink-0" />
                <span className="truncate">
                  {isDateFilterActive ? formattedAsOfDate : 'Hari ini'}
                </span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#6B7280] shrink-0 transition-transform ${
                  mobileDateOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {mobileDateOpen && (
              <div
                id="myleads-mobile-date-popover"
                role="dialog"
                aria-label="Pengaturan tanggal acuan"
                className="absolute top-full right-0 mt-1.5 w-[276px] max-w-[calc(100vw-32px)] z-40 rounded-xl border border-[#E5E7EB] bg-white p-3.5 shadow-[0_12px_32px_rgba(17,24,39,0.16)] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FAF8FD] border border-[#DDD6FE] text-[11px] font-semibold text-[#5B2C91]">
                    <Calendar className="w-3 h-3 shrink-0" />
                    <span>
                      Posisi per {formattedAsOfDate}
                      {!isDateFilterActive ? ' (Hari ini)' : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileDateOpen(false)}
                    aria-label="Tutup pilihan tanggal"
                    className="p-1 rounded-md text-[#6B7280] hover:bg-[#F3F4F6]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-[11px] text-[#6B7280] leading-relaxed">
                  Menampilkan lead aktif dan lead Closed tepat pada tanggal acuan yang dipilih.
                </p>

                <div>
                  <label
                    htmlFor="myleads-mobile-date-asof"
                    className="block text-[11.5px] font-semibold text-[#374151] mb-1"
                  >
                    Pilih tanggal acuan
                  </label>
                  <input
                    id="myleads-mobile-date-asof"
                    type="date"
                    aria-label="Tanggal acuan leads mobile"
                    value={selectedDate || todayKey}
                    onChange={(e) => {
                      handleChangeReferenceDate(e.target.value);
                      setMobileDateOpen(false);
                    }}
                    className="w-full h-[38px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F3F4F6]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate('');
                      setMobileDateOpen(false);
                    }}
                    className="h-[34px] px-3 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12px] font-semibold transition-colors"
                  >
                    Hari ini
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileDateOpen(false)}
                    className="h-[34px] px-3 rounded-lg border border-[#D1D5DB] bg-white text-[12px] font-semibold text-[#374151]"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DESKTOP (>= lg) Single-Row Top Toolbar */}
      <div className="hidden lg:block bg-white border border-[#E5E7EB] rounded-xl p-3 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama nasabah, CIF, produk..."
              aria-label="Cari nama, CIF, atau produk"
              className="w-full h-[38px] pl-9 pr-14 rounded-lg border border-[#E5E7EB] bg-[#FAFAFC] focus:bg-white text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#5B2C91] focus:outline-none transition-colors"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {isBoardLoading && (
                <Loader2
                  aria-label="Memuat hasil pencarian"
                  className="w-3.5 h-3.5 text-[#5B2C91] animate-spin shrink-0"
                />
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="text-[#9CA3AF] hover:text-[#374151]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="relative shrink-0">
            <Layers className="w-3.5 h-3.5 text-[#5B2C91] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              id="myleads-groupby-bar"
              aria-label="Group By Leads"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByKey)}
              className={`w-[144px] h-[38px] pl-7 pr-5 rounded-lg border text-[12.5px] font-medium focus:border-[#5B2C91] focus:outline-none transition-colors ${
                groupBy !== 'none'
                  ? 'bg-[#FAF8FD] border-[#5B2C91] text-[#5B2C91]'
                  : 'bg-white border-[#E5E7EB] hover:border-[#D1D5DB] text-[#111827]'
              }`}
            >
              <option value="none">Kanban</option>
              <option value="channel">Channel</option>
              <option value="source">Source</option>
              <option value="leadsType">Jenis</option>
              <option value="segment">Segment</option>
              <option value="product">Produk</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-[#5B2C91] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="myleads-date-asof"
                type="date"
                aria-label="Tanggal acuan leads"
                value={selectedDate || todayKey}
                onChange={(e) => handleChangeReferenceDate(e.target.value)}
                className={`w-[154px] h-[38px] pl-7 pr-2 rounded-lg border text-[12.5px] font-medium focus:border-[#5B2C91] focus:outline-none transition-colors ${
                  isDateFilterActive
                    ? 'bg-[#FAF8FD] border-[#5B2C91] text-[#5B2C91]'
                    : 'bg-white border-[#E5E7EB] hover:border-[#D1D5DB] text-[#111827]'
                }`}
              />
            </div>
            {isDateFilterActive && (
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className="h-[38px] px-2.5 rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] hover:bg-[#F3ECFC] text-[12px] font-semibold text-[#5B2C91] inline-flex items-center shrink-0 transition-colors"
              >
                Hari ini
              </button>
            )}
          </div>

          {/* Desktop Filter Popover Trigger */}
          <div className="relative shrink-0" ref={filterMenuRef}>
            <button
              type="button"
              aria-expanded={filterPanelOpen}
              aria-controls="myleads-filter-popover"
              onClick={() => setFilterPanelOpen((prev) => !prev)}
              className={`h-[38px] px-3.5 rounded-lg border text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                filterPanelOpen || advancedFilterCount > 0
                  ? 'bg-[#FAF8FD] border-[#5B2C91] text-[#5B2C91]'
                  : 'bg-white border-[#E5E7EB] text-[#374151] hover:border-[#D1D5DB]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Filter</span>
              {advancedFilterCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#5B2C91] text-white text-[10.5px] font-bold inline-flex items-center justify-center tabular-nums">
                  {advancedFilterCount}
                </span>
              )}
            </button>

            {filterPanelOpen && (
              <div
                id="myleads-filter-popover"
                className="absolute top-full right-0 mt-2 w-[340px] z-40 bg-white border border-[#E5E7EB] rounded-xl shadow-[0_12px_32px_rgba(17,24,39,0.12)] p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F3F4F6]">
                  <span className="text-[13px] font-bold text-[#111827]">Filter &amp; Urutkan</span>
                  <button
                    type="button"
                    onClick={() => setFilterPanelOpen(false)}
                    aria-label="Tutup panel filter"
                    className="p-1 rounded-md text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="myleads-sort-by"
                    className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#4B5563] mb-1"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#5B2C91]" />
                    <span>Urutkan</span>
                  </label>
                  <select
                    id="myleads-sort-by"
                    aria-label="Urutkan kartu leads"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as LeadSortBy)}
                    className="w-full h-[36px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[13px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="priority">Prioritas (Muamalat Prioritas &amp; Tenggat)</option>
                    <option value="date-desc">Tanggal Terbaru ke Terlama</option>
                    <option value="date-asc">Tanggal Terlama ke Terbaru</option>
                    <option value="due-asc">Tenggat Terdekat (Due Date)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="myleads-status-filter"
                      className="block text-[11.5px] font-semibold text-[#4B5563] mb-1"
                    >
                      Status
                    </label>
                    <select
                      id="myleads-status-filter"
                      value={statusFilter}
                      onChange={(e) => {
                        const next = e.target.value;
                        setStatusFilter(next);
                        if (next === 'Open' || next === 'Pending' || next === 'Closed') {
                          setMobileStage(next);
                        }
                      }}
                      className="w-full h-[36px] px-2 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                    >
                      <option value="ALL">Semua Status</option>
                      <option value="ACTIVE">Active (Open &amp; Pending)</option>
                      <option value="Open">Open</option>
                      <option value="Pending">Pending</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="myleads-source-filter"
                      className="block text-[11.5px] font-semibold text-[#4B5563] mb-1"
                    >
                      Source
                    </label>
                    <select
                      id="myleads-source-filter"
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value)}
                      className="w-full h-[36px] px-2 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                    >
                      <option value="ALL">Semua Source</option>
                      {knownSources.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="myleads-channel-filter"
                      className="block text-[11.5px] font-semibold text-[#4B5563] mb-1"
                    >
                      Channel
                    </label>
                    <select
                      id="myleads-channel-filter"
                      value={channelFilter}
                      onChange={(e) => setChannelFilter(e.target.value)}
                      className="w-full h-[36px] px-2 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                    >
                      <option value="ALL">Semua Channel</option>
                      <option value="KEBUN">Kebun</option>
                      <option value="NON_KEBUN">Non Kebun</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="myleads-groupby-filter"
                      className="block text-[11.5px] font-semibold text-[#4B5563] mb-1"
                    >
                      Group By
                    </label>
                    <select
                      id="myleads-groupby-filter"
                      value={groupBy}
                      onChange={(e) => setGroupBy(e.target.value as GroupByKey)}
                      className="w-full h-[36px] px-2 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                    >
                      <option value="none">Tahap Kanban</option>
                      <option value="channel">Channel</option>
                      <option value="source">Source Lead</option>
                      <option value="leadsType">Jenis Leads (Leads Type)</option>
                      <option value="segment">Segment</option>
                      <option value="product">Produk</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="myleads-col-order"
                      className="block text-[11.5px] font-semibold text-[#4B5563] mb-1"
                    >
                      Urutan Kolom
                    </label>
                    <select
                      id="myleads-col-order"
                      value={columnOrder}
                      onChange={(e) => {
                        const next = e.target.value as ColumnOrderMode;
                        setColumnOrder(next);
                        if (mobileStage !== 'Closed') {
                          setMobileStage(next === 'open-first' ? 'Open' : 'Pending');
                        }
                      }}
                      className="w-full h-[36px] px-2 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                    >
                      <option value="open-first">Open · Pending · Closed</option>
                      <option value="pending-first">Pending · Open · Closed</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#F3F4F6] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!hasActiveFilters}
                    onClick={handleResetFilters}
                    className="h-[34px] px-3 rounded-lg text-[12.5px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterPanelOpen(false)}
                    className="h-[34px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12.5px] font-semibold transition-colors"
                  >
                    Terapkan
                  </button>
                </div>
              </div>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-[38px] px-2.5 rounded-lg border border-[#FECACA] bg-white text-[12px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Desktop Active Multi-Select Bar (Mobile uses compact hint directly below Row 1) */}
      {mode === 'my' && selectionMode && (
        <div className="hidden lg:flex rounded-xl border border-[#DDD6FE] bg-[#FAF8FD] px-3.5 py-2.5 flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <CheckSquare className="w-4 h-4 text-[#5B2C91] shrink-0" />
            <div className="text-[12.5px] text-[#3B1A66] font-semibold">
              Mode Follow Up Banyak ·{' '}
              <span className="tabular-nums">{selectedLeadIds.length}</span> lead dipilih
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedLeadIds.length === 0}
              onClick={() => {
                setActivityCustomerId(undefined);
                setActivityOpen(true);
              }}
              className="h-[34px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:opacity-50 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Catat Follow Up ({selectedLeadIds.length})</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={exitSelectionMode}
              className="h-[34px] px-3 rounded-lg border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] text-[#374151] text-[12px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>Batal</span>
            </button>
          </div>
        </div>
      )}

      {/* Desktop Quick Filter Tablist (Mobile uses Row 2 dropdown) */}
      <div className="hidden lg:flex border-b border-[#E5E7EB] items-center justify-between gap-3 min-w-0">
        <div
          role="tablist"
          aria-label="Filter cepat leads"
          className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-x-5 lg:gap-x-6 pb-2 sm:pb-0 -mb-px min-w-0 flex-1"
        >
          {(
            [
              { key: 'all', label: 'Semua', count: quickFilterCounts.all, isDanger: false },
              {
                key: 'follow-up',
                label: 'Perlu follow up',
                count: quickFilterCounts.followUp,
                isDanger: false,
              },
              { key: 'overdue', label: 'Overdue', count: quickFilterCounts.overdue, isDanger: true },
              {
                key: 'priority',
                label: 'Prioritas',
                count: quickFilterCounts.priority,
                isDanger: false,
              },
            ] as const
          ).map((tab) => {
            const active = quickFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectQuickFilter(tab.key)}
                className={`min-h-[38px] sm:min-h-0 sm:py-2.5 px-2.5 sm:px-0.5 rounded-lg sm:rounded-none border sm:border-0 sm:border-b-2 text-[12px] sm:text-[13px] inline-flex items-center justify-between sm:justify-start gap-1.5 transition-colors tabular-nums ${
                  active
                    ? tab.isDanger
                      ? 'bg-[#FEF2F2] sm:bg-transparent border-[#DC2626] text-[#DC2626] font-semibold'
                      : 'bg-[#FAF8FD] sm:bg-transparent border-[#5B2C91] text-[#111827] font-semibold'
                    : tab.isDanger
                    ? 'bg-white sm:bg-transparent border-[#E5E7EB] sm:border-transparent text-[#DC2626] hover:border-[#FECACA] font-medium'
                    : 'bg-white sm:bg-transparent border-[#E5E7EB] sm:border-transparent text-[#6B7280] hover:text-[#111827] font-medium'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                <span
                  className={`text-[11.5px] sm:text-[12px] font-semibold shrink-0 ${
                    tab.isDanger
                      ? 'text-[#DC2626]'
                      : active
                      ? 'text-[#5B2C91]'
                      : 'text-[#9CA3AF]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!isBoardLoading && summaryStats.total === 0 && hasActiveFilters ? (
        <div
          data-testid="empty-filter-state"
          className="bg-white border border-[#E5E7EB] rounded-xl px-5 py-12 text-center space-y-3.5"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F4EFFB] text-[#5B2C91]">
            <Search className="h-5 w-5" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-[14.5px] font-bold text-[#111827]">
              {searchQuery.trim()
                ? `Tidak ada lead yang cocok dengan "${searchQuery.trim()}"`
                : 'Tidak ada lead sesuai filter aktif'}
            </h2>
            <p className="text-[12.5px] text-[#6B7280] leading-relaxed">
              Coba ubah kata kunci pencarian atau reset seluruh filter untuk menampilkan kembali
              semua leads Anda.
            </p>
          </div>
          <div className="pt-1 flex items-center justify-center">
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-5 text-[13px] font-semibold text-white transition-colors"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Reset Filter</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="hidden lg:grid lg:grid-cols-3 gap-3.5 items-stretch">
            {orderedStages.map((stage) => {
              const meta = STAGE_META[stage];
              return (
                <section
                  key={stage}
                  className={`min-w-0 flex flex-col border rounded-xl overflow-hidden ${meta.columnClass}`}
                >
                  {renderColumnHeader(stage)}
                  <div className="p-3.5 flex-1">
                    {renderColumnBody(stage)}
                  </div>
                </section>
              );
            })}
          </div>

          <div className="lg:hidden space-y-3 pb-36">
            <div
              role="tablist"
              aria-label="Tahap leads"
              className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F3F4F6] border border-[#E5E7EB]"
            >
              {orderedStages.map((stage) => {
                const isActive = mobileStage === stage;
                const meta = STAGE_META[stage];
                const colItems = columns[stage]?.items || [];
                const count = columns[stage]?.count ?? 0;
                const selectedInStage = selectionMode
                  ? colItems.filter((item) => selectedLeadIds.includes(item.leadId)).length
                  : 0;
                return (
                  <button
                    key={stage}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setMobileStage(stage)}
                    className={`min-h-[40px] px-1.5 rounded-lg flex items-center justify-center gap-1 text-[12px] whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-white text-[#111827] font-bold shadow-sm'
                        : 'text-[#6B7280] font-medium hover:text-[#111827]'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
                    <span>{meta.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums shrink-0 ${
                        isActive ? meta.counterClass : 'bg-black/[0.06] text-[#4B5563]'
                      }`}
                    >
                      {selectionMode ? `${selectedInStage}/${count}` : count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div>{renderColumnBody(mobileStage, true)}</div>
          </div>
        </>
      )}

      {/* Mobile Floating Shortcut Bar to Jump to Selected Leads (360px-412px) */}
      {mode === 'my' && selectionMode && selectedLeadIds.length > 0 && (
        <div
          role="region"
          aria-label="Pintasan lead terpilih"
          className="lg:hidden fixed inset-x-3 bottom-[72px] z-30 rounded-xl border border-[#DDD6FE] bg-white/95 backdrop-blur px-2.5 py-2 shadow-[0_8px_24px_rgba(45,18,77,0.2)] flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={jumpToSelectedLead}
            className="min-h-[38px] flex-1 min-w-0 px-2.5 rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] text-[#5B2C91] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ke Terpilih ({selectedLeadIds.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActivityCustomerId(undefined);
              setActivityOpen(true);
            }}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
          >
            <span>Follow Up</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      )}

      {mode === 'my' && !selectionMode && (
        <button
          type="button"
          onClick={onNewLead}
          className="lg:hidden fixed right-4 bottom-[76px] z-20 h-[48px] px-4 rounded-full bg-[#5B2C91] hover:bg-[#4A1E7A] active:scale-[0.98] text-white text-[13.5px] font-semibold shadow-[0_6px_20px_rgba(91,44,145,0.35)] inline-flex items-center gap-1.5 transition-all"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Lead baru</span>
        </button>
      )}

      {filterPanelOpen && (
        <div
          id="myleads-filter-bottom-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Filter dan Urutkan Leads"
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
        >
          <div className="fixed inset-0 bg-black/45" onClick={() => setFilterPanelOpen(false)} />
          <div className="relative z-10 bg-white rounded-t-2xl shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-[#D1D5DB]" />
            </div>
            <div className="px-4 py-2.5 border-b border-[#F3F4F6] flex items-center justify-between gap-2 shrink-0">
              <span className="text-[14px] font-bold text-[#111827]">Filter &amp; Urutkan</span>
              <button
                type="button"
                onClick={() => setFilterPanelOpen(false)}
                aria-label="Tutup filter"
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 overflow-y-auto">
              <div>
                <label
                  htmlFor="myleads-sort-by-mobile"
                  className="flex items-center gap-1.5 text-[12px] font-semibold text-[#4B5563] mb-1.5"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#5B2C91]" />
                  <span>Urutkan</span>
                </label>
                <select
                  id="myleads-sort-by-mobile"
                  aria-label="Urutkan kartu leads"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LeadSortBy)}
                  className="w-full h-[42px] px-3 rounded-lg border border-[#D1D5DB] bg-white text-[13px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                >
                  <option value="priority">Prioritas (Muamalat Prioritas &amp; Tenggat)</option>
                  <option value="date-desc">Tanggal Terbaru → Terlama</option>
                  <option value="date-asc">Tanggal Terlama → Terbaru</option>
                  <option value="due-asc">Tenggat Terdekat (Due Date)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="myleads-status-filter-mobile" className="block text-[12px] font-semibold text-[#4B5563] mb-1.5">
                    Status
                  </label>
                  <select
                    id="myleads-status-filter-mobile"
                    value={statusFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStatusFilter(next);
                      if (next === 'Open' || next === 'Pending' || next === 'Closed') {
                        setMobileStage(next);
                      }
                    }}
                    className="w-full h-[42px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="ACTIVE">Active (Open &amp; Pending)</option>
                    <option value="Open">Open</option>
                    <option value="Pending">Pending</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="myleads-source-filter-mobile" className="block text-[12px] font-semibold text-[#4B5563] mb-1.5">
                    Source
                  </label>
                  <select
                    id="myleads-source-filter-mobile"
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    className="w-full h-[42px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="ALL">Semua Source</option>
                    {knownSources.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="myleads-channel-filter-mobile" className="block text-[12px] font-semibold text-[#4B5563] mb-1.5">Channel</label>
                  <select id="myleads-channel-filter-mobile" value={channelFilter} onChange={e=>setChannelFilter(e.target.value)} className="w-full h-[42px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827]"><option value="ALL">Semua Channel</option><option value="KEBUN">Kebun</option><option value="NON_KEBUN">Non Kebun</option></select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="myleads-groupby-filter-mobile" className="block text-[12px] font-semibold text-[#4B5563] mb-1.5">
                    Tampilan / Group By
                  </label>
                  <select
                    id="myleads-groupby-filter-mobile"
                    value={groupBy}
                    onChange={(e) => setGroupBy(e.target.value as GroupByKey)}
                    className="w-full h-[42px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="none">Tahap Kanban</option>
                    <option value="channel">Channel</option><option value="source">Source Lead</option><option value="leadsType">Jenis Leads (Leads Type)</option>
                    <option value="segment">Segment</option>
                    <option value="product">Produk</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="myleads-col-order-mobile" className="block text-[12px] font-semibold text-[#4B5563] mb-1.5">
                    Urutan Kolom
                  </label>
                  <select
                    id="myleads-col-order-mobile"
                    value={columnOrder}
                    onChange={(e) => {
                      const next = e.target.value as ColumnOrderMode;
                      setColumnOrder(next);
                      if (mobileStage !== 'Closed') {
                        setMobileStage(next === 'open-first' ? 'Open' : 'Pending');
                      }
                    }}
                    className="w-full h-[42px] px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="open-first">Open · Pending · Closed</option>
                    <option value="pending-first">Pending · Open · Closed</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-[#F3F4F6] bg-[#FAFAFC] grid grid-cols-2 gap-2.5 shrink-0">
              <button
                type="button"
                disabled={!hasActiveFilters}
                onClick={handleResetFilters}
                className="min-h-[44px] px-3 rounded-lg border border-[#FECACA] bg-white text-[13px] font-semibold text-[#DC2626] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterPanelOpen(false)}
                className="min-h-[44px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {canQuickReassign && reassignTargetLead && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeReassignModal}
        >
          <form
            onSubmit={handleQuickReassign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] bg-white border border-[#E5E7EB] rounded-xl overflow-hidden shadow-xl"
          >
            <div className="h-[52px] px-5 border-b border-[#F3F4F6] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ArrowRightLeft className="w-4 h-4 text-[#5B2C91] shrink-0" />
                <span className="text-[13px] font-bold text-[#111827] truncate">Pindahkan Lead ke RM Lain</span>
              </div>
              <button
                type="button"
                onClick={closeReassignModal}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] space-y-1 text-[12px]">
                <div className="font-bold text-[#111827] text-[13.5px] break-words">
                  {reassignTargetLead.clientName}
                </div>
                <div className="text-[#6B7280]">
                  Ref {reassignTargetLead.referenceNo} · {reassignTargetLead.product} ·{' '}
                  <span className="font-semibold text-[#111827]">{formatIDR(reassignTargetLead.amount)}</span>
                </div>
                <div className="pt-1 text-[#374151]">
                  Pemilik Saat Ini:{' '}
                  <strong className="text-[#5B2C91]">
                    {reassignTargetLead.ownerName || staff?.name} ({reassignTargetLead.ownerNik || staff?.salesAccount})
                  </strong>
                </div>
              </div>

              {reassignError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] font-medium text-red-700">
                  {reassignError}
                </div>
              )}

              <div>
                <label className="block text-[12px] font-medium text-[#374151] mb-1">RM Tujuan *</label>
                {(() => {
                  const modalRms = rmOptions.filter((rm) => rm.userId !== reassignTargetLead.ownerUserId);
                  return (
                    <select
                      value={reassignRmId}
                      onChange={(e) => setReassignRmId(e.target.value)}
                      disabled={loadingRms || reassignSubmitting || modalRms.length === 0}
                      required
                      className="w-full h-[40px] px-3 rounded-lg border border-[#D1D5DB] bg-white disabled:bg-[#F9FAFB] disabled:text-[#6B7280] text-[13px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                    >
                      <option value="">
                        {loadingRms
                          ? 'Memuat daftar RM...'
                          : modalRms.length === 0
                          ? 'Tidak ada akun RM tujuan lainnya'
                          : '-- Pilih akun RM tujuan --'}
                      </option>
                      {modalRms.map((rm) => (
                        <option key={rm.userId} value={rm.userId}>
                          {rm.name} ({rm.salesAccount}){rm.unitName ? ` — ${rm.unitName}` : ''}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#374151] mb-1">
                  Alasan Pemindahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  disabled={reassignSubmitting}
                  maxLength={500}
                  placeholder="Contoh: Penyesuaian beban kerja atau mutasi portofolio cabang..."
                  className="w-full p-2.5 rounded-lg border border-[#D1D5DB] disabled:bg-[#F9FAFB] text-[12px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#5B2C91] focus:outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAFAFC] border-t border-[#F3F4F6] flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={closeReassignModal}
                disabled={reassignSubmitting}
                className="min-h-[42px] sm:min-h-0 sm:h-[38px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-[13px] font-semibold text-white transition-colors disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={reassignSubmitting || !reassignRmId}
                className="min-h-[42px] sm:min-h-0 sm:h-[38px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 transition-colors"
              >
                <ArrowRightLeft className="w-4 h-4 shrink-0" />
                <span>{reassignSubmitting ? 'Memindahkan...' : 'Pindahkan Lead'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {canQuickReassign && isStaffOnLeave && staff && bulkReassignOpen && (
        <BulkReassignModal
          sourceRm={{
            userId: staff.userId,
            name: staff.name,
            salesAccount: staff.salesAccount,
            unitId: staff.unitId,
            unitName: staff.unitName,
            activeCount: activeOpenPendingCount,
          }}
          onClose={() => setBulkReassignOpen(false)}
          onSuccess={(message) => {
            setBulkReassignOpen(false);
            setReassignNotice(message);
            setReloadNonce((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
