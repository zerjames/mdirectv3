export interface UserTarget {
  targetId: string;
  name: string;
  targetValue: number;
  description?: string | null;
}

export interface UplineNode {
  level: number;
  userId?: string | null;
  salesAccount?: string | null;
  name?: string | null;
  positionName: string;
  unitName?: string | null;
  region?: string | null;
}

export interface WorkSchedule {
  startTime: string;
  cutoffTime: string;
  timezone: string;
  timezoneLabel: string;
}

export interface AttendanceRecord {
  latitude?: number | null; longitude?: number | null; locationName?: string | null;
  checkedIn: boolean;
  attendanceId?: string | null;
  businessDate: string;
  workModeId?: string | null;
  workModeCode?: string | null;
  workModeName?: string | null;
  leaveRequestId?: string | null;
  checkedInAt?: string | null;
  updatedAt?: string | null;
}

export interface User {
  avatarUrl?: string | null;
  userId: string;
  username: string;
  salesAccount: string;
  nik: string;
  name: string;
  position: string;
  positionCode?: string | null;
  positionId?: string | null;
  assignmentId?: string | null;
  unitId?: string | null;
  unitCode?: string | null;
  unitName: string;
  region?: string | null;
  role: 'RM' | 'SPV' | 'HQ';
  roles?: string[];
  canMonitorTeam?: boolean;
  mktCodes: string;
  uplineNik?: string | null;
  uplineSalesAccount?: string | null;
  uplineName?: string | null;
  uplinePositionName?: string | null;
  uplineChain?: UplineNode[];
  attendanceToday?: string | null;
  attendanceCheckedInAt?: string | null;
  todayAttendance?: AttendanceRecord | null;
  activeLeadsBadgeCount?: number;
  workSchedule?: WorkSchedule;
  targets?: UserTarget[];
  unreadContentCount?: number;
}

export interface Lead {
  customerPhotoUrl?: string | null;
  customerCategoryId?: string;
  segmentId?: string;
  productId?: string;
  channelId?: string; channel?: string; channelCode?: string; sourceLeadId?: string | null; followedUpOnDate?: boolean;
  leadId: string;
  customerId?: string;
  referenceNo: string;
  clientName: string;
  customerCategory: string;
  customerCategoryCode?: string;
  leadsType: string;
  leadTypeCode?: string;
  source: string;
  sourceCode?: string;
  segment: string;
  segmentCode?: string;
  product: string;
  productCode?: string;
  productGroupId?: string | null;
  productGroupCode?: string | null;
  productGroup?: string | null;
  unitId?: string | null;
  unitCode?: string | null;
  unitName?: string;
  unitRegion?: string | null;
  amount: number;
  currencyCode?: string;
  status: string;
  statusClassCode?: 'OPEN' | 'PENDING' | 'CLOSED_WON' | 'CLOSED_LOST' | 'CLOSED_BY_SYSTEM' | string;
  statusCode?: string;
  statusName?: string;
  isClosedWon?: boolean;
  dueDate: string;
  expiredDate?: string | null;
  closedAt?: string | null;
  remarks: string;
  ownerUserId?: string;
  ownerNik: string;
  ownerName?: string;
  actionedToday: boolean;
  lastVisitLocation?: string | null;
  lastVisitLat?: number | null;
  lastVisitLng?: number | null;
  lastActivitySummary?: string | null;
  photoCount?: number;
  commentCount?: number;
  closedResult?: string | null;
  createdAt: string;
  isOverdue?: boolean;
  overdueDays?: number;
  isClosedBySystem?: boolean;
  isPriorityCustomer?: boolean;
  stage?: 'Open' | 'Pending' | 'Closed';
  closedDateKey?: string;
  closedDateLabel?: string;
  groupLabel?: string | null;
}

