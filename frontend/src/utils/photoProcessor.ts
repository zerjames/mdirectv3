import { labelForTimezone, sanitizeLocationDisplay } from './displayFormat';

const MAX_DIMENSION = 1280;
const TARGET_MAX_BYTES = 250 * 1024; // 250 KB
const INITIAL_QUALITY = 0.75;
const MIN_QUALITY = 0.25;
const QUALITY_STEP = 0.1;

const ADMIN_NOISE_REGEX =
  /^(daerah\s+khusus|dki\s+jakarta|jawa(\s+(barat|tengah|timur))?|banten|sumatera(\s+(utara|barat|selatan))?|kalimantan(\s+(utara|barat|selatan|timur|tengah))?|sulawesi(\s+(utara|barat|selatan|timur|tengah|tenggara))?|papua(\s+\w+)?|bali|nusa\s+tenggara(\s+\w+)?|maluku(\s+utara)?|indonesia|provinsi\b|rw\b|rt\b|\d{5}$)/i;
const STREET_PREFIX_REGEX = /^(jalan|jl\.?|gang|gg\.?|komplek|kompleks|kav\.?|boulevard|blvd\.?)\b/i;

export interface VisitPhotoMetadata {
  locationName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
  rmName?: string | null;
  customerName?: string | null;
  timeZone?: string | null;
  timeZoneLabel?: string | null;
  capturedAt?: Date;
}

export interface ProcessedPhotoResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  quality: number;
}

export function formatPhotoKB(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}

function normalizeAddressSegment(part: string): string {
  return part
    .replace(/^Jalan\s+/i, 'Jl. ')
    .replace(/\bProfesor\s+Doktor\b/gi, 'Prof. Dr.')
    .replace(/^Kota\s+Administrasi\s+/i, '')
    .replace(/^Kabupaten\s+/i, 'Kab. ')
    .replace(/^Kecamatan\s+/i, 'Kec. ')
    .replace(/^Kelurahan\s+/i, 'Kel. ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatConciseWatermarkAddress(locationName?: string | null): string {
  if (!locationName || !locationName.trim()) return '';
  const clean = sanitizeLocationDisplay(locationName, 'Lokasi Visit Terverifikasi');
  if (clean === 'Lokasi Visit Terverifikasi') return clean;

  const rawParts = clean
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((p) => !ADMIN_NOISE_REGEX.test(p))
    .map(normalizeAddressSegment)
    .filter(Boolean);

  if (rawParts.length === 0) return 'Lokasi Visit Terverifikasi';
  if (rawParts.length <= 3) return rawParts.join(', ');

  // Prefer jalan, kelurahan, kota when a full Nominatim address has >3 parts
  const streetIdx = rawParts.findIndex((p) => STREET_PREFIX_REGEX.test(p));
  const city = rawParts[rawParts.length - 1];
  if (streetIdx >= 0) {
    const street = rawParts[streetIdx];
    const middleCandidates = rawParts
      .slice(streetIdx + 1, rawParts.length - 1)
      .filter((p) => !/^Kec\.\s+/i.test(p));
    const kelurahan = middleCandidates[0] || rawParts[streetIdx + 1];
    const picked = [street, kelurahan, city].filter(
      (val, idx, arr) => Boolean(val) && arr.indexOf(val) === idx
    );
    return picked.join(', ');
  }

  return [rawParts[0], rawParts[1], city]
    .filter((val, idx, arr) => Boolean(val) && arr.indexOf(val) === idx)
    .join(', ');
}

function formatCoordinateLine(
  latitude?: number | null,
  longitude?: number | null,
  accuracy?: number | null
): string {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return '';
  }
  const coordStr = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  if (typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0) {
    return `${coordStr} (±${Math.round(accuracy)}m)`;
  }
  return coordStr;
}

function formatStampTimestamp(
  date: Date,
  timeZone?: string | null,
  timeZoneLabel?: string | null
): string {
  const tz = (timeZone || 'Asia/Jakarta').trim() || 'Asia/Jakarta';
  const tzLabel = (timeZoneLabel || labelForTimezone(tz)).trim() || labelForTimezone(tz);
  try {
    const datePart = new Intl.DateTimeFormat('id-ID', {
      timeZone: tz,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
      .format(date)
      .replace(/\./g, '');
    const timePart = new Intl.DateTimeFormat('id-ID', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace('.', ':');
    return `${datePart} ${timePart} ${tzLabel}`;
  } catch {
    const datePart = date
      .toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
      .replace(/\./g, '');
    const timePart = date
      .toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      .replace('.', ':');
    return `${datePart} ${timePart} ${tzLabel}`;
  }
}

function buildOutputFilename(originalName?: string, capturedAt = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${capturedAt.getFullYear()}${pad(capturedAt.getMonth() + 1)}${pad(
    capturedAt.getDate()
  )}-${pad(capturedAt.getHours())}${pad(capturedAt.getMinutes())}${pad(
    capturedAt.getSeconds()
  )}`;
  if (!originalName) return `mdirect-visit-${stamp}.jpg`;
  const base = originalName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'mdirect-visit'}-${stamp}.jpg`;
}

function appendEllipsisToLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  let cut = text.trimEnd();
  while (cut.length > 1 && ctx.measureText(`${cut}...`).width > maxWidth) {
    cut = cut.slice(0, -1).trimEnd();
  }
  return `${cut}...`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = appendEllipsisToLine(ctx, lines[maxLines - 1], maxWidth);
          return lines;
        }
        current = word;
      } else {
        // Single long token wider than maxWidth
        if (lines.length === maxLines - 1) {
          lines.push(appendEllipsisToLine(ctx, word, maxWidth));
          return lines;
        }
        lines.push(appendEllipsisToLine(ctx, word, maxWidth));
        current = '';
      }
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      lines[maxLines - 1] = appendEllipsisToLine(ctx, lines[maxLines - 1], maxWidth);
    } else {
      lines.push(current);
    }
  }

  return lines.slice(0, maxLines);
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal memproses gambar ke format JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('File gambar tidak dapat dibaca. Pastikan format gambar valid.'));
    };
    img.src = url;
  });
}

