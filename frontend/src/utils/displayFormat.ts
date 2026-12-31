import type { WorkSchedule } from '../api';

export type MyLeadsQuickFilter = 'all' | 'follow-up' | 'overdue' | 'priority';
export type TrafficLightStatus = 'RED' | 'YELLOW' | 'GREEN' | 'CUTI';
export type PerformanceFilterKey = 'ALL' | TrafficLightStatus;
export type AttendanceTone = 'wfo' | 'wfh' | 'cuti' | 'missing';

export interface StatusVisualStyle {
  badgeClass: string;
  dotClass: string;
  chipIdleClass: string;
  chipActiveClass: string;
  leftAccentClass: string;
  cardBorderClass: string;
}

export const TRAFFIC_LIGHT_STYLES: Record<TrafficLightStatus, StatusVisualStyle> = {
  RED: {
    badgeClass: 'bg-[#FEE2E2] border border-[#FECACA] text-[#DC2626]',
    dotClass: 'bg-[#DC2626]',
    chipIdleClass: 'bg-[#FEE2E2] border border-[#FECACA] text-[#DC2626] hover:bg-[#FECACA]/70',
    chipActiveClass: 'bg-[#DC2626] border border-[#DC2626] text-white shadow-sm',
    leftAccentClass: 'border-l-4 border-l-[#DC2626]',
    cardBorderClass: 'border-[#FECACA]',
  },
  YELLOW: {
    badgeClass: 'bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309]',
    dotClass: 'bg-[#D97706]',
    chipIdleClass: 'bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] hover:bg-[#FDE68A]/70',
    chipActiveClass: 'bg-[#B45309] border border-[#B45309] text-white shadow-sm',
    leftAccentClass: 'border-l-4 border-l-[#D97706]',
    cardBorderClass: 'border-[#FDE68A]',
  },
  GREEN: {
    badgeClass: 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D]',
    dotClass: 'bg-[#15803D]',
    chipIdleClass: 'bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D] hover:bg-[#BBF7D0]/70',
    chipActiveClass: 'bg-[#15803D] border border-[#15803D] text-white shadow-sm',
    leftAccentClass: 'border-l-4 border-l-[#15803D]',
    cardBorderClass: 'border-[#BBF7D0]',
  },
  CUTI: {
    badgeClass: 'bg-[#F3F4F6] border border-[#E5E7EB] text-[#4B5563]',
    dotClass: 'bg-[#6B7280]',
    chipIdleClass: 'bg-[#F3F4F6] border border-[#E5E7EB] text-[#4B5563] hover:bg-[#E5E7EB]',
    chipActiveClass: 'bg-[#4B5563] border border-[#4B5563] text-white shadow-sm',
    leftAccentClass: 'border-l-4 border-l-[#9CA3AF]',
    cardBorderClass: 'border-[#E5E7EB]',
  },
};

export const PERFORMANCE_STATUS_LABELS: Record<TrafficLightStatus, string> = {
  RED: 'Di bawah target',
  YELLOW: 'Mendekati',
  GREEN: 'Tercapai',
  CUTI: 'Cuti',
};

export function getMetricColorClasses(status: TrafficLightStatus, met: boolean): {
  textClass: string;
  barClass: string;
  boxClass: string;
  subLabel: string;
} {
  if (status === 'CUTI') {
    return {
      textClass: 'text-[#4B5563]',
      barClass: 'bg-[#9CA3AF]',
      boxClass: 'bg-[#F3F4F6] border-[#E5E7EB] text-[#4B5563]',
      subLabel: 'Dikecualikan',
    };
  }
  if (status === 'RED') {
    return {
      textClass: 'text-[#DC2626]',
      barClass: 'bg-[#DC2626]',
      boxClass: 'bg-[#FEE2E2]/65 border-[#FECACA] text-[#DC2626]',
      subLabel: 'Kurang',
    };
  }
  if (status === 'GREEN' || met) {
    return {
      textClass: 'text-[#15803D]',
      barClass: 'bg-[#15803D]',
      boxClass: 'bg-[#DCFCE7]/70 border-[#BBF7D0] text-[#15803D]',
      subLabel: 'Tercapai',
    };
  }
  return {
    textClass: 'text-[#B45309]',
    barClass: 'bg-[#D97706]',
    boxClass: 'bg-[#FEF3C7]/75 border-[#FDE68A] text-[#B45309]',
    subLabel: 'Kurang',
  };
}