export interface LeadSelectionResponse {
  customers: { customerId: string; clientName: string; referenceNo: string; leads: Lead[] }[];
  hasMore: boolean; page: number;
}
export interface CalendarData {
  startDate: string; endDate: string; effectiveDays: number;
  coverage: { dataComplete: boolean; missingYears: number[] };
  holidays: { date: string; kind: 'NATIONAL_HOLIDAY' | 'COLLECTIVE_LEAVE'; name: string }[];
  leaves: { leaveRequestId: string; startDate: string; endDate: string; name: string; statusCode: string; reason: string }[];
  appointments: { customerPhotoUrl?: string | null; leadId: string; customerId: string; clientName: string; referenceNo: string; product: string; date: string; remarks?: string; completed: boolean }[];
}
export interface LeadRateStats { date: string; percent: number | null; total: number; open?: number; pending?: number; closed?: number; won?: number; }

export interface LeadBoardGroup {
  followedUpCount?: number;
  key: string;
  dateKey?: string;
  label: string;
  count: number;
  items: Lead[];
}

export interface LeadBoardColumn {
  followedUpCount?: number;
  stage: 'Open' | 'Pending' | 'Closed';
  count: number;
  subtotalAmount: number;
  items: Lead[];
  groups: LeadBoardGroup[];
}

export interface LeadBoardStaff {
  userId: string;
  username?: string;
  salesAccount: string;
  nik: string;
  name: string;
  position: string;
  role: 'RM' | 'SPV' | 'HQ';
  unitId?: string | null;
  unitCode?: string | null;
  unitName: string;
  region?: string | null;
  attendanceToday?: string | null;
  onLeave?: boolean;
}

export interface LeadBoardResponse {
  asOfDate?: string;
  columns: {
    Open: LeadBoardColumn;
    Pending: LeadBoardColumn;
    Closed: LeadBoardColumn;
  };
  quickFilterCounts: {
    all: number;
    followUp: number;
    overdue: number;
    priority: number;
  };
  summary: {
    total: number;
    totalAmount: number;
    overdueCount: number;
    followUpRate?: { date: string; total: number; open: number; pending: number; closed: number; percent: number | null };
    activeOpenPendingCount: number;
    isPastArchiveDateFilter: boolean;
  };
  availableSources: string[];
  staff?: LeadBoardStaff | null;
}

export interface LeadActivity {
  leadActivityId: string;
  leadId: string;
  actorNik: string;
  actorName?: string;
  activityTypeCode?: string;
  activityType: string;
  statusCode?: string;
  activityResult: string;
  statusAfter: string;
  statusClassCode?: string;
  nextActionDate?: string | null;
  remarks?: string | null;
  photoKeys?: string[];
  photoUrls?: string[];
  visitPhotoPath?: string | null;
  visitPhotoName?: string | null;
  visitLocation?: string | null;
  visitLat?: number | null;
  visitLng?: number | null;
  occurredAt?: string;
  createdAt: string;
}

export interface LeadEvent {
  eventId: string;
  leadId: string;
  eventTypeCode: string;
  eventTypeName: string;
  actorNik?: string | null;
  actorName: string;
  previousOwnerName?: string | null;
  previousOwnerSalesAccount?: string | null;
  newOwnerName?: string | null;
  newOwnerSalesAccount?: string | null;
  newStatusName?: string | null;
  statusAfter?: string;
  remarks?: string | null;
  occurredAt: string;
  createdAt: string;
}

export interface PipelineEntry {
  id: string;
  source: 'ACTIVITY' | 'EVENT';
  title: string;
  detail?: string | null;
  statusAfter: string;
  actorName?: string | null;
  remarks?: string | null;
  nextActionDate?: string | null;
  photoUrls?: string[];
  visitPhotoPath?: string | null;
  visitPhotoName?: string | null;
  visitLocation?: string | null;
  visitLat?: number | null;
  visitLng?: number | null;
  occurredAt: string;
  createdAt: string;
}

