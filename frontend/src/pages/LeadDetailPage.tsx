import { AvatarPhoto } from '../components/AvatarPhoto';
import { BatchActivityModal, InitialVisitLocation } from '../components/BatchActivityModal';
import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Lock,
  MapPin,
  Upload,
  CheckCircle2,
  Activity,
  MessageSquare,
  Send,
  Image as ImageIcon,
  RefreshCw,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  api,
  reportApiError,
  AssignableRm,
  Lead,
  LeadActivity,
  LeadComment,
  MasterData,
  PipelineEntry,
  User,
  formatDateID,
  formatDateTimeID,
  formatIDR,
} from '../api';

const RAW_COORD_REGEX = /-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/;

function sanitizeVisitLocation(loc?: string | null): string {
  if (!loc) return 'Lokasi Visit Terverifikasi';
  const trimmed = loc.trim();
  if (!trimmed || RAW_COORD_REGEX.test(trimmed)) return 'Lokasi Visit Terverifikasi';
  return trimmed;
}

function getAgingDays(createdAt?: string | null): number {
  if (!createdAt) return 0;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return 0;
  const now = new Date();
  const diff = Math.floor((now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));
  return diff >= 0 ? diff : 0;
}

interface LeadDetailPageProps {
  leadId: string;
  user?: User;
  onBack: () => void;
  onLeadLoaded?: (lead: Lead) => void;
  onUpdated?: () => void;
}