export const DEFAULT_WORK_SCHEDULE: WorkSchedule = {
  startTime: '08:00',
  cutoffTime: '17:00',
  timezone: 'Asia/Jakarta',
  timezoneLabel: 'WIB',
};

const ID_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const RAW_COORD_REGEX = /\(?\s*-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\s*\)?/g;
const ADMIN_PART_REGEX =
  /^(daerah\s+khusus|dki\s+jakarta|jakarta\s+(selatan|pusat|timur|barat|utara)|jawa\s+(barat|tengah|timur)|banten|sumatera|kalimantan|sulawesi|papua|bali|nusa\s+tenggara|maluku|indonesia|provinsi\b|kota\b|kabupaten\b|kab\.\b|kecamatan\b|kec\.\b|kelurahan\b|kel\.\b|rw\b|rt\b|\d{5}$)/i;
const STREET_PART_REGEX = /^(jalan|jl\.?|gang|gg\.?|komplek|kompleks|kav\.?|boulevard|blvd\.?)\b/i;

export function labelForTimezone(timezone?: string | null): string {
  const tz = (timezone || '').trim();
  if (tz === 'Asia/Makassar' || tz === 'Asia/Ujung_Pandang') return 'WITA';
  if (tz === 'Asia/Jayapura') return 'WIT';
  return 'WIB';
}

export function resolveWorkSchedule(
  user?: { workSchedule?: WorkSchedule | null } | null,
  master?: { workSchedule?: WorkSchedule | null; settings?: Record<string, string> } | null
): WorkSchedule {
  const src = user?.workSchedule || master?.workSchedule;
  const settings = master?.settings || {};
  const timezone = (src?.timezone || settings.timezone || DEFAULT_WORK_SCHEDULE.timezone).trim();
  const timezoneLabel = (
    src?.timezoneLabel ||
    settings.timezone_label ||
    labelForTimezone(timezone)
  ).trim();
  const startTime = (src?.startTime || settings.work_start_time || DEFAULT_WORK_SCHEDULE.startTime).trim();
  const cutoffTime = (src?.cutoffTime || settings.cutoff_time || DEFAULT_WORK_SCHEDULE.cutoffTime).trim();
  return { startTime, cutoffTime, timezone, timezoneLabel };
}

export function getDateKeyInTimeZone(date: Date = new Date(), timeZone: string = 'Asia/Jakarta'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local calendar date
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatClockInTimeZone(date: Date = new Date(), timeZone: string = 'Asia/Jakarta'): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace('.', ':');
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

export function formatClockWithZone(date: Date, schedule: WorkSchedule): string {
  return `${formatClockInTimeZone(date, schedule.timezone)} ${schedule.timezoneLabel}`;
}

export function formatEyebrowDateInTimeZone(
  date: Date = new Date(),
  timeZone: string = 'Asia/Jakarta'
): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
      .format(date)
      .toUpperCase();
  } catch {
    return date
      .toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
      .toUpperCase();
  }
}

export function parseDateKeyLocal(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(baseKey: string, deltaDays: number): string {
  const d = parseDateKeyLocal(baseKey);
  d.setDate(d.getDate() + deltaDays);
  return formatDateKeyLocal(d);
}

export function diffDaysInclusive(startKey: string, endKey: string): number {
  const s = parseDateKeyLocal(startKey);
  const e = parseDateKeyLocal(endKey);
  const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diff + 1);
}

export function formatRangeShortID(startKey: string, endKey: string): string {
  const s = parseDateKeyLocal(startKey);
  const e = parseDateKeyLocal(endKey);
  const sDay = String(s.getDate()).padStart(2, '0');
  const eDay = String(e.getDate()).padStart(2, '0');
  const sMon = ID_MONTHS_SHORT[s.getMonth()];
  const eMon = ID_MONTHS_SHORT[e.getMonth()];
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    return `${sDay}–${eDay} ${eMon} ${e.getFullYear()}`;
  }
  if (s.getFullYear() === e.getFullYear()) {
    return `${sDay} ${sMon}–${eDay} ${eMon} ${e.getFullYear()}`;
  }
  return `${sDay} ${sMon} ${s.getFullYear()}–${eDay} ${eMon} ${e.getFullYear()}`;
}

