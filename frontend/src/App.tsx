import { CalendarPage } from './pages/CalendarPage';
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import {
  api,
  AttendanceRecord,
  formatIDR,
  getToken,
  setToken,
  User,
  WorkSchedule,
  reportApiError,
  SESSION_EXPIRED_EVENT,
} from './api';
import { Layout, NavKey } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { MyLeadsPage } from './pages/MyLeadsPage';
import { NewOwnLeadPage } from './pages/NewOwnLeadPage';
import { LeadDetailPage } from './pages/LeadDetailPage';
import { MonitoringTeamPage } from './pages/MonitoringTeamPage';
import { MyLeavesPage } from './pages/MyLeavesPage';
import { ProfilePage } from './pages/ProfilePage';
import { LeadsReportPage } from './pages/LeadsReportPage';
import { MorningCheckInModal } from './components/MorningCheckInModal';
import {
  DEFAULT_WORK_SCHEDULE,
  MyLeadsQuickFilter,
  resolveWorkSchedule,
} from './utils/displayFormat';

interface RouteState {
  page: NavKey;
  selectedLeadId: string | null;
  returnPage: NavKey;
  selectedDownlineNik: string;
  selectedDownlineName: string;
  myLeadsQuickFilter?: MyLeadsQuickFilter;
  selectedBranchHeadId?: string;
}

const ROUTE_STORAGE_KEY = 'mdirect_nav_state';

function parseQuickFilterParam(): MyLeadsQuickFilter {
  const f = new URLSearchParams(window.location.search).get('filter');
  if (f === 'follow-up' || f === 'overdue' || f === 'priority') return f;
  return 'all';
}