export interface LeadComment {
  leadCommentId: string;
  leadId: string;
  authorNik: string;
  authorName: string;
  authorRole: string;
  commentText: string;
  createdAt: string;
}

export interface TeamMember {
  callTarget?: number | null;
  visitTarget?: number | null;
  userId: string;
  username?: string;
  salesAccount: string;
  nik: string;
  name: string;
  position: string;
  role?: 'RM' | 'SPV' | 'HQ';
  unitId?: string | null;
  unitCode?: string | null;
  unitName?: string;
  region?: string | null;
  mktCodes: string;
  attendanceToday: string;
  attendanceDisplay?: string;
  attendanceTone?: 'wfo' | 'wfh' | 'cuti' | 'missing';
  actionedCount: number;
  totalLeads: number;
  activeLeads: number;
  closedTotal: number;
  closedWon: number;
  closedLost: number;
  closedBySystem?: number;
  activeCount: number;
  closedCount: number;
  closedWonCount?: number;
  overdueCount?: number;
  totalCalls?: number;
  totalVisits?: number;
  rangeDays?: number;
  cutiDays?: number;
  activeWorkDays?: number;
  avgCallPerDay: number | null;
  avgVisitPerDay: number | null;
  callMet?: boolean;
  visitMet?: boolean;
  onLeave: boolean;
  performanceStatus: 'RED' | 'YELLOW' | 'GREEN' | 'CUTI';
  statusLabel?: 'Merah' | 'Kuning' | 'Hijau' | 'Cuti';
  sublabel?: string;
}

export interface BranchHeadSummary {
  head: {
    userId: string;
    username?: string;
    salesAccount: string;
    nik: string;
    name: string;
    position: string;
    role: string;
    unitId?: string | null;
    unitCode?: string | null;
    unitName?: string;
    region?: string | null;
    mktCodes?: string;
    attendanceToday?: string;
    attendanceDisplay?: string;
    attendanceTone?: 'wfo' | 'wfh' | 'cuti' | 'missing';
    onLeave?: boolean;
  };
  unitKey: string;
  unitName: string;
  attendanceDisplay: string;
  attendanceTone: 'wfo' | 'wfh' | 'cuti' | 'missing';
  rmCount: number;
  redCount: number;
  yellowCount: number;
  greenCount: number;
  cutiCount: number;
  totalLeads: number;
  totalActiveLeads: number;
  totalClosedTotal: number;
  totalClosedWon: number;
  totalClosedLost: number;
  totalClosedBySystem?: number;
}

export interface MonitoringTeamResponse {
  workingDayStats?: {dataComplete: boolean; missingYears: number[]};
  supervisor: User;
  members: TeamMember[];
  branchHeads?: BranchHeadSummary[];
  activeBranchHead?: BranchHeadSummary | null;
  branchOptions?: { id: string; label: string }[];
  isHqDrillDown?: boolean;
  statusCounts?: {
    ALL: number;
    RED: number;
    YELLOW: number;
    GREEN: number;
    CUTI: number;
  };
  startDate: string;
  endDate: string;
  rangeDays: number;
  workingDays?: number;
  callTargetPerDay: number | null;
  visitTargetPerDay: number | null;
}

export interface AssignableRm {
  userId: string;
  username?: string;
  salesAccount: string;
  nik: string;
  name: string;
  position: string;
  unitId?: string | null;
  unitCode?: string | null;
  unitName?: string;
  region?: string | null;
  role: 'RM';
  attendanceToday?: string;
  inMyTeam?: boolean;
}

export interface MasterItem {
  id: string;
  code: string;
  name: string;
}

export interface ProductMasterItem extends MasterItem {
  productGroupId?: string | null;
  productGroupCode?: string | null;
  productGroupName?: string | null;
}

