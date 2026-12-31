import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Plus, X } from 'lucide-react';
import { api, CalendarData, User, formatDateID, isAbortError } from '../api';
import { getDateKeyInTimeZone } from '../utils/displayFormat';
import { CustomerAvatar } from '../components/CustomerLeadCard';
import { MyLeavesPage } from './MyLeavesPage';

const key = (date: Date) => date.toISOString().slice(0, 10);
const empty: CalendarData = { startDate: '', endDate: '', effectiveDays: 0, coverage: { dataComplete: true, missingYears: [] }, holidays: [], leaves: [], appointments: [] };
export function CalendarPage({ user, onOpenLead, onAttendanceRefresh, initialRequestLeave = false }: {
  user: User; onOpenLead: (id: string) => void; onAttendanceRefresh?: () => void; initialRequestLeave?: boolean;
}) {
  const leaveDialogRef=useRef<HTMLDivElement>(null);
  const today = getDateKeyInTimeZone(new Date(), user.workSchedule?.timezone || 'Asia/Jakarta');
  const [month, setMonth] = useState(today.slice(0, 7)), [selected, setSelected] = useState(today);
  const [data, setData] = useState<CalendarData>(empty), [loading, setLoading] = useState(true);
  const [error, setError] = useState(''), [leaveOpen, setLeaveOpen] = useState(initialRequestLeave);
  const [reload, setReload] = useState(0);
  const dates = useMemo(() => {
    const first = new Date(`${month}-01T12:00:00Z`); first.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => { const date = new Date(first); date.setUTCDate(first.getUTCDate() + i); return key(date); });
  }, [month]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    api.calendar(dates[0], dates[41], { signal: controller.signal }).then(setData)
      .catch(e => { if (!isAbortError(e)) setError(e.message || 'Gagal memuat kalender.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [dates, reload]);
  useEffect(() => {
    if(!leaveOpen) return;
    const previousFocus=document.activeElement as HTMLElement,previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const frame=requestAnimationFrame(()=>leaveDialogRef.current?.querySelector<HTMLElement>('button')?.focus());
    const close=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){setLeaveOpen(false);setReload(n=>n+1);}
      if(e.key==='Tab'&&leaveDialogRef.current){
        const nodes=[...leaveDialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')].filter(n=>n.offsetParent!==null);
        const first=nodes[0],last=nodes[nodes.length-1];
        if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
        else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',close);
    return ()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',close);document.body.style.overflow=previousOverflow;previousFocus?.focus();};
  },[leaveOpen]);
  function changeMonth(delta: number) {
    const date = new Date(`${month}-01T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + delta);
    setMonth(key(date).slice(0, 7)); setSelected(key(date));
  }
  const holidays = data.holidays.filter(h => h.date === selected);
  const leaves = data.leaves.filter(l => l.startDate <= selected && l.endDate >= selected);
  const appointments = data.appointments.filter(a => a.date === selected);
  const customers = [...new Set(appointments.map(a => a.customerId))].map(id => appointments.filter(a => a.customerId === id));
  function closeLeave() { setLeaveOpen(false); setReload(n => n + 1); }
  return <div className="min-w-0 space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-4 lg:space-y-0">
    <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3F4F6] px-4 py-4 sm:px-5"><div><h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#111827]"><CalendarDays className="h-4 w-4 text-[#5B2C91]" />Calendar</h2><p className="mt-1 text-[11.5px] text-[#6B7280]">Janji follow-up, cuti, dan hari libur dalam satu kalender.</p></div><button type="button" onClick={() => setLeaveOpen(true)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#5B2C91] px-3.5 text-[12px] font-semibold text-white hover:bg-[#4A1E7A]"><Plus className="h-3.5 w-3.5" />Ajukan cuti / Riwayat</button></header>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5"><div className="flex items-center gap-2"><button type="button" aria-label="Bulan sebelumnya" onClick={() => changeMonth(-1)} className="rounded-lg border border-[#E5E7EB] p-2 text-[#6B7280] hover:bg-[#F9FAFB]"><ChevronLeft className="h-4 w-4" /></button><h3 className="min-w-[140px] text-center text-[13px] font-semibold text-[#111827]">{new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`))}</h3><button type="button" aria-label="Bulan berikutnya" onClick={() => changeMonth(1)} className="rounded-lg border border-[#E5E7EB] p-2 text-[#6B7280] hover:bg-[#F9FAFB]"><ChevronRight className="h-4 w-4" /></button></div><button type="button" onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }} className="rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] px-3 py-2 text-[11.5px] font-semibold text-[#5B2C91]">Hari ini</button></div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 border-y border-[#F3F4F6] bg-[#FAFAFC] px-4 py-2.5 text-[10.5px] sm:px-5">{[['bg-red-500', 'Libur nasional'], ['bg-amber-500', 'Cuti bersama'], ['bg-emerald-500', 'Cuti disetujui'], ['bg-slate-400', 'Cuti menunggu'], ['bg-[#5B2C91]', 'Janji follow-up']].map(([color, name]) => <span key={name} className="inline-flex items-center gap-1.5 text-[#6B7280]"><span className={`h-1.5 w-1.5 rounded-full ${color}`} />{name}</span>)}</div>
      {error && <p role="alert" className="m-4 rounded-lg bg-red-50 p-3 text-[12px] text-red-700">{error}</p>}
      {!data.coverage.dataComplete && <p className="mx-4 mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11.5px] text-amber-800">Data hari libur {data.coverage.missingYears.join(', ')} belum tersedia. Average untuk rentang tersebut belum dapat dipastikan.</p>}
      <div className="grid grid-cols-7 border-b border-[#E5E7EB] text-center text-[10.5px] font-semibold text-[#6B7280]">{['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day, i) => <span key={day} className={`py-2.5 ${i === 6 ? 'text-red-600' : ''}`}>{day}</span>)}</div>
      <div className={`grid grid-cols-7 ${loading ? 'opacity-50' : ''}`} aria-busy={loading}>
        {dates.map(date => {
          const day = new Date(`${date}T12:00:00Z`), weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
          const hs = data.holidays.filter(h => h.date === date), ls = data.leaves.filter(l => l.startDate <= date && l.endDate >= date), aps = data.appointments.filter(a => a.date === date);
          const apCustomers = new Set(aps.map(a => a.customerId)).size;
          const labels = [...hs.map(h => ({ name: `${h.kind === 'COLLECTIVE_LEAVE' ? 'CB · ' : ''}${h.name}`, style: h.kind === 'NATIONAL_HOLIDAY' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800' })), ...ls.map(l => ({ name: l.statusCode === 'APPROVED' ? 'Cuti' : 'Cuti menunggu', style: l.statusCode === 'APPROVED' ? 'bg-emerald-50 text-emerald-700' : 'border border-dashed border-slate-300 text-slate-600' })), ...(apCustomers ? [{ name: `${apCustomers} janji`, style: 'bg-[#F4EFFB] text-[#5B2C91]' }] : [])];
          return <button type="button" key={date} data-date={date} aria-pressed={selected === date} aria-label={`${formatDateID(date)}${labels.length ? ', ' + labels.map(l => l.name).join(', ') : ''}`} onClick={() => setSelected(date)} className={`min-h-[82px] min-w-0 border-b border-r border-[#F0F0F3] p-1.5 text-left align-top transition-colors sm:min-h-[112px] sm:p-2.5 ${selected === date ? 'relative bg-[#FAF8FD] ring-2 ring-inset ring-[#5B2C91]' : weekend ? 'bg-[#FAFAFC]' : 'bg-white hover:bg-[#FCFAFE]'} ${!date.startsWith(month) ? 'opacity-45' : ''}`}><span className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${date === today ? 'bg-[#5B2C91] text-white' : hs.some(h => h.kind === 'NATIONAL_HOLIDAY') || day.getUTCDay() === 0 ? 'text-red-600' : 'text-[#374151]'}`}>{day.getUTCDate()}</span><span className="block space-y-0.5">{labels.slice(0, 2).map((label, i) => <span key={i} title={label.name} className={`block truncate rounded px-1 py-0.5 text-[8.5px] font-medium sm:text-[10px] ${label.style}`}>{label.name}</span>)}{labels.length > 2 && <span className="block pl-1 text-[9px] text-[#6B7280]">+{labels.length - 2} lainnya</span>}</span></button>;
        })}
      </div>
    </section>
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:sticky lg:top-[88px]" aria-label="Agenda tanggal terpilih"><div className="mb-3 flex items-center justify-between"><h3 className="text-[13px] font-semibold text-[#111827]">Agenda · {formatDateID(selected)}</h3><span className="text-[10.5px] text-[#9CA3AF]">{selected === today ? 'Hari ini' : ''}</span></div><div className="space-y-3">
      {holidays.map(h => <div key={h.kind + h.name} className={`rounded-lg border px-3 py-2.5 text-[12px] ${h.kind === 'NATIONAL_HOLIDAY' ? 'border-red-100 bg-red-50 text-red-700' : 'border-amber-100 bg-amber-50 text-amber-800'}`}><strong>{h.kind === 'NATIONAL_HOLIDAY' ? 'Libur nasional' : 'Cuti bersama'}</strong> · {h.name}</div>)}
      {leaves.map(l => <div key={l.leaveRequestId} className={`rounded-lg border px-3 py-2.5 text-[12px] ${l.statusCode === 'APPROVED' ? 'border-emerald-100 bg-emerald-50 text-emerald-800' : 'border-dashed border-slate-300 bg-slate-50 text-slate-600'}`}><strong>{l.name} · {l.statusCode === 'APPROVED' ? 'Disetujui' : 'Menunggu persetujuan'}</strong><p className="mt-1 text-[11px]">{formatDateID(l.startDate)} – {formatDateID(l.endDate)}</p><p className="mt-1 text-[11px]">{l.reason}</p></div>)}
      {customers.map(items => (
        <div key={items[0].customerId} className="rounded-xl border border-[#E9DFF4] bg-[#FCFAFE] p-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <CustomerAvatar name={items[0].clientName} src={items[0].customerPhotoUrl} />
            <div className="min-w-0 flex-1">
              <h4 className="text-[12px] font-semibold text-[#111827] truncate">{items[0].clientName}</h4>
              <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-[#5B2C91]">
                <MapPin className="h-3 w-3 shrink-0" />
                <span>Janji follow-up · {items.length} lead</span>
              </p>
            </div>
          </div>
          <div className="mt-2.5 divide-y divide-[#E9DFF4]">
            {items.map(item => (
              <article
                key={item.leadId}
                className="flex items-center justify-between gap-2.5 py-2.5 first:pt-1 last:pb-0 min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11.5px] font-medium text-[#374151] break-words">{item.product}</div>
                  {item.remarks && (
                    <p className="mt-0.5 text-[10.5px] text-[#6B7280] break-words">{item.remarks}</p>
                  )}
                  {(item.completed || selected < today) && (
                    <span
                      className={`mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        item.completed
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-red-50 text-red-700 border border-red-200'
                      }`}
                    >
                      {item.completed ? 'Lead selesai' : 'Lewat jadwal'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenLead(item.leadId)}
                  className="bg-[#5B2C91] hover:bg-[#4A1E7A] text-white rounded-lg px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1 shrink-0 transition-colors"
                >
                  <span>Lihat lead</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </article>
            ))}
          </div>
        </div>
      ))}
      {!holidays.length && !leaves.length && !appointments.length && <div className="rounded-lg border border-dashed border-[#E5E7EB] px-4 py-6 text-center text-[12px] text-[#9CA3AF]"><Clock className="mx-auto mb-2 h-5 w-5" />Belum ada agenda pada tanggal ini.</div>}
    </div><p className="mt-4 text-[10.5px] leading-relaxed text-[#9CA3AF]">Janji mengikuti Next Action Date terbaru pada follow-up. Ubah jadwal melalui form follow-up lead. Hari libur dan cuti disetujui dikecualikan dari hari efektif KPI tanpa pengurangan ganda.</p></section>
    {leaveOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#111827]/45 p-2 sm:p-5" role="dialog" aria-modal="true" aria-label="Pengajuan dan riwayat cuti"><div ref={leaveDialogRef} className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-[#FAFAFC]"><header className="flex items-center justify-between border-b border-[#E5E7EB] bg-white px-5 py-4"><h3 className="text-[14px] font-semibold text-[#111827]">Pengajuan dan riwayat cuti</h3><button type="button" onClick={closeLeave} aria-label="Tutup pengajuan cuti" className="rounded-lg p-1.5 text-[#6B7280]"><X className="h-5 w-5" /></button></header><div className="overflow-y-auto p-4"><MyLeavesPage user={user} initialStartDate={selected} onBack={closeLeave} onAttendanceRefresh={onAttendanceRefresh} /></div></div></div>}
  </div>;
}