export function formatRangeCompactID(startKey: string, endKey: string): string {
  const s = parseDateKeyLocal(startKey);
  const e = parseDateKeyLocal(endKey);
  const sDay = String(s.getDate()).padStart(2, '0');
  const eDay = String(e.getDate()).padStart(2, '0');
  const sMon = ID_MONTHS_SHORT[s.getMonth()];
  const eMon = ID_MONTHS_SHORT[e.getMonth()];
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    return `${sDay}–${eDay} ${eMon}`;
  }
  if (s.getFullYear() === e.getFullYear()) {
    return `${sDay} ${sMon}–${eDay} ${eMon}`;
  }
  return `${sDay} ${sMon} ${s.getFullYear()}–${eDay} ${eMon} ${e.getFullYear()}`;
}

export function formatShortTrendDateID(key: string): { label: string; fullDate: string } {
  const d = parseDateKeyLocal(key);
  return {
    label: `${d.getDate()} ${ID_MONTHS_SHORT[d.getMonth()]}`,
    fullDate: d.toLocaleDateString('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
  };
}

export function formatDecimalID(value: number | null | undefined): string {
  if (value == null) return '—';
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatCompactIDR(amount: number): string {
  const val = Number(amount || 0);
  if (val <= 0) return 'Rp 0';
  if (val >= 1_000_000_000) {
    const m = val / 1_000_000_000;
    const formatted = new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: m % 1 === 0 ? 0 : 1,
      maximumFractionDigits: 2,
    }).format(m);
    return `Rp ${formatted} M`;
  }
  if (val >= 1_000_000) {
    const jt = val / 1_000_000;
    const formatted = new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: jt < 10 && jt % 1 !== 0 ? 1 : 0,
      maximumFractionDigits: jt < 10 ? 1 : 0,
    }).format(jt);
    return `Rp ${formatted} Jt`;
  }
  if (val >= 1_000) {
    return `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(val / 1_000)} Rb`;
  }
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(val);
}

export function formatJtNumber(jt: number): string {
  if (jt <= 0) return '0';
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: jt < 10 && jt % 1 !== 0 ? 1 : 0,
    maximumFractionDigits: jt < 10 ? 1 : 0,
  }).format(jt);
}

export function sanitizeLocationDisplay(loc?: string | null, fallback = 'Lokasi Visit Terverifikasi'): string {
  if (!loc) return fallback;
  const cleaned = loc
    .replace(RAW_COORD_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,\s-]+|[,\s-]+$/g, '')
    .trim();
  return cleaned || fallback;
}

export function formatShortStreetAddress(loc?: string | null): string {
  const clean = sanitizeLocationDisplay(loc);
  if (clean === 'Lokasi Visit Terverifikasi') return clean;
  const parts = clean
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((p) => !ADMIN_PART_REGEX.test(p));
  if (parts.length === 0) return 'Lokasi Visit Terverifikasi';
  const shorten = (s: string) =>
    s.replace(/^Jalan\s+/i, 'Jl. ').replace(/\bProfesor\s+Doktor\b/gi, 'Prof. Dr.');
  const streetIdx = parts.findIndex((p) => STREET_PART_REGEX.test(p));
  if (streetIdx === 0) return shorten(parts[0]);
  if (streetIdx > 0) return `${parts[0]}, ${shorten(parts[streetIdx])}`;
  return shorten(parts[0]);
}

export function getAttendanceDisplayMeta(raw?: string | null): {
  label: string;
  tone: AttendanceTone;
  isLocked: boolean;
} {
  const trimmed = (raw || '').trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'cuti' || lower === 'leave' || lower.includes('cuti')) {
    return { label: 'Cuti Resmi', tone: 'cuti', isLocked: true };
  }
  if (lower === 'wfh') {
    return { label: 'WFH', tone: 'wfh', isLocked: true };
  }
  if (lower === 'wfo') {
    return { label: 'WFO', tone: 'wfo', isLocked: true };
  }
  return { label: 'Belum Check-In', tone: 'missing', isLocked: false };
}
