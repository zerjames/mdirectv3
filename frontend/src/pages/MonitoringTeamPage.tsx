import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  isAbortError,
  MonitoringTeamResponse,
  reportApiError,
  TeamMember,
} from '../api';
import { BulkReassignModal, BulkReassignSourceRm } from '../components/BulkReassignModal';
import {
  diffDaysInclusive,
  formatDecimalID,
  formatRangeShortID,
  getDateKeyInTimeZone,
  getMetricColorClasses,
  PERFORMANCE_STATUS_LABELS,
  PerformanceFilterKey,
  shiftDateKey,
  TRAFFIC_LIGHT_STYLES,
  TrafficLightStatus,
} from '../utils/displayFormat';

type DateRangePreset = '7d' | '14d' | '30d' | 'mtd' | 'custom';

function getStatusReasonText(m: TeamMember): string {
  const status = (m.performanceStatus || 'RED') as TrafficLightStatus;
  if (status === 'CUTI' || m.onLeave) {
    return 'Cuti: cuti resmi, dikecualikan dari target harian';
  }
  const label = PERFORMANCE_STATUS_LABELS[status] || status;
  return `${label}: ${(m.sublabel || '').toLowerCase()}`;
}

export function MonitoringTeamPage({
  onSelectMember,
  initialSelectedHeadUserId = null,
  onSelectedHeadChange,
  onOpenTeamReport,
}: {
  onSelectMember: (memberKey: string, name?: string) => void;
  initialSelectedHeadUserId?: string | null;
  onSelectedHeadChange?: (headUserId: string | null) => void;
  onOpenTeamReport?: () => void;
}) {
  const todayKey = useMemo(() => getDateKeyInTimeZone(new Date(), 'Asia/Jakarta'), []);

  const [datePreset, setDatePreset] = useState<DateRangePreset>('7d');
  const [startDate, setStartDate] = useState<string>(() =>
    shiftDateKey(getDateKeyInTimeZone(new Date(), 'Asia/Jakarta'), -6)
  );
  const [endDate, setEndDate] = useState<string>(() => getDateKeyInTimeZone(new Date(), 'Asia/Jakarta'));

  const [statusFilter, setStatusFilter] = useState<PerformanceFilterKey>('ALL');
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  const [selectedHeadUserId, setSelectedHeadUserId] = useState<string | null>(
    initialSelectedHeadUserId || null
  );

  useEffect(() => {
    setSelectedHeadUserId(initialSelectedHeadUserId || null);
  }, [initialSelectedHeadUserId]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const [data, setData] = useState<MonitoringTeamResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [bulkSourceRm, setBulkSourceRm] = useState<BulkReassignSourceRm | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    setErrorMessage(null);
    if (!data) setLoading(true);
    else setRefreshing(true);

    api
      .monitoringTeam(
        {
          startDate,
          endDate,
          status: statusFilter,
          branchId: selectedBranch !== 'ALL' ? selectedBranch : undefined,
          search: debouncedSearch || undefined,
          headUserId: selectedHeadUserId || undefined,
        },
        { signal: controller.signal }
      )
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          setErrorMessage(err instanceof Error ? err.message : 'Gagal memuat data tim.');
          reportApiError(err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => controller.abort();
  }, [startDate, endDate, statusFilter, selectedBranch, debouncedSearch, selectedHeadUserId, reloadNonce]);

  function handleSelectPreset(preset: DateRangePreset) {
    setDatePreset(preset);
    if (preset === 'custom') return;
    setEndDate(todayKey);
    if (preset === '7d') {
      setStartDate(shiftDateKey(todayKey, -6));
    } else if (preset === '14d') {
      setStartDate(shiftDateKey(todayKey, -13));
    } else if (preset === '30d') {
      setStartDate(shiftDateKey(todayKey, -29));
    } else {
      setStartDate(`${todayKey.slice(0, 7)}-01`);
    }
  }

  function handleChangeStartDate(nextStart: string) {
    if (!nextStart) return;
    setDatePreset('custom');
    if (nextStart > endDate) {
      setStartDate(endDate);
      setEndDate(nextStart);
    } else {
      setStartDate(nextStart);
    }
  }

  function handleChangeEndDate(nextEnd: string) {
    if (!nextEnd) return;
    setDatePreset('custom');
    if (nextEnd < startDate) {
      setEndDate(startDate);
      setStartDate(nextEnd);
    } else {
      setEndDate(nextEnd);
    }
  }

  async function handleDownloadTeamReport() {
    if (onOpenTeamReport) {
      onOpenTeamReport();
      return;
    }
    setDownloading(true);
    try {
      await api.downloadReport('team');
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : 'Gagal mengunduh Team Leads Report.');
    } finally {
      setDownloading(false);
    }
  }

  const spv = data?.supervisor || null;
  const visibleRms = data?.members || [];
  const visibleHeads = data?.branchHeads || [];
  const activeBranchHead = data?.activeBranchHead || null;
  const isHqDrillDown = Boolean(data?.isHqDrillDown);
  const isHqLevel1 = isHqDrillDown && !activeBranchHead;
  const branchOptions = data?.branchOptions || [];
  const showBranchFilter = !isHqDrillDown && branchOptions.length > 1;
  const callTarget = data?.callTargetPerDay ?? '\u2014';
  const visitTarget = data?.visitTargetPerDay ?? '\u2014';
  const rangeDays = data?.rangeDays ?? diffDaysInclusive(startDate, endDate);
  const shortRangeLabel = useMemo(() => formatRangeShortID(startDate, endDate), [startDate, endDate]);

  const activeCounts = data?.statusCounts || { ALL: 0, RED: 0, YELLOW: 0, GREEN: 0, CUTI: 0 };

  const statusTabs: {
    key: PerformanceFilterKey;
    label: string;
    count: number;
    dotColor?: string;
  }[] = [
    { key: 'ALL', label: 'Semua', count: activeCounts.ALL },
    { key: 'RED', label: PERFORMANCE_STATUS_LABELS.RED, count: activeCounts.RED, dotColor: 'bg-[#DC2626]' },
    { key: 'YELLOW', label: PERFORMANCE_STATUS_LABELS.YELLOW, count: activeCounts.YELLOW, dotColor: 'bg-[#D97706]' },
    { key: 'GREEN', label: PERFORMANCE_STATUS_LABELS.GREEN, count: activeCounts.GREEN, dotColor: 'bg-[#15803D]' },
    { key: 'CUTI', label: PERFORMANCE_STATUS_LABELS.CUTI, count: activeCounts.CUTI, dotColor: 'bg-[#6B7280]' },
  ];

  function handleOpenBranchTeam(headUserId: string) {
    setSelectedHeadUserId(headUserId);
    onSelectedHeadChange?.(headUserId);
    setStatusFilter('ALL');
    setSearchQuery('');
  }

  function handleBackToBranchHeads() {
    setSelectedHeadUserId(null);
    onSelectedHeadChange?.(null);
    setStatusFilter('ALL');
    setSearchQuery('');
  }

  function handleRowKeyDown(e: React.KeyboardEvent, action: () => void) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  }

  const currentBranchHeading = useMemo(() => {
    if (isHqLevel1) return spv?.unitName || 'Kantor Pusat';
    if (activeBranchHead) return activeBranchHead.unitName;
    if (selectedBranch !== 'ALL') {
      const found = branchOptions.find((b) => b.id === selectedBranch);
      if (found) return found.label;
    }
    return spv?.unitName || visibleRms[0]?.unitName || 'Bank Muamalat';
  }, [isHqLevel1, activeBranchHead, selectedBranch, branchOptions, spv?.unitName, visibleRms]);

  return (
    <div className="space-y-3 min-w-0">
      {data?.workingDayStats && !data.workingDayStats.dataComplete && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-800">Data hari libur {data.workingDayStats.missingYears.join(', ')} belum lengkap. Average ditampilkan sebagai —.</p>}
      {bulkNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-[10px] px-4 py-3 flex items-start justify-between gap-3 text-[12px] text-emerald-800 font-medium">
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="break-words">{bulkNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBulkNotice('')}
            aria-label="Tutup notifikasi"
            className="text-emerald-700 hover:text-emerald-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[#E5E7EB] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {isHqDrillDown && activeBranchHead && (
                <button
                  type="button"
                  onClick={handleBackToBranchHeads}
                  className="h-[32px] px-2.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>Daftar Kepala Cabang</span>
                </button>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[15px] font-semibold text-[#111827] leading-snug truncate">
                    {isHqLevel1 ? 'Kepala Cabang / BM' : currentBranchHeading}
                  </h2>
                  {refreshing && (
                    <span className="text-[11px] font-medium text-[#6B7280]">Memperbarui...</span>
                  )}
                </div>
                <p className="text-[12px] text-[#6B7280] truncate tabular-nums">
                  {isHqLevel1
                    ? `${currentBranchHeading} · ${visibleHeads.length} Kepala Cabang · ${shortRangeLabel} (${rangeDays} hr)`
                    : activeBranchHead
                    ? `Kepala Cabang: ${activeBranchHead.head.name} · ${visibleRms.length} RM · ${shortRangeLabel} (${rangeDays} hr)`
                    : `${visibleRms.length} RM · ${shortRangeLabel} (${rangeDays} hr)`}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 sm:max-w-[280px] min-w-0">
                <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isHqLevel1 ? 'Cari kepala cabang atau unit...' : 'Cari nama atau NIK...'}
                  aria-label={isHqLevel1 ? 'Cari kepala cabang atau unit' : 'Cari nama atau NIK'}
                  className="w-full h-[38px] lg:h-[36px] pl-9 pr-8 rounded-lg bg-white border border-[#D1D5DB] text-[13px] lg:text-[12.5px] text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#5B2C91]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#374151]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {showBranchFilter && (
                <div className="relative sm:w-[200px] min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    aria-label="Filter cabang"
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value)}
                    className="w-full appearance-none h-[38px] lg:h-[36px] pl-8 pr-7 rounded-lg bg-white border border-[#D1D5DB] text-[13px] lg:text-[12.5px] font-medium text-[#111827] focus:outline-none focus:border-[#5B2C91] truncate cursor-pointer"
                  >
                    <option value="ALL">Semua Cabang</option>
                    {branchOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              )}

              <div className="relative sm:w-[168px] shrink-0">
                <Calendar className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  aria-label="Rentang tanggal"
                  value={datePreset}
                  onChange={(e) => handleSelectPreset(e.target.value as DateRangePreset)}
                  className="w-full appearance-none h-[38px] lg:h-[36px] pl-8 pr-7 rounded-lg bg-white border border-[#D1D5DB] text-[13px] lg:text-[12.5px] font-medium text-[#111827] focus:outline-none focus:border-[#5B2C91] cursor-pointer"
                >
                  <option value="7d">7 Hari Terakhir</option>
                  <option value="14d">14 Hari Terakhir</option>
                  <option value="30d">30 Hari Terakhir</option>
                  <option value="mtd">Bulan Ini</option>
                  <option value="custom">Custom Tanggal</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative w-full sm:w-auto sm:min-w-[205px] shrink-0">
                <select
                  aria-label="Filter status performa"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as PerformanceFilterKey)}
                  className="w-full appearance-none h-[38px] lg:h-[36px] pl-3 pr-8 rounded-lg bg-white border border-[#D1D5DB] text-[13px] lg:text-[12.5px] font-medium text-[#111827] focus:outline-none focus:border-[#5B2C91] cursor-pointer tabular-nums"
                >
                  {statusTabs.map((tab) => (
                    <option key={tab.key} value={tab.key}>
                      {`Status: ${tab.label} (${tab.count})`}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadTeamReport}
              className="h-[38px] lg:h-[36px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:opacity-60 text-white text-[13px] lg:text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-white shrink-0" />
              <span>{downloading ? 'Mengunduh...' : 'Team Leads Report'}</span>
            </button>
          </div>

          {datePreset === 'custom' && (
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 pt-0.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                <label htmlFor="mt-start-date" className="text-[11.5px] font-medium text-[#6B7280] shrink-0">
                  Dari
                </label>
                <input
                  id="mt-start-date"
                  type="date"
                  value={startDate}
                  max={todayKey}
                  onChange={(e) => handleChangeStartDate(e.target.value)}
                  className="w-full sm:w-[140px] h-[36px] px-2.5 rounded-lg bg-white border border-[#D1D5DB] text-[12.5px] text-[#111827] focus:outline-none focus:border-[#5B2C91] tabular-nums"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                <label htmlFor="mt-end-date" className="text-[11.5px] font-medium text-[#6B7280] shrink-0">
                  Sampai
                </label>
                <input
                  id="mt-end-date"
                  type="date"
                  value={endDate}
                  max={todayKey}
                  onChange={(e) => handleChangeEndDate(e.target.value)}
                  className="w-full sm:w-[140px] h-[36px] px-2.5 rounded-lg bg-white border border-[#D1D5DB] text-[12.5px] text-[#111827] focus:outline-none focus:border-[#5B2C91] tabular-nums"
                />
              </div>
            </div>
          )}
        </div>

        {loading ? (
          <div className="py-10 px-4 text-center text-[13px] text-[#6B7280]">
            Memuat data performa tim...
          </div>
        ) : errorMessage && !data ? (
          <div className="py-10 px-4 text-center space-y-2.5">
            <p className="text-[13.5px] font-medium text-[#DC2626]">{errorMessage}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="h-[34px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12.5px] font-semibold transition-colors"
            >
              Muat Ulang
            </button>
          </div>
        ) : isHqLevel1 ? (
          visibleHeads.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2.5">
              <p className="text-[13.5px] font-medium text-[#4B5563]">
                Tidak ada Kepala Cabang yang cocok dengan filter saat ini.
              </p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
                className="h-[34px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12.5px] font-semibold transition-colors"
              >
                Reset Filter
              </button>
            </div>
          ) : (
            <>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">
                      <th className="py-2.5 pl-5 pr-3">Kepala Cabang / Unit</th>
                      <th className="py-2.5 px-3">Sebaran Status RM</th>
                      <th className="py-2.5 px-3 text-right">Leads Aktif</th>
                      <th className="py-2.5 px-3 text-right">Closing / Closed</th>
                      <th className="py-2.5 pl-2 pr-5 w-10" aria-label="Buka tim sales" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6]">
                    {visibleHeads.map((b) => (
                      <tr
                        key={b.head.userId}
                        role="button"
                        tabIndex={0}
                        aria-label={`Lihat tim sales ${b.head.name} (${b.unitName})`}
                        onClick={() => handleOpenBranchTeam(b.head.userId)}
                        onKeyDown={(e) => handleRowKeyDown(e, () => handleOpenBranchTeam(b.head.userId))}
                        className="group cursor-pointer hover:bg-[#F9FAFB] focus:outline-none focus-visible:bg-[#FAF8FD] transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-3 align-middle">
                          <div className="text-[13.5px] font-semibold text-[#111827] leading-snug">
                            {b.head.name}
                          </div>
                          <div className="text-[12px] text-[#6B7280] mt-0.5 flex items-center gap-1.5">
                            <span>{b.head.salesAccount}</span>
                            <span>·</span>
                            <span>{b.unitName}</span>
                            <span>·</span>
                            <span>{b.attendanceDisplay}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-[#374151]">
                              <Users className="w-3 h-3 text-[#6B7280]" />
                              {b.rmCount} RM
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                          <div className="inline-flex flex-nowrap items-center gap-2 text-[12px] font-semibold tabular-nums">
                            <span className="inline-flex items-center gap-1 text-[#DC2626]">
                              <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
                              <span>Di bawah target {b.redCount}</span>
                            </span>
                            <span className="text-[#E5E7EB]">·</span>
                            <span className="inline-flex items-center gap-1 text-[#B45309]">
                              <span className="w-2 h-2 rounded-full bg-[#D97706]" />
                              <span>Mendekati {b.yellowCount}</span>
                            </span>
                            <span className="text-[#E5E7EB]">·</span>
                            <span className="inline-flex items-center gap-1 text-[#15803D]">
                              <span className="w-2 h-2 rounded-full bg-[#15803D]" />
                              <span>Tercapai {b.greenCount}</span>
                            </span>
                            <span className="text-[#E5E7EB]">·</span>
                            <span className="inline-flex items-center gap-1 text-[#6B7280]">
                              <span className="w-2 h-2 rounded-full bg-[#9CA3AF]" />
                              <span>Cuti {b.cutiCount}</span>
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-nums">
                          <div className="text-[13.5px] font-semibold text-[#111827]">
                            {b.totalActiveLeads}{' '}
                            <span className="text-[#9CA3AF] font-normal">/ {b.totalLeads}</span>
                          </div>
                          <div className="text-[11px] text-[#6B7280]">{b.totalClosedTotal} closed</div>
                        </td>

                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-nums">
                          <div className="text-[13.5px] font-semibold text-[#111827]">
                            {b.totalClosedTotal}{' '}
                            <span className="text-[11.5px] font-normal text-[#6B7280]">Closed</span>
                          </div>
                          <div className="text-[11px] text-[#6B7280]">
                            <span className={b.totalClosedWon > 0 ? 'font-semibold text-[#15803D]' : 'text-[#6B7280]'}>
                              {b.totalClosedWon} Won
                            </span>
                            {' · '}
                            <span>{b.totalClosedLost} Lost · {b.totalClosedBySystem || 0} System</span>
                          </div>
                        </td>

                        <td className="py-3.5 pl-2 pr-5 align-middle text-right">
                          <ChevronRight className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#111827] inline-block transition-colors" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="lg:hidden divide-y divide-[#F3F4F6]">
                {visibleHeads.map((b) => (
                  <div
                    key={b.head.userId}
                    role="button"
                    tabIndex={0}
                    aria-label={`Lihat tim sales ${b.head.name} (${b.unitName})`}
                    onClick={() => handleOpenBranchTeam(b.head.userId)}
                    onKeyDown={(e) => handleRowKeyDown(e, () => handleOpenBranchTeam(b.head.userId))}
                    className="p-4 cursor-pointer hover:bg-[#F9FAFB] active:bg-[#F3F4F6] focus:outline-none focus-visible:bg-[#FAF8FD] space-y-2.5 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-semibold text-[#111827] truncate">
                          {b.head.name}
                        </div>
                        <div className="text-[12px] text-[#6B7280] mt-0.5 truncate">
                          {b.unitName} · {b.rmCount} RM · {b.attendanceDisplay}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#9CA3AF] shrink-0 mt-0.5" />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11.5px] font-semibold tabular-nums">
                      <div className="flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#FEE2E2] text-[#DC2626]">
                        <span>Di bawah target {b.redCount}</span>
                      </div>
                      <div className="flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#FEF3C7] text-[#B45309]">
                        <span>Mendekati {b.yellowCount}</span>
                      </div>
                      <div className="flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#DCFCE7] text-[#15803D]">
                        <span>Tercapai {b.greenCount}</span>
                      </div>
                      <div className="flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#F3F4F6] text-[#4B5563]">
                        <span>Cuti {b.cutiCount}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6B7280] tabular-nums">
                      <span>
                        Leads aktif:{' '}
                        <strong className="text-[#111827]">
                          {b.totalActiveLeads} / {b.totalLeads}
                        </strong>
                      </span>
                      <span>
                        Closed: <strong className="text-[#111827]">{b.totalClosedTotal}</strong>{' '}
                        (
                        <strong className={b.totalClosedWon > 0 ? 'text-[#15803D]' : 'text-[#374151]'}>
                          {b.totalClosedWon} Won
                        </strong>
                        {' · '}
                        {b.totalClosedLost} Lost · {b.totalClosedBySystem || 0} System)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )
        ) : activeCounts.ALL === 0 && !debouncedSearch && selectedBranch === 'ALL' && statusFilter === 'ALL' ? (
          <div className="py-10 px-4 text-center text-[13px] text-[#6B7280]">
            Belum ada data sales/RM dalam cakupan posisi/unit ini.
          </div>
        ) : visibleRms.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2.5">
            <p className="text-[13.5px] font-medium text-[#4B5563]">
              {statusFilter !== 'ALL'
                ? 'Tidak ada RM dengan status ini.'
                : 'Tidak ada RM yang cocok dengan filter saat ini.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setSelectedBranch('ALL');
                setSearchQuery('');
              }}
              className="h-[34px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12.5px] font-semibold transition-colors"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[11px] font-semibold text-[#6B7280] uppercase tracking-wider">
                    <th className="py-2.5 pl-5 pr-3">RM</th>
                    <th className="py-2.5 px-3 text-right">Avg Call / Hr</th>
                    <th className="py-2.5 px-3 text-right">Avg Visit / Hr</th>
                    <th className="py-2.5 px-3 text-right">Leads Aktif</th>
                    <th className="py-2.5 px-3 text-right">Closing / Closed</th>
                    <th className="py-2.5 pl-2 pr-5 text-right" aria-label="Buka detail leads RM" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6]">
                  {visibleRms.map((m) => {
                    const status = (m.performanceStatus || 'RED') as TrafficLightStatus;
                    const stStyle = TRAFFIC_LIGHT_STYLES[status];
                    const callColors = getMetricColorClasses(status, Boolean(m.callMet));
                    const visitColors = getMetricColorClasses(status, Boolean(m.visitMet));
                    const statusReason = getStatusReasonText(m);
                    const attendanceDisplay = m.attendanceDisplay || m.attendanceToday;

                    return (
                      <tr
                        key={m.userId}
                        onClick={() => onSelectMember(m.userId, m.name)}
                        className="group cursor-pointer hover:bg-[#F9FAFB] transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-3 align-middle">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              title={statusReason}
                              aria-label={statusReason}
                              role="img"
                              className={`w-2.5 h-2.5 rounded-full shrink-0 mt-[5px] ${stStyle.dotClass}`}
                            />
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-[#111827] leading-snug truncate">
                                {m.name}
                              </div>
                              <div className="text-[12px] text-[#6B7280] mt-0.5 truncate">
                                {m.salesAccount} · {attendanceDisplay}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-nums">
                          {m.onLeave ? (
                            <span className="text-[13px] text-[#6B7280]">—</span>
                          ) : (
                            <span className={`text-[13.5px] font-semibold ${callColors.textClass}`}>
                              {formatDecimalID(m.avgCallPerDay)}{' '}
                              {m.callTarget != null && <span className="text-[#9CA3AF] font-normal">/ {m.callTarget}</span>}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-nums">
                          {m.onLeave ? (
                            <span className="text-[13px] text-[#6B7280]">—</span>
                          ) : (
                            <span className={`text-[13.5px] font-semibold ${visitColors.textClass}`}>
                              {formatDecimalID(m.avgVisitPerDay)}{' '}
                              {m.visitTarget != null && <span className="text-[#9CA3AF] font-normal">/ {m.visitTarget}</span>}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-nums">
                          <div className="text-[13.5px] font-semibold text-[#111827]">
                            {m.activeLeads}{' '}
                            <span className="text-[#9CA3AF] font-normal">/ {m.totalLeads}</span>
                          </div>
                          <div className="text-[11px] text-[#6B7280]">{m.actionedCount} hari ini</div>
                        </td>

                        <td className="py-3.5 px-3 align-middle text-right whitespace-nowrap tabular-nums">
                          <div className="text-[13.5px] font-semibold text-[#111827]">
                            {m.closedTotal}{' '}
                            <span className="text-[11.5px] font-normal text-[#6B7280]">Closed</span>
                          </div>
                          <div className="text-[11px] text-[#6B7280]">
                            <span className={m.closedWon > 0 ? 'font-semibold text-[#15803D]' : 'text-[#6B7280]'}>
                              {m.closedWon} Won
                            </span>
                            {' · '}
                            <span>{m.closedLost} Lost · {m.closedBySystem || 0} System</span>
                          </div>
                        </td>

                        <td className="py-3.5 pl-2 pr-5 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {m.onLeave && m.role !== 'SPV' && m.role !== 'HQ' && (
                              <button
                                type="button"
                                disabled={m.activeLeads === 0}
                                title={
                                  m.activeLeads === 0
                                    ? 'Tidak ada lead aktif (Open/Pending)'
                                    : `Oper semua ${m.activeLeads} lead aktif dari ${m.name}`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setBulkSourceRm({
                                    userId: m.userId,
                                    name: m.name,
                                    salesAccount: m.salesAccount,
                                    unitId: m.unitId,
                                    unitName: m.unitName,
                                    activeCount: m.activeLeads,
                                  });
                                }}
                                className="h-[30px] px-2.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                                <span>Oper Semua Lead Aktif</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectMember(m.userId, m.name);
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
                              className="h-[32px] px-3 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <span>Detail</span>
                              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="lg:hidden divide-y divide-[#F3F4F6]">
              {visibleRms.map((m) => {
                const status = (m.performanceStatus || 'RED') as TrafficLightStatus;
                const stStyle = TRAFFIC_LIGHT_STYLES[status];
                const callColors = getMetricColorClasses(status, Boolean(m.callMet));
                const visitColors = getMetricColorClasses(status, Boolean(m.visitMet));
                const statusReason = getStatusReasonText(m);
                const attendanceDisplay = m.attendanceDisplay || m.attendanceToday;

                return (
                  <div
                    key={m.userId}
                    className="p-4 hover:bg-[#F9FAFB] space-y-2.5 transition-colors"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`Buka leads ${m.name} (${statusReason})`}
                      onClick={() => onSelectMember(m.userId, m.name)}
                      onKeyDown={(e) => handleRowKeyDown(e, () => onSelectMember(m.userId, m.name))}
                      className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5B2C91]/25 rounded-md space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            title={statusReason}
                            aria-label={statusReason}
                            role="img"
                            className={`w-2.5 h-2.5 rounded-full shrink-0 mt-[6px] ${stStyle.dotClass}`}
                          />
                          <div className="min-w-0">
                            <div className="text-[14.5px] font-semibold text-[#111827] leading-snug truncate">
                              {m.name}
                            </div>
                            <div className="text-[12px] text-[#6B7280] mt-0.5 truncate">
                              {m.salesAccount} · {attendanceDisplay}
                            </div>
                          </div>
                        </div>
                      </div>

                      {m.onLeave ? (
                        <div className="pl-5 text-[12.5px] text-[#6B7280]">
                          Cuti resmi · dikecualikan dari target harian
                        </div>
                      ) : (
                        <div className="pl-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] tabular-nums">
                          <div>
                            <span className="text-[#6B7280]">Call </span>
                            <span className={`font-semibold ${callColors.textClass}`}>
                              {formatDecimalID(m.avgCallPerDay)} {m.callTarget != null && `/ ${m.callTarget}`}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#6B7280]">Visit </span>
                            <span className={`font-semibold ${visitColors.textClass}`}>
                              {formatDecimalID(m.avgVisitPerDay)} {m.visitTarget != null && `/ ${m.visitTarget}`}
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="pl-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#6B7280] tabular-nums">
                        <span>
                          Leads aktif:{' '}
                          <strong className="text-[#111827]">
                            {m.activeLeads} / {m.totalLeads}
                          </strong>{' '}
                          <span className="text-[11px]">({m.actionedCount} hr ini)</span>
                        </span>
                        <span>
                          Closed: <strong className="text-[#111827]">{m.closedTotal}</strong>{' '}
                          (
                          <strong className={m.closedWon > 0 ? 'text-[#15803D]' : 'text-[#374151]'}>
                            {m.closedWon} Won
                          </strong>
                          {' · '}
                          {m.closedLost} Lost · {m.closedBySystem || 0} System)
                        </span>
                      </div>
                    </div>

                    <div className="pt-1 space-y-2">
                      {m.onLeave && m.role !== 'SPV' && m.role !== 'HQ' && (
                        <button
                          type="button"
                          disabled={m.activeLeads === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            setBulkSourceRm({
                              userId: m.userId,
                              name: m.name,
                              salesAccount: m.salesAccount,
                              unitId: m.unitId,
                              unitName: m.unitName,
                              activeCount: m.activeLeads,
                            });
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="w-full min-h-[44px] px-3 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                          <span>Oper Semua Lead Aktif ({m.activeLeads})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMember(m.userId, m.name);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="w-full min-h-[44px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <span>Detail</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <p className="text-[12px] text-[#6B7280] leading-relaxed px-0.5 tabular-nums">
        <span className="font-semibold text-[#374151]">Keterangan status:</span>{' '}
        <span className="font-medium text-[#DC2626]">Di bawah target</span>: Call &lt; {callTarget}/hr &amp; Visit &lt;{' '}
        {visitTarget}/hr · <span className="font-medium text-[#B45309]">Mendekati</span>: salah satu target Call atau
        Visit tercapai · <span className="font-medium text-[#15803D]">Tercapai</span>: Call &ge; {callTarget}/hr &amp;
        Visit &ge; {visitTarget}/hr · <span className="font-medium text-[#4B5563]">Cuti</span>: cuti resmi.
      </p>

      {bulkSourceRm && (
        <BulkReassignModal
          sourceRm={bulkSourceRm}
          onClose={() => setBulkSourceRm(null)}
          onSuccess={(message) => {
            setBulkSourceRm(null);
            setBulkNotice(message);
            setReloadNonce((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
