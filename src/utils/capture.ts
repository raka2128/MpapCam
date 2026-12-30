import type {
  AppOrientation,
  AppSettings,
  AspectRatioMode,
  GalleryPhoto,
  GpsReading,
  SavedLandPlot,
} from '../types';
import { embedAndVerifyExif } from './exif';
import {
  buildGeoCamFileName,
  formatCoordinates,
  formatIndonesianDateTime,
  getCompassLabel,
  getGpsQualityMeta,
} from './geo';
import { renderMiniMapCanvas } from './mapCanvas';
import { formatAreaBata, formatAreaHa, formatAreaM2 } from './polygon';

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    let last = current;
    if (ctx.measureText(last).width > maxWidth) {
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      last = `${last}…`;
    }
    lines.push(last);
  }
  return lines;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(9,11,14,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function computeCropRect(
  srcW: number,
  srcH: number,
  aspectRatio: AspectRatioMode,
  digitalZoom: number,
  viewportRatio: number,
  orientation: AppOrientation
): { sx: number; sy: number; sw: number; sh: number; outW: number; outH: number } {
  const isLandscape = orientation === 'landscape';
  let targetRatio = srcW / srcH;
  if (aspectRatio === '4:3') {
    targetRatio = isLandscape ? 4 / 3 : 3 / 4;
  } else if (aspectRatio === '16:9') {
    targetRatio = isLandscape ? 16 / 9 : 9 / 16;
  } else if (aspectRatio === '1:1') {
    targetRatio = 1;
  } else {
    targetRatio = viewportRatio > 0 ? viewportRatio : srcW / srcH;
  }

  let sw = srcW;
  let sh = srcH;
  const srcRatio = srcW / srcH;

  if (srcRatio > targetRatio) {
    sw = srcH * targetRatio;
  } else {
    sh = srcW / targetRatio;
  }

  const z = Math.max(1, digitalZoom);
  sw /= z;
  sh /= z;

  const sx = (srcW - sw) / 2;
  const sy = (srcH - sh) / 2;

  // Keep output resolution sharp at camera native proportion
  const outW = Math.round(Math.max(sw, 640));
  const outH = Math.round(outW / targetRatio);

  return { sx, sy, sw, sh, outW, outH };
}

export interface CapturePhotoInput {
  video: HTMLVideoElement;
  settings: AppSettings;
  gps: GpsReading;
  addressText: string;
  compassDeg: number | null;
  digitalZoom: number;
  viewportRatio: number;
  orientation: AppOrientation;
  activePlot: SavedLandPlot | null;
  capturedAt?: Date;
}

export async function captureAndCompositePhoto(
  input: CapturePhotoInput
): Promise<GalleryPhoto> {
  const {
    video,
    settings,
    gps,
    addressText,
    compassDeg,
    digitalZoom,
    viewportRatio,
    orientation,
    activePlot,
  } = input;
  const now = input.capturedAt ?? new Date();

  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  if (!srcW || !srcH) {
    throw new Error('Kamera belum siap. Tunggu beberapa saat lalu coba lagi.');
  }

  const crop = computeCropRect(
    srcW,
    srcH,
    settings.aspectRatio,
    digitalZoom,
    viewportRatio,
    orientation
  );

  // Respect user resolution cap while preserving native detail on 'max'
  let scaleCap = 1;
  const longest = Math.max(crop.outW, crop.outH);
  if (settings.resolution === '720p' && longest > 1280) {
    scaleCap = 1280 / longest;
  } else if (settings.resolution === '1080p' && longest > 1920) {
    scaleCap = 1920 / longest;
  } else if (settings.resolution === 'max' && longest > 3200) {
    scaleCap = 3200 / longest;
  }

  const outW = Math.max(480, Math.round(crop.outW * scaleCap));
  const outH = Math.max(480, Math.round(crop.outH * scaleCap));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas pemrosesan foto tidak tersedia.');

  // Draw raw unmirrored camera frame immediately so shutter feels instant
  ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, outW, outH);

  // Yield one frame so shutter flash/haptic renders smoothly before encoding
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  // Prepare dynamic overlay data
  const coordsStr = formatCoordinates(gps.latitude, gps.longitude, settings.coordFormat);
  const dt = formatIndonesianDateTime(now, settings.timezone);
  const altStr = gps.altitude !== null ? `${gps.altitude.toFixed(1)} mdpl` : '-- mdpl';
  const accStr = gps.accuracy !== null ? `±${Math.round(gps.accuracy)} m` : '-- m';
  const qualityMeta = getGpsQualityMeta(gps.quality);
  const compassStr = getCompassLabel(compassDeg);
  const displayAddress = settings.useManualAddress && settings.manualAddress.trim()
    ? settings.manualAddress.trim()
    : addressText || 'Lokasi belum tersedia';

  const plotToShow = settings.show.polygon && activePlot && activePlot.points.length >= 2
    ? activePlot
    : null;

  // Render crisp offscreen mini-map if enabled (fast timeout so capture never stalls)
  let miniMapCanvas: HTMLCanvasElement | null = null;
  const sizeBase = Math.min(outW, outH);
  const unit = sizeBase / 720;
  const pad = Math.round(20 * unit);

  if (settings.show.map && settings.template !== 'minimalis') {
    const mapPx = Math.round(
      (settings.template === 'compact' ? 112 : 148) * unit
    );
    miniMapCanvas = document.createElement('canvas');
    miniMapCanvas.width = Math.max(160, mapPx * 2);
    miniMapCanvas.height = Math.max(160, mapPx * 2);
    await renderMiniMapCanvas(miniMapCanvas, {
      lat: gps.latitude,
      lng: gps.longitude,
      provider: settings.mapProvider,
      zoom: settings.mapZoom,
      heading: compassDeg,
      polygon: plotToShow,
      timeoutMs: 1200,
    });
  }

  let logoImg: HTMLImageElement | null = null;
  if (settings.show.logo && settings.logoDataUrl) {
    logoImg = await loadImageElement(settings.logoDataUrl);
  }

  // Font sizing based on user preference
  const fontScale =
    settings.textSize === 'kecil' ? 0.88 : settings.textSize === 'besar' ? 1.15 : 1.0;

  const isLandscapeOut = orientation === 'landscape';
  const cardMargin = Math.round((isLandscapeOut ? 22 : 18) * unit);
  const rightMargin = Math.round((isLandscapeOut ? 34 : 30) * unit);
  const cardWidth = outW - cardMargin - rightMargin;
  const textCol = settings.textColor || '#F4F7F6';
  const mutedCol = 'rgba(226, 232, 230, 0.78)';
  const mintAccent = '#34D399';
  const cardBg = hexToRgba('#090B0E', Math.max(0.25, Math.min(0.95, settings.cardOpacity)));

  const drawVerticalEdgeWatermark = () => {
    const wmSize = Math.max(11, Math.round(13 * unit));
    ctx.save();
    const wx = outW - Math.max(14, Math.round(16 * unit));
    const wy = Math.round(outH * 0.5);
    ctx.translate(wx, wy);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `700 ${wmSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = Math.max(3, 5 * unit);
    ctx.fillStyle = 'rgba(244, 247, 246, 0.5)';
    const spaced = 'MpapCam'.split('').join('\u200A');
    ctx.fillText(spaced, 0, 0);
    ctx.restore();
  };

  const drawLogoCorner = () => {
    if (!logoImg) return;
    const maxLogo = Math.round(62 * unit);
    const ratio = logoImg.width / (logoImg.height || 1);
    let lw = maxLogo;
    let lh = maxLogo;
    if (ratio > 1) lh = maxLogo / ratio;
    else lw = maxLogo * ratio;
    const lx = outW - rightMargin - lw;
    const ly = settings.position === 'top' ? outH - cardMargin - lh : cardMargin;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 10 * unit;
    ctx.drawImage(logoImg, lx, ly, lw, lh);
    ctx.restore();
  };

  if (settings.template === 'minimalis') {
    const titleSize = Math.round(18 * unit * fontScale);
    const bodySize = Math.round(14 * unit * fontScale);
    const lineH = Math.round(bodySize * 1.38);

    const lines: string[] = [];
    if (settings.show.address) {
      ctx.font = `600 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
      lines.push(...wrapTextLines(ctx, displayAddress, cardWidth - pad * 2, 2));
    }
    const metaRows: string[] = [];
    if (settings.show.coordinates) metaRows.push(coordsStr);
    if (settings.show.datetime) metaRows.push(dt.fullText);
    const extras: string[] = [];
    if (settings.show.altitude) extras.push(`Elev ${altStr}`);
    if (settings.show.accuracy) extras.push(`Akurasi ${accStr} (${qualityMeta.label})`);
    if (settings.show.compass) extras.push(`Arah ${compassStr}`);
    if (extras.length > 0) metaRows.push(extras.join(' · '));
    if (plotToShow) {
      metaRows.push(
        `Bidang ${plotToShow.name}: ${formatAreaM2(plotToShow.metrics.areaM2)} / ${formatAreaBata(
          plotToShow.metrics.areaBata
        )}`
      );
    }
    if (settings.show.notes && (settings.activityNote.trim() || settings.officerName.trim())) {
      const noteBits = [settings.activityNote.trim(), settings.officerName.trim()].filter(Boolean);
      metaRows.push(noteBits.join(' — '));
    }

    const totalH =
      pad * 1.3 +
      lines.length * Math.round(titleSize * 1.3) +
      metaRows.length * lineH +
      Math.round(8 * unit);

    const cardY =
      settings.position === 'top' ? cardMargin : outH - cardMargin - totalH;

    // Subtle linear scrim
    ctx.save();
    drawRoundedRect(ctx, cardMargin, cardY, cardWidth, totalH, Math.round(14 * unit));
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = Math.max(1, unit);
    ctx.stroke();

    // Accent bar
    ctx.fillStyle = mintAccent;
    drawRoundedRect(
      ctx,
      cardMargin + pad * 0.65,
      cardY + pad * 0.65,
      Math.max(3, Math.round(3.5 * unit)),
      totalH - pad * 1.3,
      2
    );
    ctx.fill();

    let cy = cardY + pad * 0.65;
    const textX = cardMargin + pad * 1.25;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    if (lines.length > 0) {
      ctx.font = `600 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = textCol;
      for (const ln of lines) {
        ctx.fillText(ln, textX, cy);
        cy += Math.round(titleSize * 1.3);
      }
      cy += Math.round(4 * unit);
    }

    ctx.font = `500 ${bodySize}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = mutedCol;
    for (const row of metaRows) {
      ctx.fillText(row, textX, cy);
      cy += lineH;
    }
    ctx.restore();
    drawLogoCorner();
  } else {
    // Pro or Compact template
    const isCompact = settings.template === 'compact';
    const mapSize = miniMapCanvas
      ? Math.round((isCompact ? (isLandscapeOut ? 88 : 104) : isLandscapeOut ? 116 : 136) * unit)
      : 0;
    const innerGap = Math.round((isCompact ? 12 : 16) * unit);
    const innerPad = Math.round((isCompact ? 12 : 16) * unit);
    const textX = cardMargin + innerPad + (mapSize ? mapSize + innerGap : 0);
    const availW = cardWidth - innerPad * 2 - (mapSize ? mapSize + innerGap : 0);

    const headSize = Math.round((isCompact ? 13 : 16) * unit * fontScale);
    const subSize = Math.round((isCompact ? 11.5 : 13.5) * unit * fontScale);
    const monoSize = Math.round((isCompact ? 11 : 12.5) * unit * fontScale);

    ctx.font = `700 ${headSize}px "Plus Jakarta Sans", sans-serif`;
    const addrLines = settings.show.address
      ? wrapTextLines(ctx, displayAddress, availW, isCompact ? 1 : 2)
      : [];

    const infoLines: { text: string; mono: boolean; accent?: boolean }[] = [];
    if (settings.show.coordinates) {
      infoLines.push({ text: coordsStr, mono: true });
    }
    if (settings.show.datetime) {
      infoLines.push({ text: dt.fullText, mono: true });
    }
    const telemetry: string[] = [];
    if (settings.show.altitude) telemetry.push(`Elev ${altStr}`);
    if (settings.show.accuracy) telemetry.push(`${accStr} · ${qualityMeta.label}`);
    if (settings.show.compass) telemetry.push(compassStr);
    if (telemetry.length > 0) {
      infoLines.push({ text: telemetry.join('  |  '), mono: true });
    }
    if (plotToShow) {
      infoLines.push({
        text: `Bidang: ${plotToShow.name} (${formatAreaM2(plotToShow.metrics.areaM2)} · ${formatAreaBata(
          plotToShow.metrics.areaBata
        )} · ${formatAreaHa(plotToShow.metrics.areaHectares)})`,
        mono: true,
        accent: true,
      });
    }
    if (settings.show.notes && (settings.activityNote.trim() || settings.officerName.trim() || settings.institutionName.trim())) {
      const n = [
        settings.institutionName.trim(),
        settings.activityNote.trim(),
        settings.officerName.trim() ? `Petugas: ${settings.officerName.trim()}` : '',
      ].filter(Boolean);
      infoLines.push({ text: n.join(' · '), mono: false });
    }

    const headBlockH = addrLines.length * Math.round(headSize * 1.28);
    const infoBlockH = infoLines.length * Math.round(subSize * 1.42);
    const topLabelH = isCompact ? 0 : Math.round(20 * unit);
    const textTotalH = topLabelH + headBlockH + Math.round(4 * unit) + infoBlockH;
    const contentH = Math.max(mapSize, textTotalH);
    const cardH = contentH + innerPad * 2;
    const cardY =
      settings.position === 'top' ? cardMargin : outH - cardMargin - cardH;

    ctx.save();
    drawRoundedRect(ctx, cardMargin, cardY, cardWidth, cardH, Math.round(16 * unit));
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(1, unit);
    ctx.stroke();

    // Top mint stripe for Pro
    if (!isCompact) {
      ctx.save();
      drawRoundedRect(ctx, cardMargin, cardY, cardWidth, cardH, Math.round(16 * unit));
      ctx.clip();
      ctx.fillStyle = mintAccent;
      ctx.fillRect(cardMargin, cardY, cardWidth, Math.max(3, Math.round(3.5 * unit)));
      ctx.restore();
    }

    // Mini-map rounded tile
    if (miniMapCanvas && mapSize > 0) {
      const mapY = cardY + (cardH - mapSize) / 2;
      ctx.save();
      drawRoundedRect(ctx, cardMargin + innerPad, mapY, mapSize, mapSize, Math.round(10 * unit));
      ctx.clip();
      ctx.drawImage(miniMapCanvas, cardMargin + innerPad, mapY, mapSize, mapSize);
      ctx.restore();
      drawRoundedRect(ctx, cardMargin + innerPad, mapY, mapSize, mapSize, Math.round(10 * unit));
      ctx.strokeStyle = 'rgba(110,231,183,0.45)';
      ctx.lineWidth = Math.max(1, 1.4 * unit);
      ctx.stroke();
    }

    let cy = cardY + innerPad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    if (!isCompact) {
      // Quality indicator label
      ctx.fillStyle = qualityMeta.dotHex;
      ctx.beginPath();
      ctx.arc(textX + Math.round(4 * unit), cy + Math.round(7 * unit), Math.round(4 * unit), 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `700 ${Math.round(11 * unit)}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = mintAccent;
      ctx.fillText('MpapCam · GPS Terverifikasi', textX + Math.round(13 * unit), cy);
      cy += topLabelH;
    }

    if (addrLines.length > 0) {
      ctx.font = `700 ${headSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = textCol;
      for (const line of addrLines) {
        ctx.fillText(line, textX, cy);
        cy += Math.round(headSize * 1.28);
      }
      cy += Math.round(4 * unit);
    }

    for (const row of infoLines) {
      ctx.font = row.mono
        ? `500 ${monoSize}px "IBM Plex Mono", monospace`
        : `500 ${subSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = row.accent ? '#6EE7B7' : mutedCol;
      const truncated = wrapTextLines(ctx, row.text, availW, 1)[0] || row.text;
      ctx.fillText(truncated, textX, cy);
      cy += Math.round(subSize * 1.42);
    }

    ctx.restore();
    drawLogoCorner();
  }

  // Draw vertical bold 50% transparent 'MpapCam' watermark along the right edge
  drawVerticalEdgeWatermark();

  // Export JPEG with chosen quality
  const jpegDataUrl = canvas.toDataURL('image/jpeg', settings.jpgQuality);

  const descParts = [
    displayAddress,
    coordsStr,
    settings.activityNote.trim(),
    plotToShow ? `Bidang ${plotToShow.name} ${formatAreaM2(plotToShow.metrics.areaM2)}` : '',
    'MpapCam v1.0 Iman (mpap) Sumedang 2026',
  ].filter(Boolean);

  // Embed real EXIF GPS + verify immediately using piexif.load
  const { blob, verification } = embedAndVerifyExif({
    jpegDataUrl,
    latitude: gps.latitude,
    longitude: gps.longitude,
    altitude: gps.altitude,
    capturedAt: now,
    description: descParts.join(' | '),
  });

  // Create lightweight gallery thumbnail
  const thumbCanvas = document.createElement('canvas');
  const thumbLongest = 280;
  const thumbScale = thumbLongest / Math.max(outW, outH);
  thumbCanvas.width = Math.max(80, Math.round(outW * thumbScale));
  thumbCanvas.height = Math.max(80, Math.round(outH * thumbScale));
  const tctx = thumbCanvas.getContext('2d');
  if (tctx) {
    tctx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
  }
  const thumbnailUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
  const objectUrl = URL.createObjectURL(blob);

  return {
    id: `${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    fileName: buildGeoCamFileName(now),
    blob,
    objectUrl,
    thumbnailUrl,
    width: outW,
    height: outH,
    fileSize: blob.size,
    capturedAt: now.getTime(),
    saveStatus: 'pending',
    addressSnapshot: displayAddress,
    coordsSnapshot: coordsStr,
    plotSnapshot: plotToShow
      ? {
          name: plotToShow.name,
          areaM2: plotToShow.metrics.areaM2,
          areaBata: plotToShow.metrics.areaBata,
          areaHectares: plotToShow.metrics.areaHectares,
        }
      : null,
    exif: verification,
  };
}
