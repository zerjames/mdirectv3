import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import { sanitizeLocationDisplay } from '../utils/displayFormat';
import {
  captureVideoVisitPhoto,
  formatPhotoKB,
  ProcessedPhotoResult,
  processVisitPhoto,
  VisitPhotoMetadata,
} from '../utils/photoProcessor';

const CAMERA_INIT_TIMEOUT_MS = 9000;

interface CameraCaptureModalProps {
  metadata: VisitPhotoMetadata;
  onConfirm: (result: ProcessedPhotoResult) => void;
  onClose: () => void;
}

export function CameraCaptureModal({
  metadata,
  onConfirm,
  onClose,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const activeAttemptRef = useRef(0);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [cameraMessage, setCameraMessage] = useState('');
  const [processing, setProcessing] = useState(false);
  const [processError, setProcessError] = useState('');
  const [captured, setCaptured] = useState<{
    result: ProcessedPhotoResult;
    previewUrl: string;
  } | null>(null);

  const cleanPreviewLocation =
    metadata.locationName && metadata.locationName.trim()
      ? sanitizeLocationDisplay(metadata.locationName, 'Lokasi Visit Terverifikasi')
      : '';

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const acquireCameraStream = useCallback(
    async (preferredFacing: 'environment' | 'user', isCancelled: () => boolean) => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
      } catch {
        if (isCancelled()) return null;
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      if (isCancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      return stream;
    },
    []
  );

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user') => {
      const attemptId = ++activeAttemptRef.current;
      let timedOut = false;
      const isCancelled = () =>
        !mountedRef.current || activeAttemptRef.current !== attemptId || timedOut;

      stopStream();
      setProcessError('');
      setCameraMessage('');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraStatus('fallback');
        setCameraMessage(
          'Browser atau perangkat ini tidak menyediakan akses kamera langsung. Gunakan tombol Kamera HP / File di bawah ini.'
        );
        return;
      }

      setCameraStatus('loading');

      let timeoutId: number | undefined;
      const streamPromise = acquireCameraStream(preferredFacing, isCancelled);
      const timeoutPromise = new Promise<'TIMEOUT'>((resolve) => {
        timeoutId = window.setTimeout(() => {
          timedOut = true;
          resolve('TIMEOUT');
        }, CAMERA_INIT_TIMEOUT_MS);
      });

      try {
        const outcome = await Promise.race([streamPromise, timeoutPromise]);
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);

        if (outcome === 'TIMEOUT') {
          // Stop any late-resolving MediaStream tracks so there is zero leak
          streamPromise
            .then((lateStream) => {
              if (lateStream) {
                lateStream.getTracks().forEach((track) => track.stop());
              }
            })
            .catch(() => {});

          if (!mountedRef.current || activeAttemptRef.current !== attemptId) return;
          stopStream();
          setCameraStatus('fallback');
          setCameraMessage(
            'Kamera membutuhkan waktu terlalu lama untuk aktif. Pastikan izin kamera aktif atau gunakan tombol Kamera HP / File di bawah ini.'
          );
          return;
        }

        const stream = outcome;
        if (!stream) return;

        if (isCancelled()) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch {
            // Autoplay promise can resolve after metadata loads
          }
        }

        if (isCancelled()) {
          stopStream();
          return;
        }

        setCameraStatus('ready');

        if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              if (isCancelled()) return;
              const videoInputs = devices.filter((d) => d.kind === 'videoinput');
              setCanSwitchCamera(videoInputs.length > 1);
            })
            .catch(() => {
              if (!isCancelled()) setCanSwitchCamera(false);
            });
        }
      } catch (err) {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        if (isCancelled()) return;
        stopStream();
        setCameraStatus('fallback');
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraMessage(
            'Izin kamera ditolak oleh browser. Aktifkan izin kamera pada browser atau gunakan tombol Kamera HP / File di bawah ini.'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraMessage(
            'Perangkat kamera tidak ditemukan. Gunakan tombol Kamera HP / File di bawah ini untuk mengambil atau memilih foto.'
          );
        } else {
          setCameraMessage(
            'Kamera langsung tidak tersedia saat ini. Gunakan tombol Kamera HP / File di bawah ini.'
          );
        }
      }
    },
    [acquireCameraStream, stopStream]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeAttemptRef.current += 1;
      stopStream();
    };
  }, [stopStream]);

  useEffect(() => {
    if (!captured) {
      startCamera(facingMode);
    }
    return () => {
      activeAttemptRef.current += 1;
      stopStream();
    };
  }, [facingMode, captured, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      if (captured?.previewUrl) {
        URL.revokeObjectURL(captured.previewUrl);
      }
    };
  }, [captured]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        activeAttemptRef.current += 1;
        stopStream();
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose, stopStream]);

  async function handleSnapPhoto() {
    if (!videoRef.current || processing) return;
    setProcessing(true);
    setProcessError('');
    try {
      const result = await captureVideoVisitPhoto(videoRef.current, {
        ...metadata,
        locationName: cleanPreviewLocation,
        latitude: metadata.latitude ?? null,
        longitude: metadata.longitude ?? null,
        accuracy: metadata.accuracy ?? null,
        capturedAt: new Date(),
      });
      if (!mountedRef.current) return;
      const previewUrl = URL.createObjectURL(result.file);
      activeAttemptRef.current += 1;
      stopStream();
      setCaptured({ result, previewUrl });
    } catch (err) {
      if (mountedRef.current) {
        setProcessError(err instanceof Error ? err.message : 'Gagal mengambil foto dari kamera.');
      }
    } finally {
      if (mountedRef.current) setProcessing(false);
    }
  }

  async function handleFallbackFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    setProcessError('');
    try {
      const result = await processVisitPhoto(file, {
        ...metadata,
        locationName: cleanPreviewLocation,
        latitude: metadata.latitude ?? null,
        longitude: metadata.longitude ?? null,
        accuracy: metadata.accuracy ?? null,
        capturedAt: new Date(),
      });
      if (!mountedRef.current) return;
      const previewUrl = URL.createObjectURL(result.file);
      activeAttemptRef.current += 1;
      stopStream();
      setCaptured({ result, previewUrl });
    } catch (err) {
      if (mountedRef.current) {
        setProcessError(err instanceof Error ? err.message : 'Gagal memproses foto.');
      }
    } finally {
      if (mountedRef.current) setProcessing(false);
    }
  }

  function handleRetake() {
    if (captured?.previewUrl) {
      URL.revokeObjectURL(captured.previewUrl);
    }
    setCaptured(null);
    setProcessError('');
  }

  function handleUsePhoto() {
    if (!captured) return;
    const { result } = captured;
    activeAttemptRef.current += 1;
    stopStream();
    onConfirm(result);
  }

  const savingsPct =
    captured && captured.result.originalSize > 0
      ? Math.max(
          0,
          Math.round(
            ((captured.result.originalSize - captured.result.compressedSize) /
              captured.result.originalSize) *
              100
          )
        )
      : 0;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-capture-title"
      onClick={() => {
        if (!processing) {
          activeAttemptRef.current += 1;
          stopStream();
          onClose();
        }
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-[600px] flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="h-4 w-4 shrink-0 text-[#5B2C91]" />
            <h3
              id="camera-capture-title"
              className="text-[14px] font-semibold text-[#111827] truncate"
            >
              {captured ? 'Pratinjau Foto Visit' : 'Ambil Foto Visit (Kamera)'}
            </h3>
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={() => {
              activeAttemptRef.current += 1;
              stopStream();
              onClose();
            }}
            aria-label="Tutup kamera"
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {processError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-[12px] text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{processError}</span>
            </div>
          )}

          {captured ? (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#111827]">
                <img
                  src={captured.previewUrl}
                  alt="Pratinjau foto visit bertanda lokasi"
                  className="max-h-[54dvh] w-full object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DDD6FE] bg-[#FAF8FD] px-3.5 py-2.5 text-[12px]">
                <div className="font-semibold text-[#3B1A66]">
                  Ukuran foto:{' '}
                  <span className="tabular-nums text-[#6B7280] line-through">
                    {formatPhotoKB(captured.result.originalSize)}
                  </span>{' '}
                  <span className="text-[#5B2C91]">-&gt;</span>{' '}
                  <span className="tabular-nums font-bold text-[#059669]">
                    {formatPhotoKB(captured.result.compressedSize)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  {savingsPct > 0 && (
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-700 tabular-nums">
                      Hemat {savingsPct}%
                    </span>
                  )}
                  <span className="rounded-full bg-white border border-[#DDD6FE] px-2 py-0.5 text-[#5B2C91] tabular-nums">
                    {captured.result.width}x{captured.result.height}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {cameraStatus !== 'fallback' ? (
                <div className="relative overflow-hidden rounded-xl border border-[#1F2937] bg-[#111827]">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="aspect-[4/3] max-h-[52dvh] w-full object-cover"
                  />

                  {cameraStatus === 'loading' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#111827]/80 text-white text-[12.5px]">
                      <Loader2 className="h-6 w-6 animate-spin text-[#C59B48]" />
                      <span>Mengaktifkan kamera...</span>
                    </div>
                  )}

                  {cameraStatus === 'ready' && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/55 to-transparent px-3.5 py-2.5 text-white">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold text-[#E9D5FF]">M|Direct Visit</span>
                        <span className="text-white/90">Auto-stamp &amp; kompres &lt;= 250 KB</span>
                      </div>
                      {cleanPreviewLocation && (
                        <div className="mt-0.5 flex items-center gap-1 text-[10.5px] text-white/85 truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-[#C59B48]" />
                          <span className="truncate">{cleanPreviewLocation}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#DDD6FE] bg-[#FAF8FD] p-5 text-center space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#F4EFFB] text-[#5B2C91]">
                    <Camera className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[13px] font-semibold text-[#111827]">
                      Kamera Langsung Tidak Tersedia
                    </div>
                    <p className="text-[12px] text-[#6B7280] leading-relaxed">{cameraMessage}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => fallbackInputRef.current?.click()}
                      className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-4 text-[12.5px] font-semibold text-white transition-colors disabled:opacity-50"
                    >
                      <Upload className="h-4 w-4 shrink-0" />
                      <span>{processing ? 'Memproses foto...' : 'Kamera HP / File'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => startCamera(facingMode)}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] px-3.5 text-[12px] font-semibold text-[#374151] transition-colors"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                      <span>Coba Lagi</span>
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={fallbackInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFallbackFile}
              />

              <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFC] px-3 py-2 text-[11px] text-[#6B7280] leading-relaxed">
                Foto otomatis diberi label <strong className="text-[#374151]">M|Direct Visit</strong>,
                waktu cabang ({metadata.timeZoneLabel || 'WIB'}), nama lokasi geotag (jika tersedia),
                nama RM, dan nasabah, lalu dikompres ke JPEG maks 250 KB.
              </div>
            </div>
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] bg-[#FAFAFC] px-4 py-3 sm:px-5">
          {captured ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] px-3.5 text-[12.5px] font-semibold text-[#374151] transition-colors"
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>Ambil Ulang</span>
              </button>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-4 text-[12.5px] font-semibold text-white transition-colors"
              >
                <Check className="h-4 w-4 shrink-0" />
                <span>Gunakan Foto</span>
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                {cameraStatus === 'ready' && canSwitchCamera && (
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() =>
                      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                    }
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#DDD6FE] bg-white hover:bg-[#FAF8FD] px-3 text-[12px] font-semibold text-[#5B2C91] transition-colors"
                  >
                    <SwitchCamera className="h-4 w-4 shrink-0" />
                    <span>{facingMode === 'environment' ? 'Kamera Depan' : 'Kamera Belakang'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] px-3 text-[12px] font-semibold text-[#374151] transition-colors"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>Kamera HP / File</span>
                </button>
              </div>

              {cameraStatus === 'ready' && (
                <button
                  type="button"
                  disabled={processing}
                  onClick={handleSnapPhoto}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#5B2C91] hover:bg-[#4A1E7A] px-4 text-[12.5px] font-semibold text-white transition-colors disabled:opacity-50"
                >
                  {processing ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <Camera className="h-4 w-4 shrink-0" />
                  )}
                  <span>{processing ? 'Memproses...' : 'Jepret Foto'}</span>
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
