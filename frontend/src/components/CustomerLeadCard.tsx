import React, { useEffect, useRef, useState } from 'react';
import { Circle, ArrowRight, ArrowRightLeft, Check, Crown, Image, MapPin, MessageSquare, Trash2, X } from 'lucide-react';
import { Lead, formatDateID, formatIDR } from '../api';
import { FollowUpProgress } from './FollowUpProgress';

export type CustomerLeadGroup = { customerId: string; clientName: string; referenceNo: string; leads: Lead[] };
export function groupCustomerLeads(leads: Lead[]): CustomerLeadGroup[] {
  const groups = new Map<string, CustomerLeadGroup>();
  leads.forEach(lead => {
    const id = lead.customerId || lead.leadId;
    if (!groups.has(id)) groups.set(id, { customerId: id, clientName: lead.clientName, referenceNo: lead.referenceNo, leads: [] });
    groups.get(id)!.leads.push(lead);
  });
  return [...groups.values()].sort((a, b) => Number(a.leads.every(isDone)) - Number(b.leads.every(isDone)))
    .map(group => ({ ...group, leads: [...group.leads].sort((a, b) => Number(isDone(a)) - Number(isDone(b))) }));
}
const isDone = (lead: Lead) => lead.followedUpOnDate ?? lead.actionedToday;
export const isLeadEligible = (lead: Lead, today: string) => lead.status !== 'Closed' && !lead.isOverdue &&
  (!lead.expiredDate || lead.expiredDate >= today) && (!lead.dueDate || lead.dueDate >= today);

