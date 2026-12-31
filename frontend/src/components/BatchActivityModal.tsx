import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, Lead, LeadSelectionResponse, MasterData, WorkSchedule, isAbortError } from '../api';
import {
  getDateKeyInTimeZone,
  resolveWorkSchedule,
  sanitizeLocationDisplay,
} from '../utils/displayFormat';
import {
  formatPhotoKB,
  ProcessedPhotoResult,
  processVisitPhoto,
} from '../utils/photoProcessor';
import { CameraCaptureModal } from './CameraCaptureModal';
import { CustomerLeadCard, groupCustomerLeads } from './CustomerLeadCard';

type Selected = {
  lead: Lead;
  activityResultId: string;
  nextActionDate: string;
  remarks: string;
};

type ProcessedPhotoEntry = {
  file: File;
  originalSize: number;
  compressedSize: number;
  url: string;
};

export interface InitialVisitLocation {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  locationName?: string;
}

export function BatchActivityModal({
  initialIds = [],
  initialCustomerId,
  rmName,
  customerLabel,
  workSchedule,
  initialLocation,
  onClose,
  onSaved,
}: {
  initialIds?: string[];
  initialCustomerId?: string;
  rmName?: string;
  customerLabel?: string;
  workSchedule?: WorkSchedule | null;
  initialLocation?: InitialVisitLocation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const hasPreselection = initialIds.length > 0 || Boolean(initialCustomerId);
  const [master, setMaster] = useState<MasterData>();
  const [selected, setSelected] = useState<Selected[]>([]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [directResultMode, setDirectResultMode] = useState<boolean>(hasPreselection);
  const [step, setStep] = useState<1 | 2>(hasPreselection ? 2 : 1);
  const [activeLeadIndex, setActiveLeadIndex] = useState(0);
  const [results, setResults] = useState<LeadSelectionResponse>({
    customers: [],
    hasMore: false,
    page: 0,
  });
  const [loading, setLoading] = useState(true);
  const [initializing, setInitializing] = useState(true);
  const [type, setType] = useState('');
  const [description, setDescription] = useState('');
  const [sharedActivityOpen, setSharedActivityOpen] = useState(true);
  const [photos, setPhotos] = useState<ProcessedPhotoEntry[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [location, setLocation] = useState<
    | {
        latitude: number;
        longitude: number;
        accuracy?: number | null;
        locationName: string;
      }
    | undefined
  >(() =>
    initialLocation
      ? {
          latitude: initialLocation.latitude,
          longitude: initialLocation.longitude,
          accuracy:
            typeof initialLocation.accuracy === 'number' &&
            Number.isFinite(initialLocation.accuracy) &&
            initialLocation.accuracy > 0
              ? initialLocation.accuracy
              : null,
          locationName: sanitizeLocationDisplay(
            initialLocation.locationName,
            'Lokasi Visit Terverifikasi'
          ),
        }
      : undefined
  );
  const [gpsBusy, setGpsBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [gpsError, setGpsError] = useState('');
  const cartRef = useRef<HTMLElement>(null);
  const modalRef = useRef<HTMLFormElement>(null);
  const savingRef = useRef(false);
  const cameraOpenRef = useRef(false);
  const photosRef = useRef<ProcessedPhotoEntry[]>([]);
  savingRef.current = saving;
  cameraOpenRef.current = cameraOpen;
  photosRef.current = photos;

  const branchSchedule = useMemo(
    () => resolveWorkSchedule(workSchedule ? { workSchedule } : null, master),
    [workSchedule, master]
  );
  const today = getDateKeyInTimeZone(new Date(), branchSchedule.timezone);
  const selectedActivity = master?.activities.find((a) => a.activityId === type);
  const requiresGps = Boolean(selectedActivity?.requiresGeotag);
  const selectedIds = selected.map((s) => s.lead.leadId);
  const selectedGroups = groupCustomerLeads(selected.map((s) => s.lead));

  const cleanLocationName = location?.locationName
    ? sanitizeLocationDisplay(location.locationName, 'Lokasi Visit Terverifikasi')
    : '';

  useEffect(() => {
    if (!initialLocation) return;
    const nextLoc = {
      latitude: initialLocation.latitude,
      longitude: initialLocation.longitude,
      accuracy:
        typeof initialLocation.accuracy === 'number' &&
        Number.isFinite(initialLocation.accuracy) &&
        initialLocation.accuracy > 0
          ? initialLocation.accuracy
          : null,
      locationName: sanitizeLocationDisplay(
        initialLocation.locationName,
        'Lokasi Visit Terverifikasi'
      ),
    };
    setLocation((current) => {
      if (!current) return nextLoc;
      if (
        current.latitude === nextLoc.latitude &&
        current.longitude === nextLoc.longitude &&
        current.locationName === 'Lokasi Visit Terverifikasi' &&
        nextLoc.locationName !== 'Lokasi Visit Terverifikasi'
      ) {
        return {
          ...current,
          accuracy: current.accuracy ?? nextLoc.accuracy,
          locationName: nextLoc.locationName,
        };
      }
      return current;
    });
  }, [initialLocation]);

  const photoMetadata = useMemo(() => {
    const resolvedCustomer =
      selectedGroups.length === 1
        ? selectedGroups[0].clientName
        : selectedGroups.length > 1
        ? `${selectedGroups[0].clientName} (+${selectedGroups.length - 1} nasabah)`
        : customerLabel || '';
    const resolvedRm =
      rmName || selected[0]?.lead.ownerName || selected[0]?.lead.ownerNik || '';
    return {
      locationName: cleanLocationName,
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      accuracy: location?.accuracy ?? null,
      rmName: resolvedRm,
      customerName: resolvedCustomer,
      timeZone: branchSchedule.timezone,
      timeZoneLabel: branchSchedule.timezoneLabel,
    };
  }, [
    selectedGroups,
    customerLabel,
    rmName,
    selected,
    cleanLocationName,
    location?.latitude,
    location?.longitude,
    location?.accuracy,
    branchSchedule.timezone,
    branchSchedule.timezoneLabel,
  ]);

  const totalCompressedBytes = useMemo(
    () => photos.reduce((sum, item) => sum + item.compressedSize, 0),
    [photos]
  );

  // Clear visit photos automatically if user switches to a non-face-to-face activity (e.g. Call)
  useEffect(() => {
    if (!requiresGps) {
      setCameraOpen(false);
      setPhotoError('');
      setPhotos((old) => {
        if (!old.length) return old;
        old.forEach((p) => URL.revokeObjectURL(p.url));
        return [];
      });
    }
  }, [requiresGps]);

  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const m = await api.master();
      const initial: Lead[] = [];
      const batches = initialCustomerId
        ? [undefined]
        : Array.from({ length: Math.ceil(initialIds.length / 100) }, (_, i) =>
            initialIds.slice(i * 100, i * 100 + 100)
          );
      for (const ids of batches) {
        let nextPage = 0;
        let more = true;
        while (more && active) {
          const response = await api.leadSelection({
            customerId: initialCustomerId,
            leadIds: ids,
            page: nextPage++,
          });
          initial.push(...response.customers.flatMap((c) => c.leads));
          more = response.hasMore;
        }
      }
      if (active) {
        setMaster(m);
        setSelected(
          initial.map((lead) => ({
            lead,
            activityResultId: '',
            nextActionDate: '',
            remarks: '',
          }))
        );
        if ((initialIds.length || initialCustomerId) && !initial.length) {
          setDirectResultMode(false);
          setStep(1);
          setError('Lead yang dipilih sudah tidak tersedia untuk follow-up. Pilih lead lain.');
        }
      }
    })()
      .catch((e) => {
        if (active) setError(e.message || 'Gagal memuat pilihan.');
      })
      .finally(() => {
        if (active) setInitializing(false);
      });

    const previousFocus = document.activeElement as HTMLElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function keydown(e: KeyboardEvent) {
      if (cameraOpenRef.current) return;
      if (e.key === 'Escape' && !savingRef.current) onClose();
      if (e.key === 'Tab' && modalRef.current) {
        const nodes = [
          ...modalRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)'
          ),
        ].filter((n) => n.offsetParent !== null);
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }

    document.addEventListener('keydown', keydown);
    return () => {
      active = false;
      document.removeEventListener('keydown', keydown);
      previousFocus?.focus();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(0);
      setSearch(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (step !== 1) return;
    const controller = new AbortController();
    setLoading(true);
    api
      .leadSelection({ q: search, page }, { signal: controller.signal })
      .then((response) => {
        setResults((previous) =>
          page === 0
            ? response
            : { ...response, customers: [...previous.customers, ...response.customers] }
        );
      })
      .catch((e) => {
        if (!isAbortError(e)) setError(e.message || 'Pencarian gagal.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [search, page, step]);

  useEffect(() => {
    if (!initializing) {
      if (step === 1) {
        modalRef.current?.querySelector<HTMLElement>('#lead-search')?.focus();
      } else if (sharedActivityOpen) {
        modalRef.current?.querySelector<HTMLElement>('select[aria-label="Activity"]')?.focus();
      }
    }
  }, [initializing, step]);

  function toggle(leads: Lead[]) {
    setSelected((current) =>
      leads.every((l) => current.some((s) => s.lead.leadId === l.leadId))
        ? current.filter((s) => !leads.some((l) => l.leadId === s.lead.leadId))
        : [
            ...current,
            ...leads
              .filter((l) => !current.some((s) => s.lead.leadId === l.leadId))
              .map((lead) => ({
                lead,
                activityResultId: '',
                nextActionDate: '',
                remarks: '',
              })),
          ]
    );
  }

  function update(id: string, patch: Partial<Selected>) {
    setSelected((rows) => rows.map((s) => (s.lead.leadId === id ? { ...s, ...patch } : s)));
  }

  function removeSelectedLead(leadId: string) {
    setSelected((rows) => {
      const next = rows.filter((s) => s.lead.leadId !== leadId);
      if (next.length === 0) {
        setDirectResultMode(false);
        setStep(1);
        setActiveLeadIndex(0);
      } else {
        setActiveLeadIndex((idx) => Math.min(idx, next.length - 1));
      }
      return next;
    });
  }

  async function handleGalleryFiles(fileList: FileList | null) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setPhotoProcessing(true);
    setPhotoError('');
    try {
      const processed: ProcessedPhotoEntry[] = [];
      for (const file of files) {
        const res = await processVisitPhoto(file, {
          ...photoMetadata,
          capturedAt: new Date(),
        });
        processed.push({
          file: res.file,
          originalSize: res.originalSize,
          compressedSize: res.compressedSize,
          url: URL.createObjectURL(res.file),
        });
      }
      setPhotos((old) => [...old, ...processed]);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Gagal memproses dan mengompres foto.'
      );
    } finally {
      setPhotoProcessing(false);
    }
  }

  function handleCameraConfirm(res: ProcessedPhotoResult) {
    setPhotos((old) => [
      ...old,
      {
        file: res.file,
        originalSize: res.originalSize,
        compressedSize: res.compressedSize,
        url: URL.createObjectURL(res.file),
      },
    ]);
    setPhotoError('');
    setCameraOpen(false);
  }

  function removePhotoAt(index: number) {
    setPhotos((old) => {
      const target = old[index];
      if (target) URL.revokeObjectURL(target.url);
      return old.filter((_, i) => i !== index);
    });
  }

  function clearAllPhotos() {
    setPhotos((old) => {
      old.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
  }

  function detectLocation() {
    setGpsError('');
    setLocation(undefined);
    if (!navigator.geolocation) {
      setGpsError('Browser tidak mendukung GPS. Gunakan browser yang mendukung lokasi.');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude, longitude, accuracy } = p.coords;
        const safeAccuracy =
          typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0
            ? accuracy
            : null;
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180
        ) {
          setGpsError('Koordinat GPS tidak valid.');
        } else {
          setLocation({
            latitude,
            longitude,
            accuracy: safeAccuracy,
            locationName: 'Lokasi Visit Terverifikasi',
          });
          api
            .reverseGeocode(latitude, longitude)
            .then((result) => {
              setLocation((current) =>
                current?.latitude === latitude && current.longitude === longitude
                  ? {
                      latitude,
                      longitude,
                      accuracy: current.accuracy,
                      locationName: sanitizeLocationDisplay(
                        result.displayName,
                        'Lokasi Visit Terverifikasi'
                      ),
                    }
                  : current
              );
            })
            .catch(() => {});
        }
        setGpsBusy(false);
      },
      () => {
        setGpsError('Izinkan akses lokasi dan aktifkan GPS sebelum menyimpan aktivitas.');
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (step === 1) {
      if (selected.length) {
        setActiveLeadIndex(0);
        if (!type) setSharedActivityOpen(true);
        setStep(2);
      }
      return;
    }
    if (saving || initializing) return;
    if (!type) {
      setSharedActivityOpen(true);
      setError('Pilih aktivitas dan hasil untuk setiap lead.');
      window.setTimeout(() => {
        modalRef.current?.querySelector<HTMLElement>('select[aria-label="Activity"]')?.focus();
      }, 30);
      return;
    }
    if (requiresGps && !location) {
      setSharedActivityOpen(true);
      setGpsError('Izin lokasi dan GPS wajib sebelum menyimpan.');
      return;
    }
    if (!selected.length || selected.some((s) => !s.activityResultId)) {
      setError('Pilih aktivitas dan hasil untuk setiap lead.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = new FormData();
      data.append(
        'data',
        new Blob(
          [
            JSON.stringify({
              activityTypeId: type,
              description,
              ...(requiresGps && location
                ? {
                    latitude: location.latitude,
                    longitude: location.longitude,
                    locationName: location.locationName,
                  }
                : {}),
              results: selected.map((s) => ({
                leadId: s.lead.leadId,
                activityResultId: s.activityResultId,
                nextActionDate: s.nextActionDate || null,
                remarks: s.remarks,
              })),
            }),
          ],
          { type: 'application/json' }
        )
      );
      if (requiresGps) {
        photos.forEach((entry) => data.append('photos', entry.file));
      }
      await api.submitActivity(data);
      onSaved();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menyimpan aktivitas.';
      if (/aktivitas|lokasi|gps|foto|geotag/i.test(message)) {
        setSharedActivityOpen(true);
      }
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  const input =
    'mt-1 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 py-2.5 text-[12.5px] text-[#111827] focus:border-[#5B2C91] focus:outline-none focus:ring-2 focus:ring-[#5B2C91]/10';

  const cart = selectedGroups.map((group) => (
    <CustomerLeadCard
      key={group.customerId}
      group={group}
      today={today}
      onRemove={(id) => setSelected((rows) => rows.filter((s) => s.lead.leadId !== id))}
      onRemoveCustomer={() =>
        setSelected((rows) =>
          rows.filter((s) => (s.lead.customerId || s.lead.leadId) !== group.customerId)
        )
      }
    />
  ));

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#111827]/45 p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="followup-title"
    >
      <form
        ref={modalRef}
        noValidate
        onSubmit={save}
        className="flex h-[100dvh] w-full max-w-[1040px] flex-col overflow-hidden bg-[#FAFAFC] shadow-xl sm:h-[min(88dvh,760px)] sm:rounded-2xl"
      >
        <header className="shrink-0 border-b border-[#E5E7EB] bg-white px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 id="followup-title" className="text-[16px] font-semibold text-[#111827]">
                Catat Follow-up
              </h2>
              <p className="mt-0.5 text-[11.5px] text-[#6B7280]">
                {directResultMode && step === 2
                  ? `Catat hasil aktivitas untuk ${selected.length} lead terpilih.`
                  : 'Pilih lead, lalu catat hasil aktivitas.'}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Tutup follow-up"
              className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {!directResultMode && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[11.5px] font-semibold">
                <span className="inline-flex items-center gap-2 text-[#5B2C91]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#5B2C91] text-white">
                    {step === 2 ? <Check className="h-3.5 w-3.5" /> : '1'}
                  </span>
                  <span>Pilih lead</span>
                </span>
                <span className="h-px w-8 bg-[#DDD6FE]" />
                <span
                  className={`inline-flex items-center gap-2 ${
                    step === 2 ? 'text-[#5B2C91]' : 'text-[#9CA3AF]'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full ${
                      step === 2 ? 'bg-[#5B2C91] text-white' : 'bg-[#F3F4F6]'
                    }`}
                  >
                    2
                  </span>
                  <span>Hasil follow-up</span>
                </span>
              </div>

              {step === 1 && selected.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="md:hidden inline-flex items-center gap-1.5 rounded-full bg-[#5B2C91] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4A1E7A]"
                >
                  <span>Ke Terpilih ({selected.length})</span>
                  <ArrowDown className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>
          )}
        </header>

        <div
          className={`min-h-0 flex-1 p-3.5 sm:p-5 ${
            step === 1 ? 'overflow-hidden' : 'overflow-y-auto md:overflow-hidden'
          }`}
        >
          {error && (
            <p
              role="alert"
              className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-red-700"
            >
              {error}
            </p>
          )}
          <fieldset disabled={saving || initializing} className="h-full min-h-0">
            {step === 1 ? (
              <div className="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,0.85fr)] items-stretch gap-3.5 md:grid-cols-2 md:grid-rows-1 md:gap-5">
                {/* Left Column: Search & Results (independently scrollable) */}
                <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white p-3.5">
                  <div className="shrink-0 space-y-2 border-b border-[#F3F4F6] pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="lead-search"
                        className="text-[12px] font-semibold text-[#374151]"
                      >
                        Cari lead
                      </label>
                      <span className="text-[11px] text-[#6B7280] tabular-nums">
                        {results.customers.length} nasabah
                      </span>
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                      <input
                        id="lead-search"
                        autoFocus
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Nama nasabah, referensi, produk..."
                        className={`${input} !mt-0 !pl-9 !pr-8`}
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={() => setQuery('')}
                          aria-label="Hapus pencarian lead"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#374151]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                    {loading && (
                      <p className="flex items-center gap-2 text-[11.5px] text-[#6B7280]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Mencari lead...</span>
                      </p>
                    )}
                    {results.customers.map((group) => (
                      <CustomerLeadCard
                        key={group.customerId}
                        group={group}
                        today={today}
                        selectedIds={selectedIds}
                        onToggle={(lead) => toggle([lead])}
                        onToggleCustomer={toggle}
                      />
                    ))}
                    {!loading && !results.customers.length && (
                      <div className="rounded-xl border border-dashed border-[#D1D5DB] p-6 text-center text-[12px] text-[#6B7280]">
                        Tidak ada lead yang sesuai.
                        <span className="mt-1 block text-[11px]">
                          Lead baru dibuat melalui menu Lead baru.
                        </span>
                      </div>
                    )}
                    {results.hasMore && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setPage((p) => p + 1)}
                        className="w-full rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] py-2 text-[12px] font-semibold text-[#5B2C91] hover:bg-[#F4EFFB]"
                      >
                        Muat nasabah berikutnya
                      </button>
                    )}
                  </div>
                </div>

                {/* Right Column: Selected Leads (independently scrollable) */}
                <aside
                  ref={cartRef}
                  className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white p-3.5"
                >
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#F3F4F6] pb-2.5">
                    <h3 className="text-[12px] font-semibold text-[#374151]">
                      Lead terpilih{' '}
                      <span className="ml-1 rounded-full bg-[#F4EFFB] px-2 py-0.5 text-[#5B2C91] tabular-nums">
                        {selected.length}
                      </span>
                    </h3>
                    {selected.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelected([])}
                        className="text-[11px] font-semibold text-[#6B7280] hover:text-red-600"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                    {initializing ? (
                      <p className="text-[12px] text-[#6B7280]">Memuat pilihan...</p>
                    ) : !selected.length ? (
                      <div className="rounded-xl border border-dashed border-[#DDD6FE] bg-[#FAF8FD] px-5 py-10 text-center">
                        <Check className="mx-auto mb-2 h-6 w-6 text-[#C4B5D9]" />
                        <p className="text-[12px] font-medium text-[#5B2C91]">
                          Pilihan lead akan muncul di sini
                        </p>
                        <p className="mt-1 text-[11px] text-[#6B7280]">
                          Pilih satu lead atau seluruh lead nasabah.
                        </p>
                      </div>
                    ) : (
                      cart
                    )}
                  </div>
                </aside>
              </div>
            ) : initializing ? (
              <div className="flex h-full min-h-[240px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white p-6 text-[12.5px] text-[#6B7280]">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[#5B2C91]" />
                  <span>Memuat lead terpilih...</span>
                </span>
              </div>
            ) : (
              <div
                className={
                  sharedActivityOpen
                    ? 'flex flex-col gap-3.5 md:grid md:h-full md:min-h-0 md:grid-cols-2 md:gap-5 md:items-stretch'
                    : 'flex flex-col gap-3.5 md:h-full md:min-h-0'
                }
              >
                {/* Step 2 Shared Activity Collapsible Accordion Card */}
                <section className="flex min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                  <button
                    type="button"
                    aria-expanded={sharedActivityOpen}
                    aria-controls="shared-activity-panel"
                    onClick={() => setSharedActivityOpen((open) => !open)}
                    className={`flex w-full shrink-0 items-center justify-between gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[#FAF8FD] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#5B2C91]/25 ${
                      sharedActivityOpen ? 'border-b border-[#F3F4F6]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] font-semibold text-[#111827]">
                          Aktivitas bersama
                        </span>
                        <span className="rounded-full border border-[#E9DFF4] bg-[#F4EFFB] px-2 py-0.5 text-[10.5px] font-semibold text-[#5B2C91] tabular-nums">
                          untuk {selected.length} lead
                        </span>
                      </div>
                      {!sharedActivityOpen && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 font-medium ${
                              selectedActivity
                                ? 'bg-[#F4EFFB] text-[#5B2C91]'
                                : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            {selectedActivity ? selectedActivity.name : 'Belum dipilih'}
                          </span>
                          {requiresGps && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                                location
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              <MapPin className="h-3 w-3 shrink-0" />
                              <span>{location ? 'Lokasi siap' : 'GPS wajib'}</span>
                            </span>
                          )}
                          {requiresGps && photos.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[#F3F4F6] px-2 py-0.5 font-medium text-[#374151]">
                              <Camera className="h-3 w-3 shrink-0" />
                              <span>{photos.length} foto</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#5B2C91]">
                      {sharedActivityOpen ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                  </button>

                  {sharedActivityOpen && (
                    <div
                      id="shared-activity-panel"
                      className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 pr-3.5"
                    >
                      <label className="block text-[12px] font-medium text-[#374151]">
                        Activity *
                        <select
                          aria-label="Activity"
                          required
                          className={input}
                          value={type}
                          onChange={(e) => setType(e.target.value)}
                        >
                          <option value="">Pilih aktivitas</option>
                          {master?.activities.map((a) => (
                            <option key={a.activityId} value={a.activityId}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-[12px] font-medium text-[#374151]">
                        Deskripsi aktivitas
                        <textarea
                          rows={2}
                          className={input}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Ringkasan telepon atau kunjungan"
                        />
                      </label>

                      {requiresGps && (
                        <div className="rounded-lg border border-[#E9DFF4] bg-[#FAF8FD] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-[11.5px] text-[#5B2C91]">
                              <MapPin className="h-4 w-4 shrink-0" />
                              <span>
                                {cleanLocationName
                                  ? cleanLocationName
                                  : 'Izin lokasi diperlukan untuk aktivitas ini'}
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={gpsBusy}
                              onClick={detectLocation}
                              className="rounded-lg bg-[#5B2C91] px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-[#4A1E7A] disabled:opacity-50"
                            >
                              {gpsBusy
                                ? 'Mencari lokasi...'
                                : location
                                ? 'Perbarui GPS'
                                : 'Izinkan & ambil lokasi'}
                            </button>
                          </div>
                          <p className="mt-2 text-[10.5px] text-[#6B7280]">
                            Alamat perkiraan dari OpenStreetMap. Koordinat tetap tersimpan jika
                            alamat tidak ditemukan.
                          </p>
                        </div>
                      )}
                      {gpsError && requiresGps && (
                        <p role="alert" className="text-[11.5px] text-red-700">
                          {gpsError}
                        </p>
                      )}

                      {requiresGps && (
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[12px] font-medium text-[#374151]">
                            <span>
                              Foto aktivitas{' '}
                              <span className="font-normal text-[#9CA3AF]">opsional</span>
                            </span>
                            <span className="text-[10.5px] font-normal text-[#6B7280]">
                              Auto-stamp &amp; kompres &lt;= 250 KB
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={photoProcessing}
                              onClick={() => setCameraOpen(true)}
                              className="inline-flex items-center gap-2 rounded-lg bg-[#5B2C91] px-3 py-2 text-[11.5px] font-semibold text-white hover:bg-[#4A1E7A] disabled:opacity-50 transition-colors"
                            >
                              <Camera className="h-4 w-4 shrink-0" />
                              <span>Ambil Foto (Kamera)</span>
                            </button>
                            <button
                              type="button"
                              disabled={photoProcessing}
                              onClick={() => document.getElementById('followup-files')?.click()}
                              className="inline-flex items-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-3 py-2 text-[11.5px] font-semibold text-[#374151] hover:bg-[#F9FAFB] disabled:opacity-50 transition-colors"
                            >
                              <Upload className="h-4 w-4 shrink-0" />
                              <span>Pilih dari Galeri</span>
                            </button>
                            <input
                              id="followup-files"
                              className="hidden"
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={(e) => {
                                const fileList = e.target.files;
                                handleGalleryFiles(fileList);
                                e.target.value = '';
                              }}
                            />
                          </div>

                          {photoProcessing && (
                            <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#DDD6FE] bg-[#FAF8FD] px-2.5 py-1.5 text-[11px] font-medium text-[#5B2C91]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                              <span>Memproses tag lokasi &amp; mengompres foto...</span>
                            </div>
                          )}

                          {photoError && (
                            <p role="alert" className="mt-2 text-[11.5px] text-red-700">
                              {photoError}
                            </p>
                          )}

                          {photos.length > 0 && (
                            <div className="mt-3 space-y-2">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                                <span className="tabular-nums">
                                  {photos.length} foto · total {formatPhotoKB(totalCompressedBytes)}
                                </span>
                                <button
                                  type="button"
                                  onClick={clearAllPhotos}
                                  className="font-semibold text-[#DC2626] hover:underline"
                                >
                                  Hapus semua
                                </button>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {photos.map((item, idx) => (
                                  <div
                                    key={`${item.file.name}-${idx}`}
                                    className="relative overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F9FAFB]"
                                  >
                                    <img
                                      src={item.url}
                                      alt={item.file.name}
                                      className="h-24 w-full object-cover"
                                    />
                                    <span
                                      title={`Ukuran asli ${formatPhotoKB(
                                        item.originalSize
                                      )} -> terkompresi ${formatPhotoKB(item.compressedSize)}`}
                                      className="absolute bottom-1 left-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums"
                                    >
                                      {formatPhotoKB(item.compressedSize)}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Hapus foto ${item.file.name}`}
                                      onClick={() => removePhotoAt(idx)}
                                      className="absolute right-1 top-1 rounded-full bg-black/65 p-1 text-white hover:bg-red-600"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Step 2 Per-lead Result Panel */}
                <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 shrink-0 border-b border-[#F3F4F6] pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-[12.5px] font-semibold text-[#111827] truncate">
                        Hasil lead {Math.min(activeLeadIndex + 1, selected.length)} dari{' '}
                        {selected.length}
                      </h3>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setStep(1)}
                        className="shrink-0 rounded-md border border-[#DDD6FE] bg-[#FAF8FD] px-2 py-1 text-[10.5px] font-semibold text-[#5B2C91] hover:bg-[#F3ECFC] transition-colors"
                      >
                        Ubah pilihan
                      </button>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={activeLeadIndex <= 0}
                        onClick={() => setActiveLeadIndex((i) => Math.max(0, i - 1))}
                        className="rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-[11px] font-semibold text-[#374151] disabled:opacity-40"
                      >
                        Sebelumnya
                      </button>
                      <button
                        type="button"
                        disabled={activeLeadIndex >= selected.length - 1}
                        onClick={() =>
                          setActiveLeadIndex((i) => Math.min(selected.length - 1, i + 1))
                        }
                        className="rounded-lg border border-[#D1D5DB] px-2.5 py-1.5 text-[11px] font-semibold text-[#374151] disabled:opacity-40"
                      >
                        Berikutnya
                      </button>
                    </div>
                  </div>

                  {selected.length > 1 && (
                    <div className="mb-3 flex flex-wrap items-center gap-1.5 shrink-0">
                      {selected.map((item, idx) => {
                        const isActive = idx === Math.min(activeLeadIndex, selected.length - 1);
                        return (
                          <div
                            key={item.lead.leadId}
                            className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px] font-medium max-w-full ${
                              isActive
                                ? 'border-[#5B2C91] bg-[#FAF8FD] text-[#5B2C91]'
                                : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveLeadIndex(idx)}
                              className="truncate max-w-[150px] text-left"
                            >
                              {item.lead.clientName} · {item.lead.product}
                            </button>
                            <button
                              type="button"
                              aria-label={`Lepas ${item.lead.product} ${item.lead.clientName}`}
                              onClick={() => removeSelectedLead(item.lead.leadId)}
                              className="rounded-full p-0.5 text-[#9CA3AF] hover:bg-red-50 hover:text-red-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                    {selected[Math.min(activeLeadIndex, selected.length - 1)] &&
                      (() => {
                        const row = selected[Math.min(activeLeadIndex, selected.length - 1)];
                        const group = groupCustomerLeads([row.lead])[0];
                        return (
                          <CustomerLeadCard
                            group={group}
                            today={today}
                            onRemove={removeSelectedLead}
                            renderDetails={(lead) => (
                              <div className="space-y-3">
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <label
                                    htmlFor={`result-${lead.leadId}`}
                                    className="text-[11.5px] font-medium text-[#374151]"
                                  >
                                    Hasil *
                                    <select
                                      id={`result-${lead.leadId}`}
                                      required
                                      className={input}
                                      value={row.activityResultId}
                                      onChange={(e) =>
                                        update(lead.leadId, { activityResultId: e.target.value })
                                      }
                                    >
                                      <option value="">Pilih hasil</option>
                                      {master?.activityResults.map((a) => (
                                        <option
                                          key={a.activityResultId}
                                          value={a.activityResultId}
                                        >
                                          {a.name} - {a.status}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label className="text-[11.5px] font-medium text-[#374151]">
                                    Next Action Date
                                    <input
                                      type="date"
                                      min={today}
                                      className={input}
                                      value={row.nextActionDate}
                                      onChange={(e) =>
                                        update(lead.leadId, { nextActionDate: e.target.value })
                                      }
                                    />
                                  </label>
                                </div>
                                <label className="block text-[11.5px] font-medium text-[#374151]">
                                  Catatan lead
                                  <textarea
                                    rows={2}
                                    className={input}
                                    value={row.remarks}
                                    onChange={(e) =>
                                      update(lead.leadId, { remarks: e.target.value })
                                    }
                                    placeholder="Catatan khusus untuk lead ini"
                                  />
                                </label>
                              </div>
                            )}
                          />
                        );
                      })()}
                  </div>
                </section>
              </div>
            )}
          </fieldset>
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[#E5E7EB] bg-white px-4 py-3 sm:px-6 sm:py-3.5">
          <button
            type="button"
            disabled={step !== 1}
            aria-label="Lihat lead terpilih"
            onClick={() =>
              cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            className="text-left text-[11.5px] font-medium text-[#6B7280] hover:text-[#5B2C91]"
          >
            {selected.length} lead · {selectedGroups.length} nasabah
          </button>
          <div className="flex items-center gap-2">
            {step === 2 && !directResultMode && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D1D5DB] px-3 py-2.5 text-[12px] font-semibold text-[#374151] hover:bg-[#F9FAFB]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Ubah pilihan</span>
              </button>
            )}
            <button
              type="submit"
              disabled={
                saving ||
                initializing ||
                photoProcessing ||
                !master ||
                !selected.length ||
                (step === 2 && gpsBusy)
              }
              className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#5B2C91] px-4 py-2.5 text-[12px] font-semibold text-white hover:bg-[#4A1E7A] disabled:opacity-50"
            >
              <span>{saving ? 'Menyimpan...' : step === 1 ? 'Lanjut' : 'Simpan follow-up'}</span>
              {!saving && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </footer>
      </form>
      {cameraOpen && requiresGps && (
        <CameraCaptureModal
          metadata={photoMetadata}
          onConfirm={handleCameraConfirm}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
