import React, { useEffect, useState } from 'react';
import type { AppOrientation, AppSettings, GpsReading, SavedLandPlot } from '../types';
import {
  formatCoordinates,
  formatIndonesianDateTime,
  getCompassLabel,
  getGpsQualityMeta,
} from '../utils/geo';
import { formatAreaBata, formatAreaHa, formatAreaM2 } from '../utils/polygon';
import { MiniMapCanvas } from './MiniMapCanvas';

interface GeotagOverlayProps {
  settings: AppSettings;
  gps: GpsReading;
  addressText: string;
  compassDeg: number | null;
  activePlot: SavedLandPlot | null;
  orientation?: AppOrientation;
}

const GeotagOverlayInner: React.FC<GeotagOverlayProps> = ({
  settings,
  gps,
  addressText,
  compassDeg,
  activePlot,
  orientation = 'portrait',
}) => {
  // Keep 1-second clock tick localized here so the camera <video> tree never re-renders
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isLandscape = orientation === 'landscape';
  const coordsStr = formatCoordinates(gps.latitude, gps.longitude, settings.coordFormat);
  const dt = formatIndonesianDateTime(now, settings.timezone);
  const altStr = gps.altitude !== null ? `${gps.altitude.toFixed(1)} mdpl` : '-- mdpl';
  const accStr = gps.accuracy !== null ? `±${Math.round(gps.accuracy)} m` : '-- m';
  const qualityMeta = getGpsQualityMeta(gps.quality);
  const compassStr = getCompassLabel(compassDeg);

  const displayAddress =
    settings.useManualAddress && settings.manualAddress.trim()
      ? settings.manualAddress.trim()
      : addressText || 'Mengambil alamat lokasi...';

  const plotToShow =
    settings.show.polygon && activePlot && activePlot.points.length >= 2 ? activePlot : null;

  const sizeClasses = isLandscape
    ? { title: 'text-[11px]', meta: 'text-[9px]', map: 54 }
    : settings.textSize === 'kecil'
    ? { title: 'text-[11px]', meta: 'text-[9px]', map: 64 }
    : settings.textSize === 'besar'
    ? { title: 'text-[14px]', meta: 'text-[11px]', map: 82 }
    : { title: 'text-[12.5px]', meta: 'text-[10px]', map: 74 };

  const noteParts = [
    settings.institutionName.trim(),
    settings.activityNote.trim(),
    settings.officerName.trim() ? `Petugas: ${settings.officerName.trim()}` : '',
  ].filter(Boolean);

  const bgStyle = {
    backgroundColor: `rgba(9, 11, 14, ${Math.max(0.45, settings.cardOpacity)})`,
  };
  const textStyle = { color: settings.textColor || '#F4F7F6' };

  const posClass = settings.position === 'top' ? 'top-2.5' : 'bottom-2.5';

  return (
    <div
      className={`pointer-events-none absolute z-10 ${posClass} ${
        isLandscape ? 'left-3 right-7 max-w-[78%]' : 'left-3 right-6'
      }`}
    >
      {/* Logo di sudut berlawanan bila diunggah */}
      {settings.show.logo && settings.logoDataUrl && (
        <div className="mb-1.5 flex justify-end">
          <img
            src={settings.logoDataUrl}
            alt="Logo Instansi"
            className="h-9 max-w-[96px] object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
          />
        </div>
      )}

      {settings.template === 'minimalis' ? (
        <div
          style={bgStyle}
          className="rounded-xl border border-white/15 px-3 py-2 shadow-lg"
        >
          <div className="flex gap-2.5">
            <div className="w-[3px] shrink-0 rounded-full bg-emerald-400" />
            <div className="min-w-0 flex-1 space-y-0.5">
              {settings.show.address && (
                <p
                  style={textStyle}
                  className={`${sizeClasses.title} font-semibold leading-tight line-clamp-2`}
                >
                  {displayAddress}
                </p>
              )}
              {settings.show.coordinates && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-zinc-200/90 truncate`}>
                  {coordsStr}
                </p>
              )}
              {settings.show.datetime && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-zinc-300/85 truncate`}>
                  {dt.fullText}
                </p>
              )}
              {(settings.show.altitude || settings.show.accuracy || settings.show.compass) && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-zinc-300/80 truncate`}>
                  {[
                    settings.show.altitude ? `Elev ${altStr}` : '',
                    settings.show.accuracy ? `Akurasi ${accStr} (${qualityMeta.label})` : '',
                    settings.show.compass ? compassStr : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {plotToShow && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-emerald-300 truncate`}>
                  Bidang {plotToShow.name}: {formatAreaM2(plotToShow.metrics.areaM2)} /{' '}
                  {formatAreaBata(plotToShow.metrics.areaBata)}
                </p>
              )}
              {settings.show.notes && noteParts.length > 0 && (
                <p className={`${sizeClasses.meta} text-zinc-200/85 truncate`}>
                  {noteParts.join(' · ')}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div
          style={bgStyle}
          className={`overflow-hidden rounded-2xl border border-white/15 shadow-xl ${
            settings.template === 'pro' ? 'pt-0.5' : ''
          }`}
        >
          {settings.template === 'pro' && (
            <div className="h-[2.5px] w-full bg-gradient-to-r from-emerald-400 via-emerald-300 to-emerald-500/40" />
          )}
          <div className="flex items-center gap-2.5 p-2.5">
            {settings.show.map && (
              <MiniMapCanvas
                lat={gps.latitude}
                lng={gps.longitude}
                provider={settings.mapProvider}
                zoom={settings.mapZoom}
                polygon={plotToShow}
                sizePx={settings.template === 'compact' ? 60 : sizeClasses.map}
              />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              {settings.template === 'pro' && (
                <div className="flex items-center gap-1.5 text-[9.5px] font-mono-tabular font-semibold text-emerald-300">
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: qualityMeta.dotHex }}
                  />
                  <span>MpapCam</span>
                  <span className="text-white/30">·</span>
                  <span className={qualityMeta.colorClass}>{qualityMeta.label}</span>
                </div>
              )}
              {settings.show.address && (
                <p
                  style={textStyle}
                  className={`${sizeClasses.title} font-bold leading-snug ${
                    settings.template === 'compact' ? 'line-clamp-1' : 'line-clamp-2'
                  }`}
                >
                  {displayAddress}
                </p>
              )}
              {settings.show.coordinates && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-zinc-100/90 truncate`}>
                  {coordsStr}
                </p>
              )}
              {settings.show.datetime && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-zinc-300/90 truncate`}>
                  {dt.fullText}
                </p>
              )}
              {(settings.show.altitude || settings.show.accuracy || settings.show.compass) && (
                <p className={`${sizeClasses.meta} font-mono-tabular text-zinc-300/80 truncate`}>
                  {[
                    settings.show.altitude ? `Elev ${altStr}` : '',
                    settings.show.accuracy ? accStr : '',
                    settings.show.compass ? compassStr : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {plotToShow && (
                <p className={`${sizeClasses.meta} font-mono-tabular font-medium text-emerald-300 truncate`}>
                  {plotToShow.name}: {formatAreaM2(plotToShow.metrics.areaM2)} ·{' '}
                  {formatAreaBata(plotToShow.metrics.areaBata)} ·{' '}
                  {formatAreaHa(plotToShow.metrics.areaHectares)}
                </p>
              )}
              {settings.show.notes && noteParts.length > 0 && (
                <p className={`${sizeClasses.meta} text-zinc-200/85 truncate`}>
                  {noteParts.join(' · ')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const GeotagOverlay = React.memo(GeotagOverlayInner);