function parseRouteFromLocation(saved?: Partial<RouteState> | null): RouteState {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const fallbackReturn: NavKey = saved?.returnPage || 'dashboard';

  if (path === '/my-leads') {
    return {
      page: 'my-leads',
      selectedLeadId: null,
      returnPage: 'my-leads',
      selectedDownlineNik: '',
      selectedDownlineName: '',
      myLeadsQuickFilter: parseQuickFilterParam(),
    };
  }
  if (path === '/follow-up') {
    return {
      page: 'my-leads',
      selectedLeadId: null,
      returnPage: 'my-leads',
      selectedDownlineNik: '',
      selectedDownlineName: '',
      myLeadsQuickFilter: 'follow-up',
    };
  }
  if (path === '/my-leads/new') {
    return {
      page: 'new-lead',
      selectedLeadId: null,
      returnPage: saved?.returnPage === 'dashboard' ? 'dashboard' : 'my-leads',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }
  if (path === '/my-leaves' || path === '/calendar') {
    return {
      page: 'my-leaves',
      selectedLeadId: null,
      returnPage: 'dashboard',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }
  if (path === '/leave-requests') {
    return {
      page: 'leave-requests',
      selectedLeadId: null,
      returnPage: 'dashboard',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }
  if (path === '/profile') {
    return {
      page: 'profile',
      selectedLeadId: null,
      returnPage: 'dashboard',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }
  if (path === '/reports/leads') {
    return {
      page: 'report-leads',
      selectedLeadId: null,
      returnPage: 'report-leads',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }
  if (path === '/reports/team-leads') {
    return {
      page: 'report-team-leads',
      selectedLeadId: null,
      returnPage: 'report-team-leads',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }
  if (path === '/monitoring-team') {
    const headParam = new URLSearchParams(window.location.search).get('head') || '';
    return {
      page: 'monitoring-team',
      selectedLeadId: null,
      returnPage: 'monitoring-team',
      selectedDownlineNik: '',
      selectedDownlineName: '',
      selectedBranchHeadId: headParam,
    };
  }
  const downlineMatch = path.match(/^\/monitoring-team\/([^/]+)$/);
  if (downlineMatch) {
    const key = decodeURIComponent(downlineMatch[1]);
    return {
      page: 'downline-leads',
      selectedLeadId: null,
      returnPage: 'monitoring-team',
      selectedDownlineNik: key,
      selectedDownlineName: saved?.selectedDownlineNik === key ? saved.selectedDownlineName || '' : '',
    };
  }
  const leadMatch = path.match(/^\/leads\/([0-9a-fA-F-]+)$/);
  if (leadMatch) {
    return {
      page: 'lead-detail',
      selectedLeadId: leadMatch[1],
      returnPage: fallbackReturn === 'lead-detail' ? 'my-leads' : fallbackReturn,
      selectedDownlineNik: saved?.selectedDownlineNik || '',
      selectedDownlineName: saved?.selectedDownlineName || '',
      myLeadsQuickFilter: saved?.myLeadsQuickFilter || 'all',
    };
  }
  if (path === '/dashboard') {
    return {
      page: 'dashboard',
      selectedLeadId: null,
      returnPage: 'dashboard',
      selectedDownlineNik: '',
      selectedDownlineName: '',
    };
  }

  if (saved?.page) {
    if ((saved.page as string) === 'follow-up') {
      return {
        page: 'my-leads',
        selectedLeadId: null,
        returnPage: 'my-leads',
        selectedDownlineNik: '',
        selectedDownlineName: '',
        myLeadsQuickFilter: 'follow-up',
      };
    }
    if (saved.page === 'lead-detail' && !saved.selectedLeadId) {
      return {
        page: 'my-leads',
        selectedLeadId: null,
        returnPage: 'my-leads',
        selectedDownlineNik: '',
        selectedDownlineName: '',
        myLeadsQuickFilter: saved.myLeadsQuickFilter || 'all',
      };
    }
    if (saved.page === 'downline-leads' && !saved.selectedDownlineNik) {
      return {
        page: 'monitoring-team',
        selectedLeadId: null,
        returnPage: 'monitoring-team',
        selectedDownlineNik: '',
        selectedDownlineName: '',
      };
    }
    return {
      page: saved.page,
      selectedLeadId: saved.selectedLeadId ?? null,
      returnPage: saved.returnPage || 'dashboard',
      selectedDownlineNik: saved.selectedDownlineNik || '',
      selectedDownlineName: saved.selectedDownlineName || '',
      myLeadsQuickFilter: saved.myLeadsQuickFilter || 'all',
    };
  }

  return {
    page: 'dashboard',
    selectedLeadId: null,
    returnPage: 'dashboard',
    selectedDownlineNik: '',
    selectedDownlineName: '',
    myLeadsQuickFilter: 'all',
  };
}

function buildPathForRoute(state: RouteState): string {
  switch (state.page) {
    case 'my-leads':
      return state.myLeadsQuickFilter && state.myLeadsQuickFilter !== 'all'
        ? `/my-leads?filter=${encodeURIComponent(state.myLeadsQuickFilter)}`
        : '/my-leads';
    case 'new-lead':
      return '/my-leads/new';
    case 'my-leaves':
      return '/calendar';
    case 'leave-requests':
      return '/leave-requests';
    case 'monitoring-team':
      return state.selectedBranchHeadId
        ? `/monitoring-team?head=${encodeURIComponent(state.selectedBranchHeadId)}`
        : '/monitoring-team';
    case 'downline-leads':
      return state.selectedDownlineNik
        ? `/monitoring-team/${encodeURIComponent(state.selectedDownlineNik)}`
        : '/monitoring-team';
    case 'lead-detail':
      return state.selectedLeadId ? `/leads/${encodeURIComponent(state.selectedLeadId)}` : '/my-leads';
    case 'profile':
      return '/profile';
    case 'report-leads':
      return '/reports/leads';
    case 'report-team-leads':
      return '/reports/team-leads';
    case 'dashboard':
    default:
      return '/dashboard';
  }
}

function readSavedRoute(): Partial<RouteState> | null {
  try {
    const raw = sessionStorage.getItem(ROUTE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<RouteState>;
  } catch {
    return null;
  }
}

function writeSavedRoute(state: RouteState) {
  try {
    sessionStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function isSupervisorRole(u: User): boolean {
  return Boolean(u.canMonitorTeam || u.role === 'SPV' || u.role === 'HQ');
}

function guardRouteForUser(state: RouteState, u: User): RouteState {
  if (
    !isSupervisorRole(u) &&
    (state.page === 'monitoring-team' ||
      state.page === 'downline-leads' ||
      state.page === 'leave-requests' ||
      state.page === 'report-team-leads')
  ) {
    return {
      page: 'dashboard',
      selectedLeadId: null,
      returnPage: 'dashboard',
      selectedDownlineNik: '',
      selectedDownlineName: '',
      myLeadsQuickFilter: 'all',
    };
  }
  return state;
}

export default function App() {
  const initialRoute = parseRouteFromLocation(readSavedRoute());

  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [page, setPage] = useState<NavKey>(initialRoute.page);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(initialRoute.selectedLeadId);
  const [selectedLeadMeta, setSelectedLeadMeta] = useState<{
    clientName: string;
    referenceNo: string;
    leadsType: string;
  } | null>(null);
  const [returnPage, setReturnPage] = useState<NavKey>(initialRoute.returnPage);
  const [selectedDownlineNik, setSelectedDownlineNik] = useState<string>(initialRoute.selectedDownlineNik);
  const [selectedDownlineName, setSelectedDownlineName] = useState<string>(initialRoute.selectedDownlineName);
  const [selectedDownlineCode, setSelectedDownlineCode] = useState<string>('');
  const [downlineOrigin, setDownlineOrigin] = useState<'dashboard' | 'monitoring-team'>(
    initialRoute.returnPage === 'dashboard' ? 'dashboard' : 'monitoring-team'
  );
  const [myLeadsQuickFilter, setMyLeadsQuickFilter] = useState<MyLeadsQuickFilter>(
    initialRoute.myLeadsQuickFilter || 'all'
  );
  const [selectedBranchHeadId, setSelectedBranchHeadId] = useState<string>(
    initialRoute.selectedBranchHeadId || ''
  );
  const [myLeadCount, setMyLeadCount] = useState<number>(0);
  const [myLeadsHeaderSummary, setMyLeadsHeaderSummary] = useState<string>('');
  const [myLeadsEligibleCount, setMyLeadsEligibleCount] = useState<number>(0);
  const [followUpSignal, setFollowUpSignal] = useState(0);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord | null>(null);
  const [checkInLocationName, setCheckInLocationName] = useState<string>('');
  const [workSchedule, setWorkSchedule] = useState<WorkSchedule>(DEFAULT_WORK_SCHEDULE);
  const [calendarRequestLeave,setCalendarRequestLeave]=useState(false);
  const [checkInBypassedForLeave, setCheckInBypassedForLeave] = useState<boolean>(false);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
    setMyLeadCount(0);
    setMyLeadsHeaderSummary('');
    setSelectedLeadMeta(null);
    setSelectedDownlineName('');
    setSelectedDownlineCode('');
    setSelectedDownlineNik('');
    setDownlineOrigin('monitoring-team');
    setSelectedLeadId(null);
    setMyLeadsQuickFilter('all');
    setSelectedBranchHeadId('');
    setTodayAttendance(null);
    setCheckInLocationName('');
    setCheckInBypassedForLeave(false);
    setPage('dashboard');
    setReturnPage('dashboard');
    try {
      sessionStorage.removeItem(ROUTE_STORAGE_KEY);
    } catch {
      // ignore
    }
    window.history.replaceState(null, '', '/');
  }, []);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, clearSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, clearSession);
  }, [clearSession]);

  const applyRoute = useCallback((next: RouteState, historyMode: 'push' | 'replace' | 'none' = 'push') => {
    const normalized: RouteState = {
      ...next,
      myLeadsQuickFilter: next.myLeadsQuickFilter || 'all',
      selectedBranchHeadId: next.selectedBranchHeadId || '',
    };
    setPage(normalized.page);
    setSelectedLeadId(normalized.selectedLeadId);
    setReturnPage(normalized.returnPage);
    setSelectedDownlineNik(normalized.selectedDownlineNik);
    setSelectedDownlineName(normalized.selectedDownlineName);
    if (normalized.page !== 'downline-leads' && normalized.page !== 'lead-detail') {
      setSelectedDownlineCode('');
    }
    setMyLeadsQuickFilter(normalized.myLeadsQuickFilter || 'all');
    setSelectedBranchHeadId(normalized.selectedBranchHeadId || '');
    if (normalized.page !== 'lead-detail') {
      setSelectedLeadMeta(null);
    }
    writeSavedRoute(normalized);
    const targetPath = buildPathForRoute(normalized);
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (historyMode === 'push' && currentFull !== targetPath) {
      window.history.pushState(null, '', targetPath);
    } else if (historyMode === 'replace' && currentFull !== targetPath) {
      window.history.replaceState(null, '', targetPath);
    }
  }, []);

  const hydrateUserState = useCallback((u: User) => {
    setUser(u);
    setMyLeadCount(Number(u.activeLeadsBadgeCount ?? 0));
    setWorkSchedule(resolveWorkSchedule(u, null));
    if (u.todayAttendance?.checkedIn && u.todayAttendance.workModeCode) {
      setCheckInLocationName(u.todayAttendance.locationName || '');
      setTodayAttendance(u.todayAttendance);
    } else if (u.attendanceToday) {
      setTodayAttendance({
        checkedIn: true,
        businessDate: '',
        workModeCode: u.attendanceToday,
        checkedInAt: u.attendanceCheckedInAt || null,
      });
    } else {
      setTodayAttendance(null);
    }
  }, []);

  const refreshMyLeadCount = useCallback(() => {
    api
      .me()
      .then((u) => hydrateUserState(u))
      .catch(reportApiError);
  }, [hydrateUserState]);

  const handleMyLeadsSummaryChange = useCallback((total: number, totalAmount: number) => {
    setMyLeadsHeaderSummary(`${total} leads · ${formatIDR(totalAmount)}`);
  }, []);

  const syncAttendanceFromDb = useCallback(async () => {
    try {
      const u = await api.me();
      hydrateUserState(u);
    } catch (error) {
      reportApiError(error);
    }
  }, [hydrateUserState]);

  useEffect(() => {
    if (!getToken()) {
      setChecking(false);
      return;
    }
    api
      .me()
      .then((u) => {
        hydrateUserState(u);
        setCheckInBypassedForLeave(false);
        const restored = guardRouteForUser(parseRouteFromLocation(readSavedRoute()), u);
        applyRoute(restored, 'replace');
      })
      .catch(reportApiError)
      .finally(() => setChecking(false));
  }, [applyRoute, hydrateUserState]);

  useEffect(() => {
    if (!user) return;
    const handlePopState = () => {
      const parsed = guardRouteForUser(parseRouteFromLocation(readSavedRoute()), user);
      applyRoute(parsed, 'none');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user, applyRoute]);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] text-[13px] text-[#6B7280]">
        Memuat M|Direct Portal...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onSuccess={(u) => {
          hydrateUserState(u);
          setCheckInBypassedForLeave(false);
          const nextRoute = guardRouteForUser(
            window.location.pathname && window.location.pathname !== '/'
              ? parseRouteFromLocation(null)
              : {
                  page: 'dashboard',
                  selectedLeadId: null,
                  returnPage: 'dashboard',
                  selectedDownlineNik: '',
                  selectedDownlineName: '',
                  myLeadsQuickFilter: 'all',
                },
            u
          );
          applyRoute(nextRoute, 'replace');
        }}
      />
    );
  }

  const isSpv = isSupervisorRole(user);

  const headerMeta: Record<NavKey, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Dashboard',
      subtitle: '',
    },
    'my-leads': {
      title: 'My Leads',
      subtitle: 'Kelola antrean follow up, prioritas nasabah, campaign leads HO, dan own leads Anda',
    },
    'new-lead': {
      title: 'Tambah Lead',
      subtitle: 'Catat prospek baru dari aktivitas NTB, Walk-In Customer, atau hasil event',
    },
    'my-leaves': {
      title: 'Calendar',
      subtitle: 'Jadwal follow-up, cuti, dan hari libur',
    },
    'leave-requests': {
      title: 'Persetujuan Cuti Tim (Leave Requests)',
      subtitle: 'Tinjau dan proses permohonan cuti/izin dari tim di bawah posisi Anda',
    },
    'lead-detail': {
      title: selectedLeadMeta?.clientName || 'Detail & Follow Up Nasabah',
      subtitle: selectedLeadMeta
        ? `Ref ${selectedLeadMeta.referenceNo} · ${selectedLeadMeta.leadsType}`
        : 'Data prospek, formulir follow up, riwayat pipeline kronologis, dan komentar coaching',
    },
    'monitoring-team': {
      title: 'Monitoring Team',
      subtitle: 'Hierarki posisi tim, status kehadiran harian, dan progres tindak lanjut leads',
    },
    'downline-leads': {
      title: selectedDownlineName ? `Leads · ${selectedDownlineName}` : 'Leads Downline',
      subtitle: 'Pantau progres, coaching, dan oper lead RM.',
    },
    profile: {
      title: 'Profile & Upline',
      subtitle: 'Identitas pegawai, unit kerja, kehadiran hari ini, dan jalur pelaporan atasan',
    },
    'report-leads': {
      title: 'Leads Report',
      subtitle: 'Tinjau daftar leads Anda dan unduh laporan Excel (.xlsx)',
    },
    'report-team-leads': {
      title: 'Team Leads Report',
      subtitle: 'Tinjau daftar leads tim dalam cakupan Anda dan unduh laporan Excel (.xlsx)',
    },
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch (error) {
      reportApiError(error);
    } finally {
      clearSession();
    }
  };

  const handleBackFromDownline = () => {
    const target: NavKey = downlineOrigin === 'dashboard' ? 'dashboard' : 'monitoring-team';
    applyRoute({
      page: target,
      selectedLeadId: null,
      returnPage: target,
      selectedDownlineNik: '',
      selectedDownlineName: '',
      selectedBranchHeadId: target === 'monitoring-team' ? selectedBranchHeadId : '',
    });
  };

  const handleBackFromNewLead = () => {
    const target: NavKey = returnPage === 'dashboard' ? 'dashboard' : 'my-leads';
    applyRoute({
      page: target,
      selectedLeadId: null,
      returnPage: target,
      selectedDownlineNik: '',
      selectedDownlineName: '',
      myLeadsQuickFilter,
    });
  };

  const handleMobileBackFromNewLead = () => {
    applyRoute({
      page: 'my-leads',
      selectedLeadId: null,
      returnPage: 'my-leads',
      selectedDownlineNik: '',
      selectedDownlineName: '',
      myLeadsQuickFilter,
    });
  };

  const downlineMobileSubtitle = [selectedDownlineCode, myLeadsHeaderSummary].filter(Boolean).join(' · ');

  return (
    <Layout
      user={user}
      activeNav={page}
      returnNav={returnPage}
      title={headerMeta[page].title}
      titleBadge={
        page === 'downline-leads' ? (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FAF8FD] border border-[#DDD6FE] text-[11px] font-semibold text-[#5B2C91] whitespace-nowrap">
            Mode pantau
          </span>
        ) : undefined
      }
      subtitle={
        page === 'my-leads'
          ? myLeadsHeaderSummary || headerMeta['my-leads'].subtitle
          : headerMeta[page].subtitle
      }
      mobileSubtitle={
        page === 'my-leads'
          ? myLeadsHeaderSummary || undefined
          : page === 'downline-leads'
          ? downlineMobileSubtitle || ''
          : page === 'my-leaves' ||
            page === 'leave-requests' ||
            page === 'new-lead' ||
            page === 'report-leads' ||
            page === 'report-team-leads'
          ? ''
          : undefined
      }
      onMobileBack={
        page === 'downline-leads'
          ? handleBackFromDownline
          : page === 'new-lead'
          ? handleMobileBackFromNewLead
          : undefined
      }
      headerAction={
        page === 'my-leads' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={myLeadsEligibleCount === 0}
              title={
                myLeadsEligibleCount === 0
                  ? 'Tidak ada lead aktif yang dapat di-follow-up'
                  : 'Pilih beberapa lead untuk follow-up sekaligus'
              }
              onClick={() => setFollowUpSignal((n) => n + 1)}
              className="h-[38px] px-3.5 rounded-lg border border-[#5B2C91] bg-white text-[#5B2C91] hover:bg-purple-50 disabled:opacity-50 disabled:cursor-not-allowed text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Follow Up Banyak</span>
            </button>
            <button
              type="button"
              onClick={() =>
                applyRoute({
                  page: 'new-lead',
                  selectedLeadId: null,
                  returnPage: 'my-leads',
                  selectedDownlineNik: '',
                  selectedDownlineName: '',
                  myLeadsQuickFilter,
                })
              }
              className="h-[38px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Lead baru</span>
            </button>
          </div>
        ) : page === 'downline-leads' ? (
          <button
            type="button"
            onClick={handleBackFromDownline}
            className="h-[38px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Kembali</span>
          </button>
        ) : page === 'new-lead' ? (
          <button
            type="button"
            onClick={handleBackFromNewLead}
            className="h-[38px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Kembali</span>
          </button>
        ) : undefined
      }
      leadCount={myLeadCount}
      onNavigate={(k) => {
        setCalendarRequestLeave(false);
        applyRoute({
          page: k,
          selectedLeadId: null,
          returnPage: k,
          selectedDownlineNik: '',
          selectedDownlineName: '',
          myLeadsQuickFilter: 'all',
        });
        refreshMyLeadCount();
      }}
      onLogout={handleLogout}
    >
      {page === 'dashboard' && (
        <DashboardPage
          user={user}
          todayAttendance={todayAttendance}
          checkInLocationName={checkInLocationName}
          onAttendanceUpdated={(att, loc) => {
            setTodayAttendance(att);
            if (loc) setCheckInLocationName(loc);
            setUser((prev) =>
              prev
                ? {
                    ...prev,
                    attendanceToday: att.workModeCode || prev.attendanceToday,
                    attendanceCheckedInAt: att.checkedInAt || prev.attendanceCheckedInAt,
                    todayAttendance: att,
                  }
                : prev
            );
          }}
          onNewLead={() => {
            applyRoute({
              page: 'new-lead',
              selectedLeadId: null,
              returnPage: 'dashboard',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            });
          }}
          onOpenLead={(id) => {
            setSelectedLeadMeta(null);
            applyRoute({
              page: 'lead-detail',
              selectedLeadId: id,
              returnPage: 'dashboard',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            });
          }}
          onNavigate={(k, opts) => {
            setCalendarRequestLeave(Boolean(opts?.requestLeave));
            applyRoute({
              page: k,
              selectedLeadId: null,
              returnPage: k,
              selectedDownlineNik: '',
              selectedDownlineName: '',
              myLeadsQuickFilter: opts?.quickFilter || 'all',
              selectedBranchHeadId: opts?.branchHeadId || '',
            });
            refreshMyLeadCount();
          }}
          onSelectDownline={(memberKey, name) => {
            setDownlineOrigin('dashboard');
            setSelectedDownlineCode('');
            applyRoute({
              page: 'downline-leads',
              selectedLeadId: null,
              returnPage: 'dashboard',
              selectedDownlineNik: memberKey,
              selectedDownlineName: name || '',
            });
          }}
          onAttendanceChange={(att) => {
            setUser((prev) => (prev ? { ...prev, attendanceToday: att } : prev));
          }}
        />
      )}

      {page === 'my-leads' && (
        <MyLeadsPage
          mode="my"
          user={user}
          initialQuickFilter={myLeadsQuickFilter}
          onSummaryChange={handleMyLeadsSummaryChange}
          onEligibleCountChange={setMyLeadsEligibleCount}
          followUpSignal={followUpSignal}
          onQuickFilterChange={(qf) => {
            setMyLeadsQuickFilter(qf);
            const nextState: RouteState = {
              page: 'my-leads',
              selectedLeadId: null,
              returnPage: 'my-leads',
              selectedDownlineNik: '',
              selectedDownlineName: '',
              myLeadsQuickFilter: qf,
            };
            writeSavedRoute(nextState);
            const targetPath = buildPathForRoute(nextState);
            if (`${window.location.pathname}${window.location.search}` !== targetPath) {
              window.history.replaceState(null, '', targetPath);
            }
          }}
          onNewLead={() => {
            applyRoute({
              page: 'new-lead',
              selectedLeadId: null,
              returnPage: 'my-leads',
              selectedDownlineNik: '',
              selectedDownlineName: '',
              myLeadsQuickFilter,
            });
          }}
          onOpenLead={(id) => {
            setSelectedLeadMeta(null);
            applyRoute({
              page: 'lead-detail',
              selectedLeadId: id,
              returnPage: 'my-leads',
              selectedDownlineNik: '',
              selectedDownlineName: '',
              myLeadsQuickFilter,
            });
          }}
        />
      )}

      {page === 'new-lead' && (
        <NewOwnLeadPage
          onBack={() => {
            const backTarget: NavKey = returnPage === 'dashboard' ? 'dashboard' : 'my-leads';
            applyRoute({
              page: backTarget,
              selectedLeadId: null,
              returnPage: backTarget,
              selectedDownlineNik: '',
              selectedDownlineName: '',
              myLeadsQuickFilter,
            });
          }}
          onCreated={() => {
            refreshMyLeadCount();
            applyRoute({
              page: 'my-leads',
              selectedLeadId: null,
              returnPage: 'my-leads',
              selectedDownlineNik: '',
              selectedDownlineName: '',
              myLeadsQuickFilter: 'all',
            });
          }}
        />
      )}

      {page === 'lead-detail' && selectedLeadId && (
        <LeadDetailPage
          leadId={selectedLeadId}
          user={user}
          onBack={() => {
            refreshMyLeadCount();
            applyRoute({
              page: returnPage,
              selectedLeadId: null,
              returnPage,
              selectedDownlineNik: returnPage === 'downline-leads' ? selectedDownlineNik : '',
              selectedDownlineName: returnPage === 'downline-leads' ? selectedDownlineName : '',
              myLeadsQuickFilter,
            });
          }}
          onLeadLoaded={(lead) =>
            setSelectedLeadMeta({
              clientName: lead.clientName,
              referenceNo: lead.referenceNo,
              leadsType: lead.leadsType,
            })
          }
          onUpdated={refreshMyLeadCount}
        />
      )}

      {page === 'my-leaves' && <CalendarPage user={user} initialRequestLeave={calendarRequestLeave || checkInBypassedForLeave || new URLSearchParams(window.location.search).get('action') === 'request-leave'} onAttendanceRefresh={()=>syncAttendanceFromDb()} onOpenLead={id=>applyRoute({page:'lead-detail',selectedLeadId:id,returnPage:'my-leaves',selectedDownlineNik:'',selectedDownlineName:''})} />}
      {page === 'leave-requests' && (
        <MyLeavesPage
          user={user}
          initialTab='approvals'
          onBack={() =>
            applyRoute({
              page: 'dashboard',
              selectedLeadId: null,
              returnPage: 'dashboard',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            })
          }
          onAttendanceRefresh={() => syncAttendanceFromDb()}
        />
      )}

      {page === 'monitoring-team' && (
        <MonitoringTeamPage
          initialSelectedHeadUserId={selectedBranchHeadId || null}
          onOpenTeamReport={() =>
            applyRoute({
              page: 'report-team-leads',
              selectedLeadId: null,
              returnPage: 'report-team-leads',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            })
          }
          onSelectedHeadChange={(headId) => {
            const nextHead = headId || '';
            setSelectedBranchHeadId(nextHead);
            const nextState: RouteState = {
              page: 'monitoring-team',
              selectedLeadId: null,
              returnPage: 'monitoring-team',
              selectedDownlineNik: '',
              selectedDownlineName: '',
              selectedBranchHeadId: nextHead,
            };
            writeSavedRoute(nextState);
            const targetPath = buildPathForRoute(nextState);
            if (`${window.location.pathname}${window.location.search}` !== targetPath) {
              window.history.replaceState(null, '', targetPath);
            }
          }}
          onSelectMember={(memberKey, name) => {
            setDownlineOrigin('monitoring-team');
            setSelectedDownlineCode('');
            applyRoute({
              page: 'downline-leads',
              selectedLeadId: null,
              returnPage: 'monitoring-team',
              selectedDownlineNik: memberKey,
              selectedDownlineName: name || '',
              selectedBranchHeadId,
            });
          }}
        />
      )}

      {page === 'report-leads' && <LeadsReportPage key="report-leads" scope="my" user={user} />}

      {page === 'report-team-leads' && isSpv && (
        <LeadsReportPage key="report-team-leads" scope="team" user={user} />
      )}

      {page === 'profile' && (
        <ProfilePage
          onAvatarChange={avatarUrl => setUser(current => current?.userId === user.userId ? { ...current, avatarUrl } : current)}
          user={user}
          workSchedule={workSchedule}
          todayAttendance={todayAttendance}
          onBackToDashboard={() =>
            applyRoute({
              page: 'dashboard',
              selectedLeadId: null,
              returnPage: 'dashboard',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            })
          }
          onNavigateLeaves={() =>
            applyRoute({
              page: 'my-leaves',
              selectedLeadId: null,
              returnPage: 'dashboard',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            })
          }
          onLogout={handleLogout}
        />
      )}

      {page === 'downline-leads' && (
        <MyLeadsPage
          mode="downline"
          user={user}
          downlineNik={selectedDownlineNik}
          onSummaryChange={handleMyLeadsSummaryChange}
          onNewLead={() => {}}
          onBackToTeam={handleBackFromDownline}
          onStaffLoaded={(staff) => {
            setSelectedDownlineName(staff.name);
            setSelectedDownlineCode(staff.salesAccount || '');
            writeSavedRoute({
              page: 'downline-leads',
              selectedLeadId: null,
              returnPage: downlineOrigin,
              selectedDownlineNik,
              selectedDownlineName: staff.name,
            });
          }}
          onOpenLead={(id) => {
            setSelectedLeadMeta(null);
            applyRoute({
              page: 'lead-detail',
              selectedLeadId: id,
              returnPage: 'downline-leads',
              selectedDownlineNik,
              selectedDownlineName,
            });
          }}
        />
      )}

      {!todayAttendance?.checkedIn && !checkInBypassedForLeave && page !== 'my-leaves' && page !== 'leave-requests' && (
        <MorningCheckInModal
          user={user}
          workSchedule={workSchedule}
          onCheckedIn={(att, loc) => {
            setTodayAttendance(att);
            setCheckInLocationName(loc);
            setUser((prev) =>
              prev
                ? {
                    ...prev,
                    attendanceToday: att.workModeCode || prev.attendanceToday,
                    attendanceCheckedInAt: att.checkedInAt || prev.attendanceCheckedInAt,
                    todayAttendance: att,
                  }
                : prev
            );
          }}
          onProceedToLeave={() => {
            setCheckInBypassedForLeave(true);
            applyRoute({
              page: 'my-leaves',
              selectedLeadId: null,
              returnPage: 'dashboard',
              selectedDownlineNik: '',
              selectedDownlineName: '',
            });
          }}
        />
      )}
    </Layout>
  );
}