function drawStampedCanvas(
  source: HTMLImageElement | HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
  meta: VisitPhotoMetadata
): HTMLCanvasElement {
  const longest = Math.max(srcWidth, srcHeight);
  const scale = longest > maxDimension ? maxDimension / longest : 1;
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung HTML5 Canvas 2D.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  const capturedAt = meta.capturedAt || new Date();
  const timestampText = formatStampTimestamp(capturedAt, meta.timeZone, meta.timeZoneLabel);
  const conciseAddress = formatConciseWatermarkAddress(meta.locationName);
  const coordinateLine = formatCoordinateLine(meta.latitude, meta.longitude, meta.accuracy);
  const cleanRm = (meta.rmName || '').trim();
  const cleanCustomer = (meta.customerName || '').trim();

  // Proportional font sizing strictly driven by photo width
  const timeFontSize = Math.max(12, Math.round(width / 22));
  const bodyFontSize = Math.max(10, Math.round(width / 32));
  const padX = Math.max(14, Math.round(width * 0.03));
  const padY = Math.max(10, Math.round(bodyFontSize * 0.45));
  const accentHeight = Math.max(2, Math.round(width * 0.003));
  const lineGap = Math.max(4, Math.round(bodyFontSize * 0.22));
  const sectionGap = Math.max(6, Math.round(bodyFontSize * 0.35));
  const maxTextWidth = Math.max(120, width - padX * 2);

  const timeFont = `700 ${timeFontSize}px "Inter", "Segoe UI", Arial, sans-serif`;
  const brandFont = `700 ${bodyFontSize}px "Inter", "Segoe UI", Arial, sans-serif`;
  const bodyFont = `500 ${bodyFontSize}px "Inter", "Segoe UI", Arial, sans-serif`;
  const brandLabel = 'M|Direct Visit';

  ctx.font = timeFont;
  const timeWidth = ctx.measureText(timestampText).width;
  ctx.font = brandFont;
  const brandWidth = ctx.measureText(brandLabel).width;
  const headerSameRow = timeWidth + padX + brandWidth <= maxTextWidth;

  const infoLines: string[] = [];
  ctx.font = bodyFont;

  if (conciseAddress) {
    const addrLines = wrapTextLines(ctx, conciseAddress, maxTextWidth, 2);
    infoLines.push(...addrLines);
  }

  if (coordinateLine) {
    const coordLines = wrapTextLines(ctx, coordinateLine, maxTextWidth, 1);
    infoLines.push(...coordLines);
  }

  const identityParts: string[] = [];
  if (cleanRm) identityParts.push(`RM: ${cleanRm}`);
  if (cleanCustomer) identityParts.push(`Nasabah: ${cleanCustomer}`);
  if (identityParts.length > 0) {
    const idLines = wrapTextLines(ctx, identityParts.join('  |  '), maxTextWidth, 2);
    infoLines.push(...idLines);
  }

  const timeLineHeight = Math.round(timeFontSize * 1.18);
  const bodyLineHeight = Math.round(bodyFontSize * 1.24);
  const headerHeight = headerSameRow
    ? timeLineHeight
    : timeLineHeight + lineGap + bodyLineHeight;
  const totalBodyHeight =
    infoLines.length > 0 ? infoLines.length * bodyLineHeight + (infoLines.length - 1) * lineGap : 0;

  const barHeight =
    accentHeight +
    padY +
    headerHeight +
    (infoLines.length > 0 ? sectionGap + totalBodyHeight : 0) +
    padY;
  const barTop = Math.max(0, height - barHeight);

  // Dark semi-transparent bottom overlay bar with subtle gold top rule
  const gradient = ctx.createLinearGradient(0, barTop, 0, height);
  gradient.addColorStop(0, 'rgba(17, 24, 39, 0.72)');
  gradient.addColorStop(1, 'rgba(17, 24, 39, 0.90)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, barTop, width, barHeight);

  ctx.fillStyle = '#C59B48';
  ctx.fillRect(0, barTop, width, accentHeight);

  ctx.textBaseline = 'top';
  const headerTopY = barTop + accentHeight + padY;

  if (headerSameRow) {
    ctx.font = timeFont;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.fillText(timestampText, padX, headerTopY);

    ctx.font = brandFont;
    ctx.fillStyle = '#E9D5FF';
    ctx.textAlign = 'right';
    const brandOffsetY = Math.max(0, Math.round((timeLineHeight - bodyLineHeight) / 2));
    ctx.fillText(brandLabel, width - padX, headerTopY + brandOffsetY);
  } else {
    ctx.font = brandFont;
    ctx.fillStyle = '#E9D5FF';
    ctx.textAlign = 'left';
    ctx.fillText(brandLabel, padX, headerTopY);

    ctx.font = timeFont;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.fillText(timestampText, padX, headerTopY + bodyLineHeight + lineGap);
  }

  if (infoLines.length > 0) {
    ctx.font = bodyFont;
    ctx.fillStyle = '#E5E7EB';
    ctx.textAlign = 'left';
    let y = headerTopY + headerHeight + sectionGap;
    for (const line of infoLines) {
      ctx.fillText(line, padX, y);
      y += bodyLineHeight + lineGap;
    }
  }

  return canvas;
}

async function compressCanvasToTarget(
  source: HTMLImageElement | HTMLVideoElement,
  srcWidth: number,
  srcHeight: number,
  meta: VisitPhotoMetadata,
  originalSize: number,
  originalName?: string
): Promise<ProcessedPhotoResult> {
  const capturedAt = meta.capturedAt || new Date();
  let dimension = MAX_DIMENSION;
  let bestBlob: Blob | null = null;
  let bestQuality = INITIAL_QUALITY;
  let bestWidth = srcWidth;
  let bestHeight = srcHeight;

  for (let pass = 0; pass < 3; pass++) {
    const canvas = drawStampedCanvas(source, srcWidth, srcHeight, dimension, {
      ...meta,
      capturedAt,
    });
    bestWidth = canvas.width;
    bestHeight = canvas.height;

    let quality = INITIAL_QUALITY;
    while (quality >= MIN_QUALITY - 0.001) {
      const clampedQuality = Math.max(MIN_QUALITY, Number(quality.toFixed(2)));
      const blob = await canvasToJpegBlob(canvas, clampedQuality);
      bestBlob = blob;
      bestQuality = clampedQuality;
      if (blob.size <= TARGET_MAX_BYTES) {
        break;
      }
      if (clampedQuality <= MIN_QUALITY) break;
      quality -= QUALITY_STEP;
    }

    if (bestBlob && bestBlob.size <= TARGET_MAX_BYTES) {
      break;
    }
    dimension = Math.round(dimension * 0.8);
  }

  if (!bestBlob) {
    throw new Error('Gagal mengompres foto.');
  }

  const filename = buildOutputFilename(originalName, capturedAt);
  const file = new File([bestBlob], filename, {
    type: 'image/jpeg',
    lastModified: capturedAt.getTime(),
  });

  return {
    file,
    originalSize,
    compressedSize: file.size,
    width: bestWidth,
    height: bestHeight,
    quality: bestQuality,
  };
}

export async function processVisitPhoto(
  input: File | Blob,
  meta: VisitPhotoMetadata = {}
): Promise<ProcessedPhotoResult> {
  const img = await loadImageFromBlob(input);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Dimensi foto tidak valid.');
  }
  const originalName = input instanceof File ? input.name : undefined;
  return compressCanvasToTarget(img, srcWidth, srcHeight, meta, input.size, originalName);
}

export async function captureVideoVisitPhoto(
  video: HTMLVideoElement,
  meta: VisitPhotoMetadata = {}
): Promise<ProcessedPhotoResult> {
  const srcWidth = video.videoWidth;
  const srcHeight = video.videoHeight;
  if (!srcWidth || !srcHeight) {
    throw new Error('Kamera belum siap. Tunggu sebentar lalu coba jepret kembali.');
  }

  // Measure raw unresized capture size for accurate before -> after comparison
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = srcWidth;
  rawCanvas.height = srcHeight;
  const rawCtx = rawCanvas.getContext('2d');
  let rawOriginalSize = srcWidth * srcHeight;
  if (rawCtx) {
    rawCtx.drawImage(video, 0, 0, srcWidth, srcHeight);
    try {
      const rawBlob = await canvasToJpegBlob(rawCanvas, 0.92);
      rawOriginalSize = rawBlob.size;
    } catch {
      rawOriginalSize = srcWidth * srcHeight;
    }
  }

  return compressCanvasToTarget(
    video,
    srcWidth,
    srcHeight,
    { ...meta, capturedAt: meta.capturedAt || new Date() },
    rawOriginalSize
  );
}