export interface MasterData {
  activities: {
    id?: string;
    activityId: string;
    code?: string;
    name: string;
    requiresGeotag: boolean;
    category?: 'CALL' | 'VISIT' | 'OTHER' | string;
  }[];
  activityResults: {
    id?: string;
    activityResultId: string;
    code?: string;
    name: string;
    statusClassCode?: string;
    status: 'Open' | 'Pending' | 'Closed';
  }[];
  segments: string[];
  products: string[];
  segmentItems?: MasterItem[];
  productItems?: ProductMasterItem[];
  productGroups?: MasterItem[];
  customerCategories?: MasterItem[];
  leadTypes?: MasterItem[];
  leadSources?: MasterItem[];
  leadChannels?: MasterItem[];
  workModes?: MasterItem[];
  leaveTypes?: MasterItem[];
  leaveStatuses?: MasterItem[];
  workSchedule?: WorkSchedule;
  settings: Record<string, string>;
}

export interface LeaveRequest {
  leaveRequestId: string;
  applicantUserId: string;
  applicantName: string;
  applicantSalesAccount: string;
  applicantPosition?: string;
  applicantUnitName?: string;
  approverPositionId?: string;
  approverPositionName: string;
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  statusId: string;
  statusCode: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  statusName: string;
  startDate: string;
  endDate: string;
  reason: string;
  attachmentKeys?: string[];
  attachmentUrls?: string[];
  submittedAt: string;
  decidedByName?: string | null;
  decidedAt?: string | null;
  canApprove?: boolean;
}

export interface DashboardDonutSegment {
  statusClassCode: string;
  key: string;
  label: string;
  shortLabel: string;
  color: string;
  count: number;
  amount: number;
  pct: number;
}

export interface DashboardProductStat {
  product: string;
  pipeline: number;
  closing: number;
  pipelineJt: number;
  closingJt: number;
  leadCount: number;
  wonLeadCount: number;
}

export interface DashboardPriorityCustomer {
  groupKey: string;
  clientName: string;
  referenceNo: string;
  segment: string;
  customerCategory: string;
  products: string[];
  totalAmount: number;
  priorityRank: 0 | 1 | 2;
  compositeRank: number;
  isMuamalatPrioritas: boolean;
  overdueDays: number;
  dueDate: string;
  visitLocation: string | null;
  primaryLeadId: string;
  leadCount: number;
}

export interface DashboardSummary {
  leadRates?: {date: string; followUpRate: LeadRateStats; successRate: LeadRateStats};
  workingDayStats?: {dataComplete: boolean; missingYears: number[]; calendarDays: number; businessDays: number; effectiveDays: number};
  startDate: string;
  endDate: string;
  rangeDays: number;
  workingDays: number;
  activeDays: number;
  activeRmCount: number;
  totalCalls: number;
  totalVisits: number;
  avgCallPerDay: number | null;
  avgVisitPerDay: number | null;
  callTargetPerDay: number | null;
  visitTargetPerDay: number | null;
  chartCallTarget: number | null;
  chartVisitTarget: number | null;
  dailySummary: {
    leadsCreated: number;
    followUpActivities: number;
    leadsFollowedUp: number;
  };
  activityTrend: {
    dateKey: string;
    visit: number;
    call: number;
    total: number;
    isToday?: boolean;
    isWeekend?: boolean;
    nonCutiRmCount?: number;
    callTargetLine?: number;
    visitTargetLine?: number;
  }[];
  teamAttendance: {
    wfo: number;
    wfh: number;
    cuti: number;
    belumCheckIn: number;
    present: number;
    totalMembers: number;
  };
  closingSummary: {
    closedWonCount: number;
    closedWonAmount: number;
    rangeClosedWonCount: number;
    rangeClosedWonAmount: number;
  };
  pipelineDonut: {
    totalLeads: number;
    activeCount: number;
    closedCount: number;
    closedWonCount: number;
    closedLostCount: number;
    closedBySystemCount: number;
    overdueCount: number;
    pendingCount: number;
    openCount: number;
    activePipelineAmount: number;
    closedWonAmount: number;
    totalPipeline: number;
    successRate: number;
    segments: DashboardDonutSegment[];
  };
  productPipeline: DashboardProductStat[];
  priorityCustomers: DashboardPriorityCustomer[];
  priorityFilterCounts: {
    all: number;
    priority: number;
    due: number;
  };
  isHqBranchView: boolean;
  hqBranchHeads: BranchHeadSummary[];
  downlineSummary: TeamMember[];
  targets: (UserTarget & { metricKey: string; unit: string; targetIds: string[] })[];
  unreadContentCount: number;
}