export function LeadDetailPage({ leadId, user, onBack, onLeadLoaded, onUpdated }: LeadDetailPageProps) {
  const [activityOpen,setActivityOpen]=useState(false);
  const [visitLocation, setVisitLocation] = useState<InitialVisitLocation | null>(null);
  const [lead, setLead] = useState<Lead | null>(null);
  const mediaRefresh = useRef(new Map<string, number>());
  const [canEdit, setCanEdit] = useState(false);
  const [canReassign, setCanReassign] = useState(false);
  const [rmOptions, setRmOptions] = useState<AssignableRm[]>([]);
  const [loadingRms, setLoadingRms] = useState(false);
  const [reassignModalOpen, setReassignModalOpen] = useState(false);
  const [targetRmId, setTargetRmId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [reassigning, setReassigning] = useState(false);
  const [reassignModalError, setReassignModalError] = useState('');
  const [reassignSuccessBanner, setReassignSuccessBanner] = useState('');
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [pipeline, setPipeline] = useState<PipelineEntry[]>([]);
  const [comments, setComments] = useState<LeadComment[]>([]);
  const [master, setMaster] = useState<MasterData>({
    activities: [],
    activityResults: [],
    segments: [],
    products: [],
    settings: {},
  });

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({
    referenceNo: '',
    clientName: '',
    customerCategoryId: '',
    segmentId: '',
    productGroupId: '',
    productId: '',
    channelId: '',
    amount: '',
    currencyCode: 'IDR',
    remarks: '',
  });
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  async function load() {
    const res = await api.leadDetail(leadId);
    setLead(res.lead);
    setCanEdit(res.canEdit);
    setCanReassign(Boolean(res.canReassign));
    setActivities(res.activities);
    setPipeline(res.pipeline || []);
    setComments(res.comments);
    onLeadLoaded?.(res.lead);
  }

  useEffect(() => {
    setReassignModalOpen(false);
    setReassignModalError('');
    setReassignSuccessBanner('');
    setTargetRmId('');
    setReassignReason('');
    mediaRefresh.current.clear();
    load().catch(reportApiError);
    api.master().then(setMaster).catch(reportApiError);
  }, [leadId]);

  useEffect(() => {
    if (!activityOpen || typeof navigator === 'undefined' || !navigator.geolocation) return;
    let active = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!active) return;
        const { latitude, longitude, accuracy } = pos.coords;
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180
        ) {
          return;
        }
        const safeAccuracy =
          typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0
            ? accuracy
            : null;
        setVisitLocation({
          latitude,
          longitude,
          accuracy: safeAccuracy,
          locationName: 'Lokasi Visit Terverifikasi',
        });
        api
          .reverseGeocode(latitude, longitude)
          .then((res) => {
            if (!active) return;
            setVisitLocation((prev) =>
              prev && prev.latitude === latitude && prev.longitude === longitude
                ? {
                    latitude,
                    longitude,
                    accuracy: prev.accuracy,
                    locationName: sanitizeVisitLocation(res.displayName),
                  }
                : prev
            );
          })
          .catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
    return () => {
      active = false;
    };
  }, [activityOpen]);

  useEffect(() => {
    if (!reassignModalOpen) return;
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape' && !reassigning) {
        setReassignModalOpen(false);
      }
    }
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [reassignModalOpen, reassigning]);

  const showReassignFeature = canReassign;

  useEffect(() => {
    if (!showReassignFeature) {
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
        if (active) { setRmOptions([]); reportApiError(error); }
      })
      .finally(() => {
        if (active) setLoadingRms(false);
      });
    return () => {
      active = false;
    };
  }, [showReassignFeature]);

  const isClosed = Boolean(lead && (lead.status || '').trim().toLowerCase() === 'closed');
  const isSystemClosed = Boolean(lead?.isClosedBySystem);
  const isOverdue = Boolean(lead?.isOverdue);
  const isOverdueOrSystemClosed = isOverdue || isSystemClosed;
  const isLockedFollowUp = isClosed || isOverdueOrSystemClosed;
  const effectiveCanEdit = canEdit && !isLockedFollowUp;

  function openEdit() {
    if (!lead) return;
    const matchedProduct =
      master.productItems?.find((x) => x.id === lead.productId) ||
      master.productItems?.find((x) => x.name === lead.product);
    const matchedChannel =
      master.leadChannels?.find((x) => x.id === lead.channelId) ||
      master.leadChannels?.find(
        (x) =>
          (lead.channelCode && x.code === lead.channelCode) ||
          (lead.channel && x.name === lead.channel)
      ) ||
      master.leadChannels?.[0];
    setEditForm({
      referenceNo: lead.referenceNo,
      clientName: lead.clientName,
      customerCategoryId:
        lead.customerCategoryId ||
        master.customerCategories?.find((x) => x.name === lead.customerCategory)?.id ||
        '',
      segmentId:
        lead.segmentId || master.segmentItems?.find((x) => x.name === lead.segment)?.id || '',
      productGroupId: lead.productGroupId || matchedProduct?.productGroupId || '',
      productId: matchedProduct?.id || '',
      channelId: matchedChannel?.id || lead.channelId || '',
      amount: String(lead.amount ?? 0),
      currencyCode: lead.currencyCode || 'IDR',
      remarks: lead.remarks || '',
    });
    setEditError('');
    setFeedback(null);
    setEditOpen(true);
  }
  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!lead || editBusy) return;
    if (!editForm.channelId) {
      setEditError('Silakan pilih Channel terlebih dahulu.');
      return;
    }
    if (!editForm.productId) {
      setEditError('Silakan pilih Produk Detail terlebih dahulu.');
      return;
    }
    setEditBusy(true);
    setEditError('');
    setFeedback(null);
    try {
      await api.updateLead(leadId, {
        referenceNo: editForm.referenceNo,
        clientName: editForm.clientName,
        customerCategoryId: editForm.customerCategoryId,
        segmentId: editForm.segmentId,
        productId: editForm.productId,
        channelId: editForm.channelId,
        amount: Number(editForm.amount),
        currencyCode: editForm.currencyCode,
        remarks: editForm.remarks,
        leadTypeId: lead.leadTypeCode || 'OWN_LEAD',
      });
      setEditOpen(false);
      await load();
      onUpdated?.();
      setFeedback({ type: 'success', text: 'Detail lead berhasil diperbarui.' });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
    } finally {
      setEditBusy(false);
    }
  }

  function refreshExpiredPhoto(url: string) {
    const key = new URL(url, window.location.href).pathname;
    const previous = mediaRefresh.current.get(key);
    if (previous !== undefined && Date.now() - previous < 60_000) return;
    mediaRefresh.current.set(key, Date.now());
    load().catch(reportApiError);
  }

  async function handleComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      await api.addComment(leadId, commentText.trim());
      setCommentText('');
      await load().catch(reportApiError);
    } catch (error) {
      setFeedback({ type: 'error', text: error instanceof Error ? error.message : 'Gagal menyimpan komentar.' });
    } finally {
      setSendingComment(false);
    }
  }

  function openReassignModal() {
    setReassignModalError('');
    setTargetRmId('');
    setReassignReason('');
    setReassignModalOpen(true);
  }

  function closeReassignModal() {
    if (reassigning) return;
    setReassignModalOpen(false);
    setReassignModalError('');
  }

  async function handleReassign(e: React.FormEvent) {
    e.preventDefault();
    setReassignModalError('');
    if (!targetRmId) {
      setReassignModalError('Silakan pilih akun RM tujuan terlebih dahulu.');
      return;
    }
    setReassigning(true);
    try {
      const res = await api.reassignLead(leadId, {
        targetUserId: targetRmId,
        reason: reassignReason.trim() || undefined,
      });
      setTargetRmId('');
      setReassignReason('');
      setReassignModalOpen(false);
      await load().catch(reportApiError);
      onUpdated?.();
      setReassignSuccessBanner(
        `${res.message} Riwayat pemindahan otomatis tercatat pada Pipeline History.`
      );
    } catch (err: any) {
      setReassignModalError(err.message || 'Gagal memindahkan lead ke RM tujuan.');
    } finally {
      setReassigning(false);
    }
  }

  if (!lead) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-8 text-center text-[13px] text-[#6B7280]">
        Memuat detail nasabah...
      </div>
    );
  }

  const agingDays = getAgingDays(lead.createdAt);
  const selectableRms = rmOptions.filter((rm) => rm.userId !== lead.ownerUserId);
  const displayChannel = lead.channel?.trim() || '-';
  const displayProductGroup = lead.productGroup?.trim() || lead.product?.trim() || '-';
  const displayProductDetail = lead.productGroup?.trim() ? (lead.product?.trim() || '-') : '-';
  const productGroups = master.productGroups || [];
  const allProductItems = master.productItems || [];
  const filteredProductDetails = editForm.productGroupId
    ? allProductItems.filter((item) => item.productGroupId === editForm.productGroupId)
    : [];
  const legacyCurrentProduct =
    !editForm.productGroupId && editForm.productId
      ? allProductItems.find((item) => item.id === editForm.productId && !item.productGroupId)
      : undefined;

  return (
    <div className="space-y-4">
      {activityOpen && (
        <BatchActivityModal
          initialIds={[leadId]}
          rmName={user?.name || lead.ownerName || user?.salesAccount || lead.ownerNik}
          customerLabel={lead.clientName}
          workSchedule={user?.workSchedule}
          initialLocation={visitLocation}
          onClose={() => setActivityOpen(false)}
          onSaved={() => {
            setActivityOpen(false);
            load().catch(reportApiError);
            onUpdated?.();
          }}
        />
      )}
      {effectiveCanEdit && editOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#111827]/45 p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-lead-title"
          onClick={() => {
            if (!editBusy) setEditOpen(false);
          }}
        >
          <form
            onSubmit={saveEdit}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-xl"
          >
            <header className="sticky top-0 flex items-center justify-between border-b border-[#E5E7EB] bg-white px-5 py-4">
              <div className="min-w-0 pr-2">
                <h2 id="edit-lead-title" className="text-[15px] font-semibold text-[#111827]">
                  Edit detail lead
                </h2>
                <p className="mt-1 text-[11px] text-[#6B7280]">
                  Data nasabah yang diubah berlaku untuk semua lead nasabah ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                disabled={editBusy}
                className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-50 shrink-0"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </header>
            <div className="p-5 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg border bg-red-50 border-red-200 text-red-700 text-[12px] font-medium"
                >
                  {editError}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                {(
                  [
                    ['Nomor referensi', 'referenceNo'],
                    ['Nama nasabah', 'clientName'],
                  ] as const
                ).map(([label, key]) => (
                  <label key={key} className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                    {label}
                    <input
                      required
                      value={editForm[key]}
                      onChange={(e) => setEditForm((s) => ({ ...s, [key]: e.target.value }))}
                      className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                    />
                  </label>
                ))}
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                  Kategori nasabah
                  <select
                    required
                    value={editForm.customerCategoryId}
                    onChange={(e) =>
                      setEditForm((s) => ({ ...s, customerCategoryId: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="">-- Pilih Kategori Nasabah --</option>
                    {master.customerCategories?.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                  Channel
                  <select
                    required
                    value={editForm.channelId}
                    onChange={(e) => setEditForm((s) => ({ ...s, channelId: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="">-- Pilih Channel --</option>
                    {master.leadChannels?.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0 sm:col-span-2">
                  Segmen
                  <select
                    required
                    value={editForm.segmentId}
                    onChange={(e) => setEditForm((s) => ({ ...s, segmentId: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="">-- Pilih Segmen --</option>
                    {master.segmentItems?.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                  Product
                  <select
                    value={editForm.productGroupId}
                    onChange={(e) => {
                      const nextGroupId = e.target.value;
                      setEditForm((s) => {
                        const stillValid = allProductItems.some(
                          (item) => item.id === s.productId && item.productGroupId === nextGroupId
                        );
                        return {
                          ...s,
                          productGroupId: nextGroupId,
                          productId: stillValid ? s.productId : '',
                        };
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="">-- Pilih Product --</option>
                    {productGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                  Produk Detail
                  <select
                    required
                    value={editForm.productId}
                    onChange={(e) => {
                      const nextProductId = e.target.value;
                      const picked = allProductItems.find((item) => item.id === nextProductId);
                      setEditForm((s) => ({
                        ...s,
                        productId: nextProductId,
                        productGroupId: picked?.productGroupId || s.productGroupId,
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  >
                    <option value="">-- Pilih Produk Detail --</option>
                    {editForm.productGroupId ? (
                      filteredProductDetails.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))
                    ) : (
                      <>
                        {legacyCurrentProduct && (
                          <option value={legacyCurrentProduct.id}>
                            {legacyCurrentProduct.name}
                          </option>
                        )}
                        {productGroups.map((g) => {
                          const groupProducts = allProductItems.filter(
                            (item) => item.productGroupId === g.id
                          );
                          if (groupProducts.length === 0) return null;
                          return (
                            <optgroup key={g.id} label={g.name}>
                              {groupProducts.map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </>
                    )}
                  </select>
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                  Estimasi nominal
                  <input
                    type="number"
                    min="0"
                    required
                    value={editForm.amount}
                    onChange={(e) => setEditForm((s) => ({ ...s, amount: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  />
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] min-w-0">
                  Mata uang
                  <input
                    maxLength={3}
                    required
                    value={editForm.currencyCode}
                    onChange={(e) =>
                      setEditForm((s) => ({ ...s, currencyCode: e.target.value.toUpperCase() }))
                    }
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  />
                </label>
                <label className="text-[11.5px] font-semibold text-[#374151] sm:col-span-2">
                  Catatan
                  <textarea
                    rows={3}
                    value={editForm.remarks}
                    onChange={(e) => setEditForm((s) => ({ ...s, remarks: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#D1D5DB] px-3 py-2.5 text-[12px] font-normal focus:border-[#5B2C91] focus:outline-none"
                  />
                </label>
              </div>
            </div>
            <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-[#E5E7EB] bg-white px-5 py-3">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                disabled={editBusy}
                className="rounded-lg border border-[#D1D5DB] px-4 py-2 text-[12px] font-semibold text-[#374151] hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-4 py-2 text-[12px] font-semibold text-white disabled:opacity-50"
              >
                {editBusy ? 'Menyimpan...' : 'Simpan perubahan'}
              </button>
            </footer>
          </form>
        </div>
      )}
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="h-[36px] sm:h-[34px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-[12px] font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali
          </button>

          {showReassignFeature && (
            <button
              type="button"
              onClick={openReassignModal}
              className="h-[36px] sm:h-[34px] px-3.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-[12px] font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Pindahkan Lead</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2.5 py-1 rounded-full bg-[#FAF8FD] border border-[#DDD6FE] font-semibold text-[#5B2C91]">
            Status: {lead.status}
          </span>
          {isOverdueOrSystemClosed && (
            <span className="px-2.5 py-1 rounded-full bg-[#FEF2F2] border border-[#FECACA] font-semibold text-[#B91C1C]">
              {isSystemClosed ? 'Overdue · Closed By System' : 'Overdue (Lewat Tenggat)'}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-white border border-[#E5E7EB] font-medium text-[#374151]">
            Source: {lead.source}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-white border border-[#E5E7EB] font-medium text-[#374151]">
            Aging: {agingDays} hari
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[10px] border px-4 py-3 flex items-start justify-between gap-3 text-[12px] font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup notifikasi"
            className="shrink-0 opacity-75 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {reassignSuccessBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-[10px] px-4 py-3 flex items-start justify-between gap-3 text-[12px] text-emerald-800 font-medium">
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="break-words">{reassignSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setReassignSuccessBanner('')}
            aria-label="Tutup notifikasi pemindahan lead"
            className="text-emerald-700 hover:text-emerald-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isOverdueOrSystemClosed ? (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-[10px] px-4 py-3 flex items-start sm:items-center gap-2.5 text-[12px] text-[#B91C1C] font-medium">
          <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Lead ini sudah melewati tenggat (Overdue / Closed By System) sehingga tidak dapat ditindaklanjuti (Follow Up) lagi. Anda tetap dapat melihat riwayat aktivitas dan komentar.
          </span>
        </div>
      ) : isClosed ? (
        <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-[10px] px-4 py-3 flex items-start sm:items-center gap-2.5 text-[12px] text-[#374151] font-medium">
          <Lock className="w-4 h-4 text-[#6B7280] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Lead ini sudah berstatus Closed sehingga form Follow Up dikunci. Anda tetap dapat melihat riwayat aktivitas dan komentar.
          </span>
        </div>
      ) : !effectiveCanEdit ? (
        <div className="bg-white border border-[#E5E7EB] rounded-[10px] px-4 py-3 flex items-start sm:items-center gap-2.5 text-[12px] text-[#374151] font-medium">
          <Lock className="w-4 h-4 text-[#5B2C91] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            {showReassignFeature
              ? 'Mode Supervisor: Data follow-up bersifat read-only. Gunakan tombol Pindahkan Lead untuk mengalihkan kepemilikan lead atau Leads Comment untuk arahan coaching.'
              : 'Mode Supervisor (Read-Only): Data leads & follow-up bersifat read-only. Gunakan Leads Comment untuk arahan coaching.'}
          </span>
        </div>
      ) : null}

      {/* 2-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_374px] gap-5 items-start">
        {/* Left Column */}
        <div className="space-y-5 min-w-0">
          {/* Customer and lead product cards */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
            <div className="h-[48px] px-4 lg:px-5 border-b border-[#F3F4F6] flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-[#111827]">1. DATA NASABAH</span>
              {effectiveCanEdit && <button type="button" onClick={openEdit} className="rounded-lg border border-[#DDD6FE] px-3 py-1.5 text-[11px] font-semibold text-[#5B2C91] hover:bg-[#FAF8FD]">Edit detail</button>}
            </div>
            <div className="p-4 lg:p-5 space-y-3.5 text-[13px]">
              <AvatarPhoto key={leadId} name={lead.clientName} src={lead.customerPhotoUrl} leadId={leadId}
                onChange={effectiveCanEdit ? url => {
                  setLead(current => current?.leadId === leadId ? { ...current, customerPhotoUrl: url } : current);
                  onUpdated?.();
                } : undefined} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Reference No</div>
                  <div
                    title={lead.referenceNo}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate"
                  >
                    {lead.referenceNo}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Client Name</div>
                  <div
                    title={lead.clientName}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center font-semibold text-[#111827] truncate"
                  >
                    {lead.clientName}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Kategori Nasabah</div>
                  <div
                    title={lead.customerCategory}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate"
                  >
                    {lead.customerCategory}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Channel</div>
                  <div
                    title={displayChannel}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate"
                  >
                    {displayChannel}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
            <div className="h-[48px] px-4 lg:px-5 border-b border-[#F3F4F6] flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-[#111827]">2. PRODUK LEAD</span>
              <span className="text-[11px] text-[#6B7280] truncate">{lead.leadsType}</span>
            </div>
            <div className="p-4 lg:p-5 space-y-3.5 text-[13px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Tenggat</div>
                  <div className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate">
                    {formatDateID(lead.dueDate)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Segment</div>
                  <div
                    title={lead.segment}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate"
                  >
                    {lead.segment}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Product</div>
                  <div
                    title={displayProductGroup}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate"
                  >
                    {displayProductGroup}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Produk Detail</div>
                  <div
                    title={displayProductDetail}
                    className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center text-[#374151] truncate"
                  >
                    {displayProductDetail}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Amount ({lead.currencyCode || 'IDR'})</div>
                  <div className="h-[38px] px-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] flex items-center font-semibold text-[#111827] truncate">
                    {formatIDR(lead.amount, lead.currencyCode)}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#6B7280] mb-1">Pemilik Lead (RM)</div>
                  <div
                    title={lead.ownerName ? `${lead.ownerName} (${lead.ownerNik})` : lead.ownerNik}
                    className="h-[38px] px-3 rounded-lg bg-[#FAF8FD] border border-[#DDD6FE] flex items-center font-semibold text-[#5B2C91] truncate"
                  >
                    {lead.ownerName ? `${lead.ownerName} (${lead.ownerNik})` : lead.ownerNik}
                  </div>
                </div>
              </div>

              {lead.remarks && (
                <div className="p-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[12px] text-[#4B5563]">
                  <div className="text-[11px] font-semibold text-[#374151] mb-0.5">Metadata / Initial Remarks</div>
                  {lead.remarks}
                </div>
              )}
            </div>
          </div>

          {/* 2. Latest Follow Up Data */}
          {isLockedFollowUp ? (
            <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
              <div className="px-4 lg:px-5 py-3 border-b border-[#F3F4F6] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <span className="text-[11px] font-bold tracking-wide text-[#111827]">2. LATEST FOLLOW UP DATA</span>
                <span className="text-[11px] font-semibold text-[#B91C1C] flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Follow Up Dikunci
                </span>
              </div>
              <div className="p-4 lg:p-5">
                <div
                  className={`p-3.5 rounded-lg border flex items-start gap-2.5 text-[12.5px] leading-relaxed ${
                    isOverdueOrSystemClosed
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                      : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#374151]'
                  }`}
                >
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isOverdueOrSystemClosed ? 'text-[#DC2626]' : 'text-[#6B7280]'
                    }`}
                  />
                  <div>
                    <div className="font-bold">
                      {isOverdueOrSystemClosed
                        ? 'Lead Sudah Lewat Tenggat (Overdue / Closed By System)'
                        : 'Lead Sudah Berstatus Closed'}
                    </div>
                    <p className="mt-1">
                      {isOverdueOrSystemClosed
                        ? 'Lead yang sudah melewati due date (Overdue) atau Closed By System tidak dapat ditindaklanjuti (Follow Up) lagi. Silakan gunakan Pipeline History dan Leads Comment untuk melihat riwayat.'
                        : 'Lead ini sudah selesai ditutup sehingga tidak dapat ditambahkan aktivitas Follow Up baru. Silakan tinjau Pipeline History dan Leads Comment untuk melihat riwayat.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
          <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
            <header className="border-b border-[#F3F4F6] px-4 py-3 text-[11px] font-bold text-[#111827]">2. FOLLOW-UP</header>
            <div className="p-4"><p className="text-[12px] leading-relaxed text-[#6B7280]">Catat aktivitas untuk lead ini. Tambahkan lead lain bila telepon atau kunjungan mencakup beberapa kebutuhan nasabah.</p>
            {effectiveCanEdit && <button type="button" onClick={()=>setActivityOpen(true)} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#5B2C91] px-4 py-2.5 text-[12px] font-semibold text-white hover:bg-[#4A1E7A]"><CheckCircle2 className="h-4 w-4" />Catat follow-up</button>}</div>
          </section>
          )}
        </div>

        {/* Right Column: 3. Pipeline History (aligned with 1. Leads Data) + 4. Leads Comment */}
        <div className="space-y-5 min-w-0">
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col">
            <div className="h-[48px] px-4 lg:px-5 border-b border-[#F3F4F6] flex items-center justify-between gap-2 shrink-0 bg-white">
              <span className="flex items-center gap-2 min-w-0">
                <Activity className="w-4 h-4 text-[#5B2C91] shrink-0" />
                <span className="text-[11px] font-bold tracking-wide text-[#111827] truncate">
                  3. PIPELINE HISTORY
                </span>
              </span>
              {(pipeline.length > 0 || activities.length > 0) && (
                <span className="text-[11px] font-medium text-[#6B7280] tabular-nums shrink-0">
                  {pipeline.length > 0 ? pipeline.length : activities.length} entri
                </span>
              )}
            </div>
            <div className="max-h-[520px] lg:max-h-[580px] overflow-y-auto p-4 lg:p-5 pr-3 lg:pr-4 divide-y divide-[#F3F4F6]">
              {pipeline.length === 0 && activities.length === 0 ? (
                <div className="text-[12px] text-[#6B7280] text-center py-3">Belum ada riwayat pipeline.</div>
              ) : (
                (pipeline.length > 0
                  ? pipeline
                  : activities.map((a): PipelineEntry => ({
                      id: a.leadActivityId,
                      source: 'ACTIVITY',
                      title: a.activityType,
                      detail: a.activityResult,
                      statusAfter: a.statusAfter,
                      actorName: a.actorName || a.actorNik,
                      remarks: a.remarks,
                      nextActionDate: a.nextActionDate,
                      photoUrls: a.photoUrls || (a.visitPhotoPath ? [a.visitPhotoPath] : []),
                      visitPhotoPath: a.visitPhotoPath,
                      visitPhotoName: a.visitPhotoName,
                      visitLocation: a.visitLocation,
                      visitLat: a.visitLat,
                      visitLng: a.visitLng,
                      occurredAt: a.occurredAt || a.createdAt,
                      createdAt: a.createdAt,
                    }))
                ).map((a, idx, arr) => {
                  const isLatest = idx === arr.length - 1;
                  const photoUrls = a.photoUrls && a.photoUrls.length > 0 ? a.photoUrls : a.visitPhotoPath ? [a.visitPhotoPath] : [];
                  return (
                    <div key={`${a.source}-${a.id}`} className={idx === 0 ? 'pb-3.5' : 'py-3.5'}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="flex items-center gap-2 text-[11px] min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${isLatest ? 'bg-[#5B2C91]' : 'bg-[#D1D5DB]'}`}
                          />
                          <span className={`truncate ${isLatest ? 'font-semibold text-[#5B2C91]' : 'text-[#6B7280]'}`}>
                            {formatDateTimeID(a.occurredAt || a.createdAt)}
                          </span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                            isLatest
                              ? 'bg-[#FAF8FD] border border-[#DDD6FE] text-[#5B2C91]'
                              : 'bg-[#F3F4F6] text-[#374151]'
                          }`}
                        >
                          {a.statusAfter}
                        </span>
                      </div>
                      <div className="text-[13px] font-semibold text-[#111827]">
                        {a.title}
                        {a.detail ? ` — ${a.detail}` : ''}
                      </div>
                      {a.actorName && (
                        <div className="text-[11px] text-[#6B7280] mt-0.5">Oleh: {a.actorName}</div>
                      )}
                      {a.remarks && <p className="text-[12px] text-[#4B5563] mt-1">{a.remarks}</p>}
                      {a.nextActionDate && (
                        <div className="text-[11px] text-[#6B7280] mt-1">
                          Next action: {formatDateID(a.nextActionDate)}
                        </div>
                      )}
                      {photoUrls.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {photoUrls.map((url, pIdx) => (
                            <div
                              key={url}
                              className="p-2.5 rounded-lg bg-[#FAFAFC] border border-[#E5E7EB] flex items-center justify-between gap-2.5"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={url}
                                  onError={() => refreshExpiredPhoto(url)}
                                  alt={a.visitPhotoName || `Foto Bukti Visit ${pIdx + 1}`}
                                  className="w-10 h-10 rounded-lg object-cover border border-[#E5E7EB] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-[12px] font-semibold text-[#111827] truncate">
                                    {photoUrls.length === 1
                                      ? a.visitPhotoName || 'Foto Bukti Visit'
                                      : `Foto Bukti Visit #${pIdx + 1}`}
                                  </div>
                                  <a
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[11px] font-medium text-[#5B2C91] hover:underline inline-flex items-center gap-1"
                                  >
                                    <span>Lihat foto penuh</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {(() => {
                        const hasCoords =
                          a.visitLat !== null &&
                          a.visitLat !== undefined &&
                          a.visitLng !== null &&
                          a.visitLng !== undefined;
                        const hasAddress = Boolean(a.visitLocation && a.visitLocation.trim());
                        if (!hasCoords && !hasAddress) return null;
                        const cleanLabel = sanitizeVisitLocation(a.visitLocation);
                        const mapsUrl = hasCoords
                          ? `https://www.google.com/maps?q=${a.visitLat},${a.visitLng}`
                          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              a.visitLocation!.trim()
                            )}`;
                        return (
                          <div className="mt-2 p-2 rounded-lg bg-[#FAF8FD] border border-[#EDE9FE] flex items-start justify-between gap-2 text-[11px]">
                            <div className="flex items-start gap-1.5 text-[#374151] min-w-0">
                              <MapPin className="w-3.5 h-3.5 text-[#5B2C91] shrink-0 mt-0.5" />
                              <span className="break-words font-medium leading-snug">{cleanLabel}</span>
                            </div>
                            <a
                              href={mapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[11px] font-semibold text-[#5B2C91] hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                            >
                              <span>Google Maps</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 4. Leads Comment */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
            <div className="h-[48px] px-4 lg:px-5 border-b border-[#F3F4F6] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#5B2C91]" />
              <span className="text-[11px] font-bold tracking-wide text-[#111827]">4. LEADS COMMENT</span>
            </div>
            <div className="p-4 lg:p-5 space-y-3">
              <form onSubmit={handleComment} className="space-y-2.5">
                <textarea
                  rows={2}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Tulis catatan atau arahan coaching..."
                  className="w-full p-2.5 rounded-lg border border-[#D1D5DB] text-[12px] focus:border-[#5B2C91] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingComment || !commentText.trim()}
                  className="w-full h-[38px] rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" /> {sendingComment ? 'Mengirim...' : 'Kirim Komentar'}
                </button>
              </form>

              <div className="space-y-2">
                {comments.length === 0 ? (
                  <div className="text-[12px] text-[#9CA3AF] text-center py-2">Belum ada komentar coaching.</div>
                ) : (
                  comments.map((c) => (
                    <div key={c.leadCommentId} className="p-3 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#111827] truncate">
                          {c.authorName} · {c.authorRole}
                        </span>
                        <span className="text-[#9CA3AF] shrink-0">{formatDateTimeID(c.createdAt)}</span>
                      </div>
                      <p className="text-[12px] text-[#4B5563]">{c.commentText}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* Modal Pindahkan Lead ke RM Lain (Supervisor/BM only) */}
      {showReassignFeature && reassignModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reassign-lead-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeReassignModal}
        >
          <form
            onSubmit={handleReassign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] max-h-[90dvh] overflow-y-auto bg-white border border-[#E5E7EB] rounded-xl shadow-xl"
          >
            <div className="h-[52px] px-5 border-b border-[#F3F4F6] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ArrowRightLeft className="w-4 h-4 text-[#5B2C91] shrink-0" />
                <span
                  id="reassign-lead-modal-title"
                  className="text-[13px] font-bold text-[#111827] truncate"
                >
                  Pindahkan Lead ke RM Lain
                </span>
              </div>
              <button
                type="button"
                onClick={closeReassignModal}
                disabled={reassigning}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-[12px] space-y-1">
                <div className="text-[11px] text-[#6B7280]">RM Pemilik Saat Ini</div>
                <div className="font-semibold text-[#111827] text-[13px] break-words">
                  {lead.ownerName ? `${lead.ownerName} (${lead.ownerNik})` : lead.ownerNik}
                  {lead.unitName ? ` · ${lead.unitName}` : ''}
                </div>
                <div className="text-[11.5px] text-[#6B7280] pt-0.5 truncate">
                  {lead.clientName} · {lead.product} · {formatIDR(lead.amount, lead.currencyCode)}
                </div>
              </div>

              {reassignModalError && (
                <div className="p-3 rounded-lg border bg-red-50 border-red-200 text-red-700 text-[12px] font-medium">
                  {reassignModalError}
                </div>
              )}

              <div>
                <label htmlFor="lead-detail-target-rm" className="block text-[12px] font-medium text-[#374151] mb-1">
                  RM Tujuan *
                </label>
                <select
                  id="lead-detail-target-rm"
                  value={targetRmId}
                  onChange={(e) => setTargetRmId(e.target.value)}
                  disabled={loadingRms || reassigning || selectableRms.length === 0}
                  required
                  className="w-full min-h-[42px] sm:min-h-0 sm:h-[40px] px-3 rounded-lg border border-[#D1D5DB] bg-white disabled:bg-[#F9FAFB] disabled:text-[#6B7280] text-[13px] text-[#111827] focus:border-[#5B2C91] focus:outline-none"
                >
                  <option value="">
                    {loadingRms
                      ? 'Memuat daftar RM...'
                      : selectableRms.length === 0
                      ? 'Tidak ada akun RM tujuan lainnya'
                      : '-- Pilih akun RM tujuan --'}
                  </option>
                  {selectableRms.map((rm) => (
                    <option key={rm.userId} value={rm.userId}>
                      {rm.name} ({rm.salesAccount}){rm.unitName ? ` — ${rm.unitName}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="lead-detail-reassign-reason" className="block text-[12px] font-medium text-[#374151] mb-1">
                  Alasan Pemindahan (Opsional)
                </label>
                <textarea
                  id="lead-detail-reassign-reason"
                  rows={3}
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  disabled={reassigning}
                  maxLength={500}
                  placeholder="Contoh: Penyesuaian beban kerja atau mutasi portofolio RM..."
                  className="w-full p-2.5 rounded-lg border border-[#D1D5DB] disabled:bg-[#F9FAFB] text-[12.5px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#5B2C91] focus:outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAFAFC] border-t border-[#F3F4F6] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={closeReassignModal}
                disabled={reassigning}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-[38px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-[13px] font-semibold text-white disabled:opacity-60 transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={reassigning || !targetRmId || selectableRms.length === 0}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 sm:h-[38px] px-4 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
              >
                <ArrowRightLeft className="w-4 h-4 shrink-0" />
                <span>{reassigning ? 'Memindahkan Lead...' : 'Pindahkan Lead'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

