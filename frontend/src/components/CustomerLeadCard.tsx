import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  Camera,
  Check,
  Crown,
  Image,
  MapPin,
  MessageSquare,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Lead, formatDateID, formatIDR } from '../api';
import { FollowUpProgress } from './FollowUpProgress';

export type CustomerLeadGroup = {
  customerId: string;
  clientName: string;
  referenceNo: string;
  leads: Lead[];
};

const PHOTO_STORAGE_PREFIX = 'mdirect_customer_photo_v1:';
const photoListeners = new Set<() => void>();

function readLocalCustomerPhoto(customerId: string): string | null {
  try {
    return localStorage.getItem(`${PHOTO_STORAGE_PREFIX}${customerId}`);
  } catch {
    return null;
  }
}

function saveLocalCustomerPhoto(customerId: string, dataUrl: string | null) {
  try {
    const key = `${PHOTO_STORAGE_PREFIX}${customerId}`;
    if (dataUrl) localStorage.setItem(key, dataUrl);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage quota errors
  }
  photoListeners.forEach((fn) => fn());
}

function compressPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new window.Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const maxDim = 360;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function groupCustomerLeads(leads: Lead[]): CustomerLeadGroup[] {
  const groups = new Map<string, CustomerLeadGroup>();
  leads.forEach((lead) => {
    const id = lead.customerId || lead.leadId;
    if (!groups.has(id)) {
      groups.set(id, {
        customerId: id,
        clientName: lead.clientName,
        referenceNo: lead.referenceNo,
        leads: [],
      });
    }
    groups.get(id)!.leads.push(lead);
  });
  return [...groups.values()]
    .sort((a, b) => Number(a.leads.every(isDone)) - Number(b.leads.every(isDone)))
    .map((group) => ({
      ...group,
      leads: [...group.leads].sort((a, b) => Number(isDone(a)) - Number(isDone(b))),
    }));
}

const isDone = (lead: Lead) => lead.followedUpOnDate ?? lead.actionedToday;

export const isLeadEligible = (lead: Lead, today: string) =>
  lead.status !== 'Closed' &&
  !lead.isOverdue &&
  (!lead.expiredDate || lead.expiredDate >= today) &&
  (!lead.dueDate || lead.dueDate >= today);

export function CustomerAvatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase() || 'NS';
  const dim = size === 'lg' ? 'h-36 w-36 text-3xl rounded-2xl' : 'h-10 w-10 text-xs rounded-full';
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-[#E9DFF4] bg-[#F4EFFB] font-bold text-[#5B2C91] ${dim}`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-label={`Inisial ${name}`}>{initials}</span>
      )}
    </span>
  );
}