export interface VisitMapApiItem {
  id: string;
  leadId: string;
  clientName: string;
  rmUserId: string;
  rmNik: string;
  rmName: string;
  branchId?: string | null;
  branchCode?: string | null;
  branchName?: string | null;
  branchRegion?: string | null;
  bmName?: string | null;
  product: string;
  status: string;
  statusCode?: string | null;
  statusName?: string | null;
  closedResult?: string | null;
  statusClassCode: string;
  outcome: 'pending' | 'closed_won' | 'closed_lost' | 'closed_by_system';
  amount: number;
  activityType: string;
  activityResult: string;
  visitLocation: string;
  lat: number;
  lng: number;
  visitedAt: string;
  photoPath?: string | null;
  photoName?: string | null;
}

export interface VisitMapBranchOption {
  branchId: string;
  branchName: string;
  bmName?: string | null;
  region?: string | null;
}

export interface VisitMapRmOption {
  nik: string;
  name: string;
  branchId?: string | null;
  branchName?: string | null;
}

export interface VisitMapBranchCluster {
  branchId: string;
  branchName: string;
  bmName?: string | null;
  region?: string | null;
  pendingCount: number;
  closedWonCount: number;
  closedLostCount: number;
  closedBySystemCount?: number;
  totalCount: number;
  totalAmount: number;
  centerLat: number;
  centerLng: number;
}

export interface VisitMapResponse {
  points: VisitMapApiItem[];
  statusCounts: {
    all: number;
    pending: number;
    closedWon: number;
    closedLost: number;
  closedBySystem?: number;
  };
  branchOptions: VisitMapBranchOption[];
  rmOptions: VisitMapRmOption[];
  branchClusters: VisitMapBranchCluster[];
  isMultiBranch: boolean;
}

export interface ReportPreviewItem {
  recordDate: string | null;
  salesAccount: string;
  upline: string;
  referenceNo: string;
  clientName: string;
  leadsType: string;
  activity: string;
  result: string;
  createdDate: string | null;
  expiredDate: string | null;
  closeDate: string | null;
  product: string;
  productCategory: string;
  amount: number;
  status: string;
  aging: number;
  remarks: string;
}

export interface ReportPreviewResponse {
  items: ReportPreviewItem[];
  totalRows: number;
  totalAmount: number;
  page: number;
  size: number;
  totalPages: number;
}

const TOKEN_KEY = 'mdirect_jwt';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(t: string | null) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}

export const SESSION_EXPIRED_EVENT = 'mdirect:session-expired';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function reportApiError(error: unknown) {
  if (isAbortError(error)) return;
  if (error instanceof ApiError && error.status === 401) return;
  window.alert(error instanceof Error ? error.message : 'Tidak dapat memuat data dari server.');
}

async function request(path: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.');
  }
  if (!res.ok) {
    const fallback: Record<number, string> = {
      401: 'Sesi login sudah berakhir. Silakan login kembali.',
      403: 'Anda tidak memiliki akses untuk tindakan ini.',
      409: 'Data telah berubah. Muat ulang sebelum mencoba lagi.',
      413: 'File melebihi batas ukuran upload.',
    };
    const err = await res.json().catch(() => null);
    if (res.status === 401 && path !== '/api/v1/auth/login' && getToken() === token) {
      setToken(null);
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(res.status, err?.message || fallback[res.status] || 'Terjadi kesalahan server.');
  }
  return res;
}