export function CustomerAvatar({ name, src }: { name: string; src?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase() || 'NS';
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E9DFF4] bg-[#F4EFFB] text-xs font-bold text-[#5B2C91]">
    {src && !failed ? <img src={src} alt={name} onError={() => setFailed(true)} className="h-full w-full object-cover" /> : <span aria-label={`Inisial ${name}`}>{initials}</span>}
  </span>;
}

export function CustomerLeadCard({ group, today, date, selectedIds = [], onToggle, onToggleCustomer, onRemove,
  onRemoveCustomer, onFollowCustomer, onOpenLead, onReassign, renderDetails, showProgress = false }: {
  group: CustomerLeadGroup; today: string; date?: string; selectedIds?: string[];
  onToggle?: (lead: Lead) => void; onToggleCustomer?: (leads: Lead[]) => void;
  onRemove?: (id: string) => void; onRemoveCustomer?: () => void;
  onFollowCustomer?: (id: string) => void; onOpenLead?: (id: string) => void;
  onReassign?: (lead: Lead) => void; renderDetails?: (lead: Lead) => React.ReactNode; showProgress?: boolean;
}) {
  const eligible = group.leads.filter(l => isLeadEligible(l, today));
  const selectedCount = eligible.filter(l => selectedIds.includes(l.leadId)).length;
  const checkRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (checkRef.current) checkRef.current.indeterminate = selectedCount > 0 && selectedCount < eligible.length; }, [selectedCount, eligible.length]);
  return <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]" aria-label={`Nasabah ${group.clientName}`}>
    <header className="flex items-center gap-2.5 border-b border-[#F0EBF5] bg-[#FCFAFE] px-3.5 py-3">
      {onToggleCustomer && <input ref={checkRef} type="checkbox" aria-label={`Pilih semua lead ${group.clientName}`} checked={eligible.length > 0 && selectedCount === eligible.length} disabled={!eligible.length} onChange={() => onToggleCustomer(eligible)} className="h-4 w-4 accent-[#5B2C91]" />}
      <CustomerAvatar name={group.clientName} src={group.leads[0]?.customerPhotoUrl} />
      <div className="min-w-0 flex-1"><h3 className="text-[12.5px] font-semibold leading-snug text-[#111827] break-words">{group.clientName}</h3>{group.leads.some(l => l.isPriorityCustomer) && <span className="mt-1 inline-flex items-center gap-1 text-[9.5px] font-semibold text-[#9A6B1E]"><Crown className="h-3 w-3" />Prioritas</span>}<p className="mt-0.5 text-[10.5px] text-[#6B7280]">{group.referenceNo} · {group.leads.length} lead</p></div>
      {showProgress && <span className="rounded-full border border-[#E9DFF4] bg-white px-2 py-0.5 text-[#5B2C91]"><FollowUpProgress done={group.leads.filter(isDone).length} total={group.leads.length} date={date} /></span>}
      {onRemoveCustomer && <button type="button" onClick={onRemoveCustomer} aria-label={`Hapus pilihan ${group.clientName}`} className="rounded-md p-1.5 text-[#9CA3AF] hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>}
    </header>
    <div className="divide-y divide-[#F3F4F6]">{group.leads.map(lead => {
      const done = isDone(lead), eligibleLead = isLeadEligible(lead, today);
      const closed = lead.status === 'Closed';
      const label = lead.isOverdue ? 'Overdue' : lead.status;
      const badge = lead.isClosedBySystem || lead.isOverdue || lead.statusClassCode === 'CLOSED_LOST' ? 'bg-red-50 text-red-700 border-red-100' : closed && lead.statusClassCode === 'CLOSED_WON' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : closed ? 'bg-slate-50 text-slate-600 border-slate-200' : lead.status === 'Pending' ? 'bg-amber-50 text-amber-800 border-amber-100' : 'bg-[#F4EFFB] text-[#5B2C91] border-[#E9DFF4]';
      return <div key={lead.leadId} className={`px-3.5 py-3 ${showProgress && done ? 'bg-[#FAFCFB]' : ''}`}>
        <div className="flex items-start gap-2">
          {onToggle && <input type="checkbox" aria-label={`Pilih ${lead.product} ${group.clientName}`} checked={selectedIds.includes(lead.leadId)} disabled={!eligibleLead} onChange={() => onToggle(lead)} className="mt-1 h-4 w-4 shrink-0 accent-[#5B2C91]" />}
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-1.5"><span className="text-[12px] font-semibold text-[#5B2C91]">{lead.product}</span><span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-semibold ${badge}`}>{label}</span></div>
            <p className="mt-1 text-[10.5px] text-[#6B7280]">{lead.segment} · {lead.channel || 'Non Kebun'}</p>
            {showProgress && lead.lastVisitLocation && <p title={lead.lastVisitLocation} className="mt-1 flex min-w-0 items-center gap-1 text-[10px] text-[#6B7280]"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{lead.lastVisitLocation}</span></p>}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[10.5px]"><span className="text-[#6B7280]">{lead.dueDate ? formatDateID(lead.dueDate) : 'Tanpa tenggat'}</span><strong className="text-[12px] text-[#111827]">{formatIDR(lead.amount)}</strong></div>
            {showProgress && (
              <span className={`mt-1.5 flex items-center gap-1 text-[10px] font-medium ${done ? 'text-emerald-700' : 'text-gray-500'}`}>
                {done ? <Check className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
                {done ? 'Sudah' : 'Belum'} follow-up · {date}
              </span>
            )}
            {showProgress && Boolean(lead.photoCount || lead.commentCount) && <div className="mt-1.5 flex gap-2 text-[10px] text-[#9CA3AF]">{Boolean(lead.photoCount) && <span title="Foto aktivitas" className="inline-flex items-center gap-1"><Image className="h-3 w-3" />{lead.photoCount}</span>}{Boolean(lead.commentCount) && <span title="Komentar" className="inline-flex items-center gap-1"><MessageSquare className="h-3 w-3" />{lead.commentCount}</span>}</div>}
          </div>
          {onRemove && <button type="button" aria-label={`Hapus ${lead.product} ${group.clientName}`} onClick={() => onRemove(lead.leadId)} className="rounded p-1 text-[#9CA3AF] hover:bg-red-50 hover:text-red-600"><X className="h-3.5 w-3.5" /></button>}
        </div>
        {renderDetails && <div className="mt-3 border-t border-dashed border-[#E5E7EB] pt-3">{renderDetails(lead)}</div>}
        {(onOpenLead || onReassign) && <div className="mt-2 flex justify-end gap-3">{onReassign && <button type="button" onClick={() => onReassign(lead)} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#5B2C91]"><ArrowRightLeft className="h-3 w-3" />Pindahkan</button>}{onOpenLead && <button type="button" onClick={() => onOpenLead(lead.leadId)} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#5B2C91]">Detail lead<ArrowRight className="h-3 w-3" /></button>}</div>}
      </div>;
    })}</div>
    {onFollowCustomer && eligible.length > 0 && <footer className="border-t border-[#F0EBF5] px-3.5 py-2.5"><button type="button" onClick={() => onFollowCustomer(group.customerId)} className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] px-3 text-[11.5px] font-semibold text-[#5B2C91] hover:bg-[#F4EFFB]">Follow-up nasabah<ArrowRight className="h-3.5 w-3.5" /></button></footer>}
  </section>;
}
