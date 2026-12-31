import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, Check, Loader2, MapPin, Search, Upload, X } from 'lucide-react';
import { api, Lead, LeadSelectionResponse, MasterData, isAbortError } from '../api';
import { getDateKeyInTimeZone } from '../utils/displayFormat';
import { CustomerLeadCard, groupCustomerLeads } from './CustomerLeadCard';

type Selected = { lead: Lead; activityResultId: string; nextActionDate: string; remarks: string };
export function BatchActivityModal({ initialIds = [], initialCustomerId, onClose, onSaved }: {
  initialIds?: string[]; initialCustomerId?: string; onClose: () => void; onSaved: () => void;
}) {
  const [master, setMaster] = useState<MasterData>();
  const [selected, setSelected] = useState<Selected[]>([]);
  const [query, setQuery] = useState(''), [search, setSearch] = useState('');
  const [page, setPage] = useState(0), [step, setStep] = useState(1);
  const [activeLeadIndex, setActiveLeadIndex] = useState(0);
  const [results, setResults] = useState<LeadSelectionResponse>({ customers: [], hasMore: false, page: 0 });
  const [loading, setLoading] = useState(true), [initializing, setInitializing] = useState(true);
  const [type, setType] = useState(''), [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [location, setLocation] = useState<{ latitude: number; longitude: number; locationName: string }>();
  const [gpsBusy, setGpsBusy] = useState(false), [saving, setSaving] = useState(false);
  const [error, setError] = useState(''), [gpsError, setGpsError] = useState('');
  const cartRef = useRef<HTMLElement>(null);
  const modalRef = useRef<HTMLFormElement>(null), savingRef = useRef(false); savingRef.current = saving;
  const today = getDateKeyInTimeZone(new Date(), 'Asia/Jakarta');
  const requiresGps = master?.activities.find(a => a.activityId === type)?.requiresGeotag;
  const selectedIds = selected.map(s => s.lead.leadId);
  const selectedGroups = groupCustomerLeads(selected.map(s => s.lead));
  useEffect(() => {
    let active = true;
    (async () => {
      const m = await api.master(), initial: Lead[] = [];
      const batches = initialCustomerId ? [undefined] : Array.from({length:Math.ceil(initialIds.length/100)},(_,i)=>initialIds.slice(i*100,i*100+100));
      for (const ids of batches) {
        let nextPage = 0, more = true;
        while (more && active) {
          const response = await api.leadSelection({ customerId: initialCustomerId, leadIds: ids, page: nextPage++ });
          initial.push(...response.customers.flatMap(c => c.leads)); more = response.hasMore;
        }
      }
      if (active) { setMaster(m); setSelected(initial.map(lead => ({ lead, activityResultId: '', nextActionDate: '', remarks: '' })));
        if ((initialIds.length || initialCustomerId) && !initial.length) setError('Lead yang dipilih sudah tidak tersedia untuk follow-up. Pilih lead lain.'); }
    })().catch(e => { if (active) setError(e.message || 'Gagal memuat pilihan.'); }).finally(() => { if (active) setInitializing(false); });
    const previousFocus = document.activeElement as HTMLElement;
    const previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
    function keydown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !savingRef.current) onClose();
      if (e.key === 'Tab' && modalRef.current) {
        const nodes = [...modalRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')].filter(n => n.offsetParent !== null);
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener('keydown', keydown);
    return () => { active = false; document.removeEventListener('keydown', keydown); previousFocus?.focus(); document.body.style.overflow=previousOverflow; };
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { setPage(0); setSearch(query.trim()); }, 300); return () => clearTimeout(timer); }, [query]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true);
    api.leadSelection({ q: search, page }, { signal: controller.signal }).then(response => {
      setResults(previous => page === 0 ? response : { ...response, customers: [...previous.customers, ...response.customers] });
    }).catch(e => { if (!isAbortError(e)) setError(e.message || 'Pencarian gagal.'); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, page]);
  useEffect(()=>{if(!initializing) modalRef.current?.querySelector<HTMLElement>(step===1?'#lead-search':'select[aria-label="Activity"]')?.focus();},[initializing,step]);
  function toggle(leads: Lead[]) {
    setSelected(current => leads.every(l => current.some(s => s.lead.leadId === l.leadId))
      ? current.filter(s => !leads.some(l => l.leadId === s.lead.leadId))
      : [...current, ...leads.filter(l => !current.some(s => s.lead.leadId === l.leadId)).map(lead => ({ lead, activityResultId: '', nextActionDate: '', remarks: '' }))]);
  }
  function update(id: string, patch: Partial<Selected>) { setSelected(rows => rows.map(s => s.lead.leadId === id ? { ...s, ...patch } : s)); }
  function detectLocation() {
    setGpsError(''); setLocation(undefined);
    if (!navigator.geolocation) { setGpsError('Browser tidak mendukung GPS. Gunakan browser yang mendukung lokasi.'); return; }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(p => {
      const { latitude, longitude } = p.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) setGpsError('Koordinat GPS tidak valid.');
      else {
        const fallback = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
        setLocation({ latitude, longitude, locationName: `Koordinat ${fallback}` });
        api.reverseGeocode(latitude, longitude).then(result => {
          setLocation(current => current?.latitude === latitude && current.longitude === longitude
            ? { latitude, longitude, locationName: result.displayName || `Koordinat ${fallback}` } : current);
        }).catch(() => {});
      }
      setGpsBusy(false);
    }, () => { setGpsError('Izinkan akses lokasi dan aktifkan GPS sebelum menyimpan aktivitas.'); setGpsBusy(false); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (step === 1) { if (selected.length) { setActiveLeadIndex(0); setStep(2); } return; }
    if (saving || initializing) return;
    if (!type || !selected.length || selected.some(s => !s.activityResultId)) { setError('Pilih aktivitas dan hasil untuk setiap lead.'); return; }
    if (requiresGps && !location) { setGpsError('Izin lokasi dan GPS wajib sebelum menyimpan.'); return; }
    setSaving(true); setError('');
    try {
      const data = new FormData();
      data.append('data', new Blob([JSON.stringify({ activityTypeId: type, description, ...(requiresGps ? location : {}),
        results: selected.map(s => ({ leadId: s.lead.leadId, activityResultId: s.activityResultId, nextActionDate: s.nextActionDate || null, remarks: s.remarks })) })], { type: 'application/json' }));
      photos.forEach(file => data.append('photos', file)); await api.submitActivity(data); onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'Gagal menyimpan aktivitas.'); } finally { setSaving(false); }
  }
  const input = 'mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none focus:ring-2 focus:ring-[#5B2C91]/10';
  const cart = selectedGroups.map(group => <CustomerLeadCard key={group.customerId} group={group} today={today} onRemove={id => setSelected(rows => rows.filter(s => s.lead.leadId !== id))} onRemoveCustomer={() => setSelected(rows => rows.filter(s => (s.lead.customerId || s.lead.leadId) !== group.customerId))} />);
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#111827]/45 p-0 sm:p-5" role="dialog" aria-modal="true" aria-labelledby="followup-title">
    <form ref={modalRef} onSubmit={save} className="flex h-[100dvh] w-full max-w-[1024px] flex-col overflow-hidden bg-[#FAFAFC] shadow-xl sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl">
      <header className="shrink-0 border-b border-[#E5E7EB] bg-white px-5 py-4 sm:px-6"><div className="flex items-center justify-between gap-3"><div><h2 id="followup-title" className="text-[16px] font-semibold text-[#111827]">Catat Follow-up</h2><p className="mt-1 text-[11.5px] text-[#6B7280]">Pilih lead, lalu catat hasil aktivitas.</p></div><button type="button" disabled={saving} onClick={onClose} aria-label="Tutup follow-up" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]"><X className="h-5 w-5" /></button></div><div className="mt-4 flex items-center gap-3 text-[11.5px] font-semibold"><span className="inline-flex items-center gap-2 text-[#5B2C91]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5B2C91] text-white">{step === 2 ? <Check className="h-3.5 w-3.5" /> : '1'}</span>Pilih lead</span><span className="h-px w-8 bg-[#DDD6FE]" /><span className={`inline-flex items-center gap-2 ${step === 2 ? 'text-[#5B2C91]' : 'text-[#9CA3AF]'}`}><span className={`flex h-6 w-6 items-center justify-center rounded-full ${step === 2 ? 'bg-[#5B2C91] text-white' : 'bg-[#F3F4F6]'}`}>2</span>Hasil follow-up</span></div></header>
      <div className={`min-h-0 flex-1 p-4 sm:p-6 ${step === 2 ? 'overflow-y-auto' : 'overflow-hidden'}`}>{error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-red-700">{error}</p>}<fieldset disabled={saving || initializing} className="h-full min-h-0">
        {step === 1 ? <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,0.85fr)] items-start gap-5 md:grid-cols-2 md:grid-rows-1"><div className="flex min-h-0 flex-col"><label htmlFor="lead-search" className="mb-2 block shrink-0 text-[12px] font-semibold text-[#374151]">Cari lead</label><div className="relative shrink-0"><Search className="absolute left-3 top-3 h-4 w-4 text-[#9CA3AF]" /><input id="lead-search" autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Nama nasabah, referensi, produk…" className={`${input} !mt-0 !pl-9`} /></div><div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">{loading && <p className="flex items-center gap-2 text-[11.5px] text-[#6B7280]"><Loader2 className="h-3.5 w-3.5 animate-spin" />Mencari lead…</p>}{results.customers.map(group => <CustomerLeadCard key={group.customerId} group={group} today={today} selectedIds={selectedIds} onToggle={lead => toggle([lead])} onToggleCustomer={toggle} />)}{!loading && !results.customers.length && <div className="rounded-xl border border-dashed border-[#D1D5DB] p-6 text-center text-[12px] text-[#6B7280]">Tidak ada lead yang sesuai.<span className="mt-1 block text-[11px]">Lead baru dibuat melalui menu Create Own Lead.</span></div>}{results.hasMore && <button type="button" disabled={loading} onClick={() => setPage(p => p + 1)} className="w-full rounded-lg border border-[#DDD6FE] py-2 text-[12px] font-semibold text-[#5B2C91]">Muat nasabah berikutnya</button>}</div></div><aside ref={cartRef} className="min-h-0 max-h-full overflow-y-auto border-t border-[#E5E7EB] pt-4 md:border-0 md:pt-0"><div className="mb-3 flex items-center justify-between"><h3 className="text-[12px] font-semibold text-[#374151]">Lead terpilih <span className="ml-1 rounded-full bg-[#F4EFFB] px-2 py-0.5 text-[#5B2C91]">{selected.length}</span></h3>{selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="text-[11px] text-[#6B7280] hover:text-red-600">Kosongkan</button>}</div><div className="space-y-3">{initializing ? <p className="text-[12px] text-[#6B7280]">Memuat pilihan…</p> : !selected.length ? <div className="rounded-xl border border-dashed border-[#DDD6FE] bg-[#FAF8FD] px-5 py-10 text-center"><Check className="mx-auto mb-2 h-6 w-6 text-[#C4B5D9]" /><p className="text-[12px] font-medium text-[#5B2C91]">Pilihan lead akan muncul di sini</p><p className="mt-1 text-[11px] text-[#6B7280]">Pilih satu lead atau seluruh lead nasabah.</p></div> : cart}</div></aside></div>
           : <div className="space-y-5"><section className="rounded-xl border border-[#E5E7EB] bg-white p-4"><h3 className="mb-3 text-[12.5px] font-semibold text-[#111827]">Aktivitas bersama <span className="ml-1 font-normal text-[#9CA3AF]">untuk {selected.length} lead</span></h3><div className="grid gap-4 sm:grid-cols-2"><label className="text-[12px] font-medium text-[#374151]">Activity *<select aria-label="Activity" required className={input} value={type} onChange={e => setType(e.target.value)}><option value="">Pilih aktivitas</option>{master?.activities.map(a => <option key={a.activityId} value={a.activityId}>{a.name}</option>)}</select></label><label className="text-[12px] font-medium text-[#374151]">Deskripsi aktivitas<textarea rows={2} className={input} value={description} onChange={e => setDescription(e.target.value)} placeholder="Ringkasan telepon atau kunjungan" /></label></div>{requiresGps && <div className="mt-4 rounded-lg border border-[#E9DFF4] bg-[#FAF8FD] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="inline-flex items-center gap-2 text-[11.5px] text-[#5B2C91]"><MapPin className="h-4 w-4" />{location ? location.locationName : 'Izin lokasi diperlukan untuk aktivitas ini'}</span><button type="button" disabled={gpsBusy} onClick={detectLocation} className="rounded-lg border border-[#DDD6FE] bg-white px-3 py-2 text-[11.5px] font-semibold text-[#5B2C91]">{gpsBusy ? 'Mencari lokasi?' : location ? 'Perbarui GPS' : 'Izinkan & ambil lokasi'}</button></div><p className="mt-2 text-[10.5px] text-[#6B7280]">Alamat perkiraan dari OpenStreetMap. Koordinat tetap tersimpan jika alamat tidak ditemukan.</p></div>}{gpsError && requiresGps && <p role="alert" className="mt-2 text-[11.5px] text-red-700">{gpsError}</p>}<div className="mt-4"><div className="text-[12px] font-medium text-[#374151]">Foto aktivitas <span className="font-normal text-[#9CA3AF]">opsional</span></div><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={()=>document.getElementById('followup-camera')?.click()} className="inline-flex items-center gap-2 rounded-lg border border-[#DDD6FE] px-3 py-2 text-[11.5px] font-semibold text-[#5B2C91]"><Camera className="h-4 w-4" />Ambil foto</button><button type="button" onClick={()=>document.getElementById('followup-files')?.click()} className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] px-3 py-2 text-[11.5px] font-semibold text-[#374151]"><Upload className="h-4 w-4" />Pilih berkas</button><input id="followup-camera" className="hidden" type="file" accept="image/*" capture="environment" onChange={e => setPhotos(old => [...old, ...Array.from(e.target.files || [])])} /><input id="followup-files" className="hidden" type="file" accept="image/*" multiple onChange={e => setPhotos(old => [...old, ...Array.from(e.target.files || [])])} /></div>{photos.length > 0 && <div className="mt-2 flex items-center gap-2 text-[11px] text-[#6B7280]">{photos.length} foto dipilih<button type="button" onClick={()=>setPhotos([])} className="font-semibold text-[#5B2C91]">Hapus semua</button></div>}</div></section><section><div className="mb-3 flex items-center justify-between"><h3 className="text-[12.5px] font-semibold text-[#111827]">Hasil lead {Math.min(activeLeadIndex + 1, selected.length)} dari {selected.length}</h3><div className="flex gap-1"><button type="button" disabled={activeLeadIndex<=0} onClick={()=>setActiveLeadIndex(i=>Math.max(0,i-1))} className="rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-[11px] disabled:opacity-40">Sebelumnya</button><button type="button" disabled={activeLeadIndex>=selected.length-1} onClick={()=>setActiveLeadIndex(i=>Math.min(selected.length-1,i+1))} className="rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-[11px] disabled:opacity-40">Berikutnya</button></div></div>{selected[Math.min(activeLeadIndex, selected.length-1)] && (() => { const row=selected[Math.min(activeLeadIndex, selected.length-1)]; const group=groupCustomerLeads([row.lead])[0]; return <CustomerLeadCard group={group} today={today} renderDetails={lead => <div className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label htmlFor={`result-${lead.leadId}`} className="text-[11.5px] font-medium text-[#374151]">Hasil *<select id={`result-${lead.leadId}`} required className={input} value={row.activityResultId} onChange={e => update(lead.leadId, { activityResultId: e.target.value })}><option value="">Pilih hasil</option>{master?.activityResults.map(a => <option key={a.activityResultId} value={a.activityResultId}>{a.name} ? {a.status}</option>)}</select></label><label className="text-[11.5px] font-medium text-[#374151]">Next Action Date<input type="date" min={today} className={input} value={row.nextActionDate} onChange={e => update(lead.leadId, { nextActionDate: e.target.value })} /></label></div><label className="block text-[11.5px] font-medium text-[#374151]">Catatan lead<textarea rows={2} className={input} value={row.remarks} onChange={e => update(lead.leadId, { remarks: e.target.value })} placeholder="Catatan khusus untuk lead ini" /></label></div>} />; })()}</section></div>}
      </fieldset></div>
      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[#E5E7EB] bg-white px-5 py-3.5 sm:px-6"><button type="button" disabled={step!==1} aria-label="Lihat lead terpilih" onClick={()=>cartRef.current?.scrollIntoView({behavior:'smooth',block:'start'})} className="text-left text-[11.5px] text-[#6B7280] hover:text-[#5B2C91]">{selected.length} lead · {selectedGroups.length} nasabah</button><div className="flex items-center gap-2">{step === 2 && <button type="button" disabled={saving} onClick={() => setStep(1)} className="inline-flex items-center gap-1 rounded-lg border border-[#D1D5DB] px-3 py-2.5 text-[12px] font-semibold text-[#374151]"><ArrowLeft className="h-3.5 w-3.5" />Pilihan</button>}<button type="submit" disabled={saving || initializing || !master || !selected.length || (step === 2 && (gpsBusy || (requiresGps && !location)))} className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#5B2C91] px-4 py-2.5 text-[12px] font-semibold text-white hover:bg-[#4A1E7A] disabled:opacity-50">{saving ? 'Menyimpan…' : step === 1 ? 'Lanjut' : 'Simpan follow-up'}{!saving && <ArrowRight className="h-3.5 w-3.5" />}</button></div></footer>
    </form>
  </div>;
}