async function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  return (await request(path, options)).json();
}

export interface CreateLeadInput {
  channelId?: string;
  referenceNo: string;
  clientName: string;
  customerCategoryId: string;
  segmentId: string;
  productId: string;
  leadTypeId: string;
  currencyCode: string;
  amount: number;
  remarks?: string;
}

export const api = {
  login: (identifier: string, password: string) =>
    req<{ token: string; user: User }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  logout: () =>
    req<{ message: string }>('/api/v1/auth/logout', { method: 'POST' }),
  uploadAvatar: (photo: File, leadId?: string) => {
    const body = new FormData();
    body.append('photo', photo);
    const path = leadId ? `/api/v1/leads/${leadId}/customer/avatar` : '/api/v1/users/me/avatar';
    return req<{ avatarUrl: string }>(path, { method: 'PUT', body });
  },
  me: () => req<User>('/api/v1/auth/me'),
  master: () => req<MasterData>('/api/v1/master'),
  calendar: (startDate: string, endDate: string, opts?: {signal?: AbortSignal}) => req<CalendarData>(`/api/v1/calendar?startDate=${startDate}&endDate=${endDate}`, {signal:opts?.signal}),
  leadSelection: (params: {q?: string; customerId?: string; leadIds?: string[]; page?: number}, opts?: {signal?: AbortSignal}) => {
    const q=new URLSearchParams();
    if(params.q) q.set('q',params.q);
    if(params.customerId) q.set('customerId',params.customerId);
    if(params.leadIds?.length) q.set('leadIds',params.leadIds.join(','));
    q.set('page',String(params.page || 0));
    return req<LeadSelectionResponse>(`/api/v1/leads/selection?${q}`,{signal:opts?.signal});
  },
  todayAttendance: () => req<AttendanceRecord>('/api/v1/attendance/today'),
  checkIn: (workMode: string, location?: { latitude: number; longitude: number; locationName: string }) =>
    req<AttendanceRecord>('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify({ workMode, ...location }),
    }),
  myLeaves: () => req<LeaveRequest[]>('/api/v1/leaves/my'),
  teamLeaveApprovals: () => req<LeaveRequest[]>('/api/v1/leaves/approvals'),
  submitLeave: (payload: { leaveTypeId: string; startDate: string; endDate: string; reason: string }) =>
    req<{ leaveRequestId: string; statusCode: string; message: string }>('/api/v1/leaves', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  decideLeave: (leaveId: string, decision: 'APPROVED' | 'REJECTED') =>
    req<{ leaveRequestId: string; statusCode: string; message: string }>(`/api/v1/leaves/${leaveId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),
  dashboardSummary: (params?: { startDate?: string; endDate?: string }, opts?: { signal?: AbortSignal }) => {
    const q = new URLSearchParams();
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    const qs = q.toString();
    return req<DashboardSummary>(`/api/v1/dashboard/summary${qs ? `?${qs}` : ''}`, { signal: opts?.signal });
  },
  leadsBoard: (
    params?: {
      scope?: 'my' | 'downline' | 'team';
      memberId?: string;
      quickFilter?: string;
      status?: string;
      source?: string;
        channel?: string;
      search?: string;
      datePreset?: string;
      startDate?: string;
      endDate?: string;
      groupBy?: string;
      sort?: string;
    },
    opts?: { signal?: AbortSignal }
  ) => {
    const q = new URLSearchParams();
    if (params?.scope) q.set('scope', params.scope);
    if (params?.memberId) q.set('memberId', params.memberId);
    if (params?.quickFilter) q.set('quickFilter', params.quickFilter);
    if (params?.status) q.set('status', params.status);
    if (params?.source) q.set('source', params.source);
    if (params?.channel) q.set('channel', params.channel);
    if (params?.search) q.set('search', params.search);
    if (params?.datePreset) q.set('datePreset', params.datePreset);
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    if (params?.groupBy) q.set('groupBy', params.groupBy);
    if (params?.sort) q.set('sort', params.sort);
    const qs = q.toString();
    return req<LeadBoardResponse>(`/api/v1/leads/board${qs ? `?${qs}` : ''}`, { signal: opts?.signal });
  },
  myLeads: (params?: { status?: string; ref?: string; client?: string; scope?: 'my' | 'team' }) => {
    const q = new URLSearchParams();
    if (params?.scope) q.set('scope', params.scope);
    if (params?.status) q.set('status', params.status);
    if (params?.ref) q.set('ref', params.ref);
    if (params?.client) q.set('client', params.client);
    const qs = q.toString();
    return req<Lead[]>(`/api/v1/leads${qs ? `?${qs}` : ''}`);
  },
  followUpQueue: () =>
    req<{ overdueCount: number; pendingCount: number; doneCount: number; totalActive: number; items: Lead[] }>(
      '/api/v1/leads/follow-up'
    ),
  createLead: (payload: CreateLeadInput) =>
    req<Lead>('/api/v1/leads', { method: 'POST', body: JSON.stringify(payload) }),
  updateLead: (leadId: string, payload: CreateLeadInput) =>
    req<Lead>(`/api/v1/leads/${leadId}`, { method: 'PUT', body: JSON.stringify(payload) }),
  reverseGeocode: (latitude: number, longitude: number, opts?: { signal?: AbortSignal }) => {
    const q = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude) });
    return req<{ displayName: string }>(`/api/v1/location/reverse-geocode?${q}`, { signal: opts?.signal });
  },
  leadDetail: (leadId: string) =>
    req<{
      lead: Lead;
      canEdit: boolean;
      canReassign?: boolean;
      activities: LeadActivity[];
      events?: LeadEvent[];
      pipeline?: PipelineEntry[];
      comments: LeadComment[];
    }>(`/api/v1/leads/${leadId}`),
  reassignLead: (leadId: string, payload: { targetUserId: string; reason?: string }) =>
    req<{
      message: string;
      eventId?: string | null;
      previousOwnerUserId: string;
      newOwnerUserId: string;
      lead: Lead;
    }>(`/api/v1/leads/${leadId}/reassign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reassignBulkLeads: (payload: { sourceUserId: string; targetUserId: string; reason?: string }) =>
    req<{
      message: string;
      movedCount: number;
      sourceOwnerUserId: string;
      targetOwnerUserId: string;
      movedLeadIds: string[];
      eventIds: string[];
    }>('/api/v1/leads/reassign-bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitActivity: (formData: FormData) => req<{ activityId: string }>('/api/v1/activities', { method: 'POST', body: formData }),
  submitFollowUp: (leadId: string, formData: FormData) =>
    req<{ message: string }>(`/api/v1/leads/${leadId}/follow-up`, {
      method: 'POST',
      body: formData,
    }),
  addComment: (leadId: string, commentText: string) =>
    req<{ leadCommentId: string }>(`/api/v1/leads/${leadId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ commentText }),
    }),
  monitoringTeam: (
    params?: {
      startDate?: string;
      endDate?: string;
      status?: string;
      branchId?: string;
      search?: string;
      headUserId?: string;
    },
    opts?: { signal?: AbortSignal }
  ) => {
    const q = new URLSearchParams();
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    if (params?.status) q.set('status', params.status);
    if (params?.branchId) q.set('branchId', params.branchId);
    if (params?.search) q.set('search', params.search);
    if (params?.headUserId) q.set('headUserId', params.headUserId);
    const qs = q.toString();
    return req<MonitoringTeamResponse>(`/api/v1/team${qs ? `?${qs}` : ''}`, { signal: opts?.signal });
  },
  assignableRms: (excludeUserId?: string) => {
    const qs = excludeUserId ? `?excludeUserId=${encodeURIComponent(excludeUserId)}` : '';
    return req<AssignableRm[]>(`/api/v1/team/rms${qs}`);
  },
  downlineLeads: (memberKey: string, params?: { status?: string; ref?: string; client?: string }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.ref) q.set('ref', params.ref);
    if (params?.client) q.set('client', params.client);
    const qs = q.toString();
    return req<{ staff: User; leads: Lead[] }>(
      `/api/v1/team/${encodeURIComponent(memberKey)}/leads${qs ? `?${qs}` : ''}`
    );
  },
  teamVisits: (
    params?: {
      startDate?: string;
      endDate?: string;
      branchId?: string;
      rmNik?: string;
      status?: string;
    },
    opts?: { signal?: AbortSignal }
  ) => {
    const q = new URLSearchParams();
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    if (params?.branchId) q.set('branchId', params.branchId);
    if (params?.rmNik) q.set('rmNik', params.rmNik);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return req<VisitMapResponse>(`/api/v1/team/visits${qs ? `?${qs}` : ''}`, { signal: opts?.signal });
  },
  reportPreview: (
    scope: 'my' | 'team',
    filters?: {
      startDate?: string;
      endDate?: string;
      leadTypeId?: string;
      leadsType?: string;
      rmUserId?: string;
      page?: number;
      size?: number;
    }
  ) => {
    const q = new URLSearchParams();
    q.set('scope', scope);
    if (filters?.startDate) q.set('startDate', filters.startDate);
    if (filters?.endDate) q.set('endDate', filters.endDate);
    if (filters?.leadTypeId) q.set('leadTypeId', filters.leadTypeId);
    if (filters?.leadsType) q.set('leadsType', filters.leadsType);
    if (scope === 'team' && filters?.rmUserId) q.set('rmUserId', filters.rmUserId);
    if (filters?.page !== undefined) q.set('page', String(filters.page));
    if (filters?.size !== undefined) q.set('size', String(filters.size));
    return req<ReportPreviewResponse>(`/api/v1/reports/preview?${q.toString()}`);
  },
  downloadReport: async (
    scope: 'my' | 'team',
    filters?: {
      startDate?: string;
      endDate?: string;
      leadTypeId?: string;
      leadsType?: string;
      rmUserId?: string;
    }
  ): Promise<{ downloaded: boolean; rowCount: number }> => {
    const q = new URLSearchParams();
    q.set('scope', scope);
    if (filters?.startDate) q.set('startDate', filters.startDate);
    if (filters?.endDate) q.set('endDate', filters.endDate);
    if (filters?.leadTypeId) q.set('leadTypeId', filters.leadTypeId);
    if (filters?.leadsType) q.set('leadsType', filters.leadsType);
    if (scope === 'team' && filters?.rmUserId) q.set('rmUserId', filters.rmUserId);
    const res = await request(`/api/v1/reports/export?${q.toString()}`);
    const rowCountHeader = res.headers.get('X-Report-Row-Count');
    const rowCount = rowCountHeader !== null ? Number(rowCountHeader) : -1;
    if (rowCount === 0) {
      return { downloaded: false, rowCount: 0 };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename=([^;]+)/i);
    a.download = match ? match[1].replace(/^["']|["']$/g, '').trim() : `MDirect-Leads-Report-${scope}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    return { downloaded: true, rowCount };
  },
};

export function formatIDR(amount: number, currencyCode = 'IDR') {
  const num = new Intl.NumberFormat('id-ID').format(Number(amount || 0));
  if (!currencyCode || currencyCode.toUpperCase() === 'IDR') return 'Rp ' + num;
  return `${currencyCode.toUpperCase()} ${num}`;
}

export function formatDateID(iso?: string | null) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTimeID(iso?: string | null) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ' · ' +
    d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );
}