export function CustomerLeadCard({
  group,
  today,
  date,
  selectedIds = [],
  highlightedLeadId,
  readOnly = false,
  onToggle,
  onToggleCustomer,
  onRemove,
  onRemoveCustomer,
  onFollowCustomer,
  onOpenLead,
  onReassign,
  renderDetails,
  showProgress = false,
}: {
  group: CustomerLeadGroup;
  today: string;
  date?: string;
  selectedIds?: string[];
  highlightedLeadId?: string | null;
  readOnly?: boolean;
  onToggle?: (lead: Lead) => void;
  onToggleCustomer?: (leads: Lead[]) => void;
  onRemove?: (id: string) => void;
  onRemoveCustomer?: () => void;
  onFollowCustomer?: (id: string) => void;
  onOpenLead?: (id: string) => void;
  onReassign?: (lead: Lead) => void;
  renderDetails?: (lead: Lead) => React.ReactNode;
  showProgress?: boolean;
}) {
  const eligible = group.leads.filter((l) => isLeadEligible(l, today));
  const selectedCount = eligible.filter((l) => selectedIds.includes(l.leadId)).length;
  const checkRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [localPhoto, setLocalPhoto] = useState<string | null>(() =>
    readLocalCustomerPhoto(group.customerId)
  );

  useEffect(() => {
    setLocalPhoto(readLocalCustomerPhoto(group.customerId));
    const sync = () => setLocalPhoto(readLocalCustomerPhoto(group.customerId));
    photoListeners.add(sync);
    return () => {
      photoListeners.delete(sync);
    };
  }, [group.customerId]);

  useEffect(() => {
    if (checkRef.current) {
      checkRef.current.indeterminate = selectedCount > 0 && selectedCount < eligible.length;
    }
  }, [selectedCount, eligible.length]);

  useEffect(() => {
    if (!photoModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPhotoModalOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoModalOpen]);

  const effectivePhotoUrl = readOnly
    ? group.leads[0]?.customerPhotoUrl || null
    : localPhoto || group.leads[0]?.customerPhotoUrl || null;
  const canOpenPhotoModal = !readOnly || Boolean(effectivePhotoUrl);

  async function handleSelectCustomerPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('File harus berupa gambar (JPG, PNG, atau WebP).');
      return;
    }
    setPhotoError('');
    try {
      const dataUrl = await compressPhotoFile(file);
      saveLocalCustomerPhoto(group.customerId, dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Gagal memuat pratinjau foto.');
    }
  }

  return (
    <>
      <section
        className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.03)]"
        aria-label={`Nasabah ${group.clientName}`}
      >
        <header className="flex items-center gap-2.5 border-b border-[#F0EBF5] bg-[#FCFAFE] px-3.5 py-3">
          {onToggleCustomer && (
            <input
              ref={checkRef}
              type="checkbox"
              aria-label={`Pilih semua lead ${group.clientName}`}
              title={
                !eligible.length
                  ? 'Semua lead nasabah ini sudah Closed atau Overdue sehingga tidak dapat dipilih'
                  : undefined
              }
              checked={eligible.length > 0 && selectedCount === eligible.length}
              disabled={!eligible.length}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleCustomer(eligible)}
              className="h-4 w-4 shrink-0 cursor-pointer accent-[#5B2C91] disabled:cursor-not-allowed disabled:opacity-40"
            />
          )}

          {/* Standalone customer photo control (read-only omits camera/upload) */}
          {canOpenPhotoModal ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPhotoError('');
                setPhotoModalOpen(true);
              }}
              title={
                readOnly
                  ? `Lihat foto nasabah ${group.clientName}`
                  : `Foto nasabah ${group.clientName} (klik untuk pratinjau / unggah)`
              }
              aria-label={`Foto nasabah ${group.clientName}`}
              className="group relative shrink-0 block rounded-full p-0.5 ring-1 ring-transparent hover:ring-[#5B2C91]/40 focus:outline-none focus:ring-2 focus:ring-[#5B2C91] transition-all"
            >
              <CustomerAvatar name={group.clientName} src={effectivePhotoUrl} />
              {!readOnly && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-white bg-[#5B2C91] text-white shadow-sm group-hover:bg-[#4A1E7A]"
                >
                  <Camera className="h-2.5 w-2.5" />
                </span>
              )}
            </button>
          ) : (
            <CustomerAvatar name={group.clientName} src={effectivePhotoUrl} />
          )}

          <div className="min-w-0 flex-1">
            <h3 className="text-[12.5px] font-semibold leading-snug text-[#111827] break-words">
              {group.clientName}
            </h3>
            {group.leads.some((l) => l.isPriorityCustomer) && (
              <span className="mt-0.5 inline-flex items-center gap-1 text-[9.5px] font-semibold text-[#9A6B1E]">
                <Crown className="h-3 w-3 shrink-0" />
                <span>Prioritas</span>
              </span>
            )}
            <p className="mt-0.5 text-[10.5px] text-[#6B7280] truncate">
              {group.referenceNo} · {group.leads.length} lead
            </p>
          </div>

          {showProgress && (
            <span className="shrink-0 rounded-full border border-[#E9DFF4] bg-white px-2 py-0.5 text-[#5B2C91]">
              <FollowUpProgress
                done={group.leads.filter(isDone).length}
                total={group.leads.length}
                date={date}
              />
            </span>
          )}
          {onRemoveCustomer && (
            <button
              type="button"
              onClick={onRemoveCustomer}
              aria-label={`Hapus pilihan ${group.clientName}`}
              className="shrink-0 rounded-md p-1.5 text-[#9CA3AF] hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </header>

        <div className="divide-y divide-[#F3F4F6]">
          {group.leads.map((lead) => {
            const done = isDone(lead);
            const eligibleLead = isLeadEligible(lead, today);
            const closed = lead.status === 'Closed';
            const isSelected = selectedIds.includes(lead.leadId);
            const isHighlighted = highlightedLeadId === lead.leadId;
            const label = lead.isClosedBySystem
              ? 'Closed by System'
              : lead.isOverdue
              ? 'Overdue'
              : closed
              ? lead.outcomeLabel || lead.statusName || 'Closed'
              : lead.status;
            const badge =
              lead.isClosedBySystem || lead.isOverdue || lead.outcomeType === 'lost'
                ? 'bg-red-50 text-red-700 border-red-100'
                : closed && lead.outcomeType === 'won'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                : closed
                ? 'bg-slate-50 text-slate-600 border-slate-200'
                : lead.status === 'Pending'
                ? 'bg-amber-50 text-amber-800 border-amber-100'
                : 'bg-[#F4EFFB] text-[#5B2C91] border-[#E9DFF4]';

            return (
              <div
                key={lead.leadId}
                data-lead-id={lead.leadId}
                className={`px-3.5 py-3 transition-all ${
                  isHighlighted
                    ? 'bg-[#F4EFFB] ring-2 ring-inset ring-[#5B2C91]'
                    : isSelected
                    ? 'bg-[#FAF8FD]'
                    : showProgress && done
                    ? 'bg-[#FAFCFB]'
                    : ''
                }`}
              >
                <div className="flex items-start gap-2">
                  {onToggle && (
                    <input
                      type="checkbox"
                      aria-label={`Pilih ${lead.product} ${group.clientName}`}
                      title={
                        !eligibleLead
                          ? lead.isClosedBySystem
                            ? 'Lead sudah ditutup sistem (Closed by System) dan tidak dapat dipilih'
                            : lead.status === 'Closed'
                            ? 'Lead sudah berstatus Closed dan tidak dapat dipilih'
                            : lead.isOverdue || (lead.dueDate && lead.dueDate < today)
                            ? 'Lead sudah melewati tenggat (Overdue) dan tidak dapat dipilih'
                            : 'Lead sudah melewati tanggal kedaluwarsa dan tidak dapat dipilih'
                          : undefined
                      }
                      checked={isSelected}
                      disabled={!eligibleLead}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggle(lead)}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#5B2C91] disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[12px] font-semibold text-[#5B2C91] break-words">
                        {lead.product}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9.5px] font-semibold shrink-0 ${badge}`}
                      >
                        {label}
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] text-[#6B7280] break-words">
                      {lead.segment} · {lead.channel || 'Non Kebun'}
                    </p>
                    {showProgress && lead.lastVisitLocation && (
                      <p
                        title={lead.lastVisitLocation}
                        className="mt-1 flex min-w-0 items-center gap-1 text-[10px] text-[#6B7280]"
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{lead.lastVisitLocation}</span>
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                      <span className="text-[#6B7280]">
                        {lead.dueDate ? formatDateID(lead.dueDate) : 'Tanpa tenggat'}
                      </span>
                      <strong className="text-[12px] text-[#111827] tabular-nums">
                        {formatIDR(lead.amount)}
                      </strong>
                    </div>
                    {showProgress && done && (
                      <p className="mt-1.5 flex items-center gap-1 text-[10px] font-medium text-[#047857]">
                        <Check className="h-3 w-3 shrink-0" />
                        <span>Sudah follow-up · {date}</span>
                      </p>
                    )}
                    {showProgress && Boolean(lead.photoCount || lead.commentCount) && (
                      <div className="mt-1.5 flex gap-2 text-[10px] text-[#9CA3AF]">
                        {Boolean(lead.photoCount) && (
                          <span title="Foto aktivitas" className="inline-flex items-center gap-1">
                            <Image className="h-3 w-3" />
                            {lead.photoCount}
                          </span>
                        )}
                        {Boolean(lead.commentCount) && (
                          <span title="Komentar" className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3 w-3" />
                            {lead.commentCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {onRemove && (
                    <button
                      type="button"
                      aria-label={`Hapus ${lead.product} ${group.clientName}`}
                      onClick={() => onRemove(lead.leadId)}
                      className="shrink-0 rounded p-1 text-[#9CA3AF] hover:bg-red-50 hover:text-red-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {renderDetails && (
                  <div className="mt-3 border-t border-dashed border-[#E5E7EB] pt-3">
                    {renderDetails(lead)}
                  </div>
                )}

                {(onOpenLead || onReassign) && (
                  <div className="mt-2.5 flex flex-wrap justify-end gap-3">
                    {onReassign && (
                      <button
                        type="button"
                        onClick={() => onReassign(lead)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B2C91] hover:text-[#4A1E7A]"
                      >
                        <ArrowRightLeft className="h-3 w-3 shrink-0" />
                        <span>Pindahkan</span>
                      </button>
                    )}
                    {onOpenLead && (
                      <button
                        type="button"
                        onClick={() => onOpenLead(lead.leadId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B2C91] hover:text-[#4A1E7A]"
                      >
                        <span>Detail lead</span>
                        <ArrowRight className="h-3 w-3 shrink-0" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {onFollowCustomer && eligible.length > 0 && (
          <footer className="border-t border-[#F0EBF5] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => onFollowCustomer(group.customerId)}
              className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#5B2C91] px-3 text-[11.5px] font-semibold text-white hover:bg-[#4A1E7A] transition-colors"
            >
              <span>Follow-up nasabah</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </footer>
        )}
      </section>

      {photoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto nasabah ${group.clientName}`}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-[#111827]/55 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPhotoModalOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#F3F4F6] px-4 py-3">
              <div className="min-w-0">
                <h3 className="text-[13.5px] font-bold text-[#111827] truncate">Foto Nasabah</h3>
                <p className="text-[11px] text-[#6B7280] truncate">
                  {group.clientName} · {group.referenceNo}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                aria-label="Tutup pratinjau foto nasabah"
                className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-4 p-5">
              <CustomerAvatar name={group.clientName} src={effectivePhotoUrl} size="lg" />

              {!readOnly && (
                <>
                  {photoError && (
                    <p
                      role="alert"
                      className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-center text-[11.5px] text-red-700"
                    >
                      {photoError}
                    </p>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleSelectCustomerPhoto}
                  />

                  <div className="flex w-full flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[#5B2C91] px-4 text-[12.5px] font-semibold text-white hover:bg-[#4A1E7A] transition-colors"
                    >
                      <Upload className="h-4 w-4 shrink-0" />
                      <span>{effectivePhotoUrl ? 'Ganti Foto Nasabah' : 'Unggah Foto Nasabah'}</span>
                    </button>

                    {localPhoto && (
                      <button
                        type="button"
                        onClick={() => saveLocalCustomerPhoto(group.customerId, null)}
                        className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3 text-[12px] font-semibold text-[#DC2626] hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Hapus Foto Lokal</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
