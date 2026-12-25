import type { CoordFormat, GpsQuality, TimezoneCode } from '../types';

export function getGpsQuality(accuracy: number | null): GpsQuality {
  if (accuracy === null || !Number.isFinite(accuracy)) return 'none';
  if (accuracy <= 10) return 'good';
  if (accuracy <= 30) return 'medium';
  return 'poor';
}

export function getGpsQualityMeta(quality: GpsQuality): {
  label: string;
  colorClass: string;
  bgClass: string;
  dotHex: string;
} {
  switch (quality) {
    case 'good':
      return {
        label: 'Akurat',
        colorClass: 'text-emerald-300',
        bgClass: 'bg-emerald-500/20',
        dotHex: '#22C55E',
      };
    case 'medium':
      return {
        label: 'Sedang',
        colorClass: 'text-yellow-300',
        bgClass: 'bg-yellow-500/20',
        dotHex: '#FACC15',
      };
    case 'poor':
      return {
        label: 'Lemah',
        colorClass: 'text-red-300',
        bgClass: 'bg-red-500/20',
        dotHex: '#F87171',
      };
    default:
      return {
        label: 'Mencari',
        colorClass: 'text-zinc-300',
        bgClass: 'bg-zinc-500/20',
        dotHex: '#A1A1AA',
      };
  }
}

export function toDmsString(value: number, isLat: boolean): string {
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  const dir = isLat ? (value < 0 ? 'LS' : 'LU') : value < 0 ? 'BB' : 'BT';
  return `${deg}°${String(min).padStart(2, '0')}'${sec.toFixed(2).padStart(5, '0')}" ${dir}`;
}

export function formatCoordinates(
  lat: number | null,
  lng: number | null,
  format: CoordFormat
): string {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return 'Menunggu sinyal GPS...';
  }
  if (format === 'DD') {
    return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  }
  return `${toDmsString(lat, true)}  ${toDmsString(lng, false)}`;
}

export function getCompassLabel(deg: number | null): string {
  if (deg === null || !Number.isFinite(deg)) return '--';
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
  const idx = Math.round(normalized / 45) % 8;
  return `${Math.round(normalized)}° ${dirs[idx]}`;
}

function getTimezoneIana(tz: TimezoneCode): string {
  switch (tz) {
    case 'WITA':
      return 'Asia/Makassar';
    case 'WIT':
      return 'Asia/Jayapura';
    default:
      return 'Asia/Jakarta';
  }
}

export function formatIndonesianDateTime(date: Date, tz: TimezoneCode): {
  dateText: string;
  timeText: string;
  fullText: string;
} {
  const timeZone = getTimezoneIana(tz);
  const dateFmt = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
  const timeFmt = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone,
  });
  const dateText = dateFmt.format(date);
  const timeText = `${timeFmt.format(date).replace(/\./g, ':')} ${tz}`;
  return { dateText, timeText, fullText: `${dateText} · ${timeText}` };
}

export function buildGeoCamFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `GeoCam_${y}${m}${d}_${hh}${mm}${ss}.jpg`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function haversineDistanceM(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6378137;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<{ address: string; shortLocation: string; source: 'BigDataCloud' | 'Nominatim' }> {
  // 1. Primary: BigDataCloud client reverse geocoding
  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(lng)}&localityLanguage=id`;
    const res = await fetch(bdcUrl, { signal });
    if (res.ok) {
      const data = await res.json();
      const parts: string[] = [];
      const candidates = [
        data.locality,
        data.city,
        data.principalSubdivision,
        data.countryName,
      ];
      for (const c of candidates) {
        if (typeof c === 'string' && c.trim() && !parts.includes(c.trim())) {
          parts.push(c.trim());
        }
      }
      if (data.localityInfo?.administrative && Array.isArray(data.localityInfo.administrative)) {
        const adminNames = data.localityInfo.administrative
          .map((item: { name?: string }) => item?.name)
          .filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0);
        const merged: string[] = [];
        for (const n of adminNames.slice().reverse()) {
          if (!merged.includes(n)) merged.push(n);
        }
        const preferred = merged.slice(0, 4).join(', ');
        const address = preferred || parts.join(', ');
        if (address) {
          return {
            address,
            shortLocation: parts.slice(0, 2).join(', ') || address,
            source: 'BigDataCloud',
          };
        }
      }
      if (parts.length > 0) {
        return {
          address: parts.join(', '),
          shortLocation: parts.slice(0, 2).join(', '),
          source: 'BigDataCloud',
        };
      }
    }
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') throw err;
    // fallback to Nominatim below
  }

  // 2. Fallback: OpenStreetMap Nominatim
  const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
    lat
  )}&lon=${encodeURIComponent(lng)}&accept-language=id&zoom=18`;
  const nomRes = await fetch(nomUrl, {
    signal,
    headers: {
      Accept: 'application/json',
    },
  });
  if (!nomRes.ok) {
    throw new Error('Layanan alamat tidak merespons.');
  }
  const nomData = await nomRes.json();
  const displayName = typeof nomData.display_name === 'string' ? nomData.display_name : '';
  const addr = nomData.address || {};
  const shortParts = [
    addr.village || addr.hamlet || addr.suburb || addr.neighbourhood,
    addr.city_district || addr.county || addr.city || addr.town,
  ].filter(Boolean);
  if (displayName) {
    return {
      address: displayName,
      shortLocation: shortParts.join(', ') || displayName.split(',').slice(0, 2).join(','),
      source: 'Nominatim',
    };
  }
  throw new Error('Alamat tidak ditemukan untuk koordinat ini.');
}
