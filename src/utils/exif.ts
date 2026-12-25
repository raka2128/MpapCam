import * as piexifNs from 'piexifjs';
import type { DmsRational, Rational } from 'piexifjs';
import type { VerifiedExifInfo } from '../types';

const piexif = ((piexifNs as unknown as { default?: typeof piexifNs }).default ??
  piexifNs) as typeof piexifNs;

/**
 * Konversi desimal ke format DMS rasional EXIF.
 * Wajib menggunakan Math.abs() sebelum perhitungan agar koordinat negatif
 * (Lintang Selatan / Bujur Barat di Indonesia) selalu valid menurut standar EXIF.
 */
export function decimalToDmsRational(decimal: number): DmsRational {
  const abs = Math.abs(decimal);
  const degrees = Math.floor(abs);
  const minFloat = (abs - degrees) * 60;
  const minutes = Math.floor(minFloat);
  const secFloat = (minFloat - minutes) * 60;
  const secScale = 10000;
  const seconds = Math.round(secFloat * secScale);
  return [
    [degrees, 1],
    [minutes, 1],
    [seconds, secScale],
  ];
}

function dmsRationalToDecimal(dms: DmsRational, ref: string): number {
  const deg = dms[0][0] / (dms[0][1] || 1);
  const min = dms[1][0] / (dms[1][1] || 1);
  const sec = dms[2][0] / (dms[2][1] || 1);
  let val = deg + min / 60 + sec / 3600;
  if (ref === 'S' || ref === 'W') val = -val;
  return val;
}

function toAsciiSafe(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatExifDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}:${pad(date.getMonth() + 1)}:${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function formatGpsDateStampUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}:${pad(date.getUTCMonth() + 1)}:${pad(date.getUTCDate())}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export interface EmbedExifParams {
  jpegDataUrl: string;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  capturedAt: Date;
  description: string;
}

export function embedAndVerifyExif(params: EmbedExifParams): {
  blob: Blob;
  dataUrl: string;
  verification: VerifiedExifInfo;
} {
  const { jpegDataUrl, latitude, longitude, altitude, capturedAt, description } = params;

  const dateTimeStr = formatExifDateTime(capturedAt);
  const softwareStr = 'MpapCam v1.0 (Iman mpap - Sumedang 2026)';
  const safeDesc = toAsciiSafe(description || 'Dokumentasi MpapCam');

  const zeroth: Record<number, unknown> = {
    [piexif.ImageIFD.Software]: softwareStr,
    [piexif.ImageIFD.DateTime]: dateTimeStr,
    [piexif.ImageIFD.ImageDescription]: safeDesc,
    [piexif.ImageIFD.Orientation]: 1,
  };

  const exif: Record<number, unknown> = {
    [piexif.ExifIFD.DateTimeOriginal]: dateTimeStr,
    [piexif.ExifIFD.DateTimeDigitized]: dateTimeStr,
  };

  const hasCoords =
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);

  const gps: Record<number, unknown> = {};
  if (hasCoords) {
    gps[piexif.GPSIFD.GPSVersionID] = [2, 2, 0, 0];
    gps[piexif.GPSIFD.GPSLatitudeRef] = latitude! < 0 ? 'S' : 'N';
    gps[piexif.GPSIFD.GPSLatitude] = decimalToDmsRational(latitude!);
    gps[piexif.GPSIFD.GPSLongitudeRef] = longitude! < 0 ? 'W' : 'E';
    gps[piexif.GPSIFD.GPSLongitude] = decimalToDmsRational(longitude!);

    const altValue = altitude !== null && Number.isFinite(altitude) ? altitude : 0;
    gps[piexif.GPSIFD.GPSAltitudeRef] = altValue < 0 ? 1 : 0;
    gps[piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(altValue) * 100), 100] as Rational;

    gps[piexif.GPSIFD.GPSTimeStamp] = [
      [capturedAt.getUTCHours(), 1],
      [capturedAt.getUTCMinutes(), 1],
      [capturedAt.getUTCSeconds(), 1],
    ] as DmsRational;
    gps[piexif.GPSIFD.GPSDateStamp] = formatGpsDateStampUtc(capturedAt);
    gps[piexif.GPSIFD.GPSMapDatum] = 'WGS-84';
  }

  try {
    const exifBytes = piexif.dump({
      '0th': zeroth,
      Exif: exif,
      GPS: gps,
    });
    const insertedDataUrl = piexif.insert(exifBytes, jpegDataUrl);
    const verification = verifyExifFromDataUrl(insertedDataUrl);
    const blob = dataUrlToBlob(insertedDataUrl);
    return { blob, dataUrl: insertedDataUrl, verification };
  } catch (err) {
    return {
      blob: dataUrlToBlob(jpegDataUrl),
      dataUrl: jpegDataUrl,
      verification: {
        verified: false,
        reason: err instanceof Error ? err.message : 'Gagal menyematkan EXIF GPS.',
        rawGpsPresent: false,
      },
    };
  }
}

export function verifyExifFromDataUrl(dataUrl: string): VerifiedExifInfo {
  try {
    const loaded = piexif.load(dataUrl);
    const zeroth = loaded['0th'] || {};
    const exif = loaded.Exif || {};
    const gps = loaded.GPS || {};

    const latRaw = gps[piexif.GPSIFD.GPSLatitude] as DmsRational | undefined;
    const latRef = gps[piexif.GPSIFD.GPSLatitudeRef] as string | undefined;
    const lngRaw = gps[piexif.GPSIFD.GPSLongitude] as DmsRational | undefined;
    const lngRef = gps[piexif.GPSIFD.GPSLongitudeRef] as string | undefined;
    const altRaw = gps[piexif.GPSIFD.GPSAltitude] as Rational | undefined;
    const altRef = gps[piexif.GPSIFD.GPSAltitudeRef] as number | undefined;
    const tsRaw = gps[piexif.GPSIFD.GPSTimeStamp] as DmsRational | undefined;
    const dateStamp = gps[piexif.GPSIFD.GPSDateStamp] as string | undefined;
    const mapDatum = gps[piexif.GPSIFD.GPSMapDatum] as string | undefined;

    const rawGpsPresent = Boolean(latRaw && latRef && lngRaw && lngRef);
    const latDec = rawGpsPresent ? dmsRationalToDecimal(latRaw!, latRef!) : null;
    const lngDec = rawGpsPresent ? dmsRationalToDecimal(lngRaw!, lngRef!) : null;
    const altDec = altRaw
      ? (altRaw[0] / (altRaw[1] || 1)) * (altRef === 1 ? -1 : 1)
      : null;

    const tsStr = tsRaw
      ? tsRaw
          .map((part) => String(Math.round(part[0] / (part[1] || 1))).padStart(2, '0'))
          .join(':')
      : undefined;

    const verified =
      rawGpsPresent &&
      latDec !== null &&
      lngDec !== null &&
      Number.isFinite(latDec) &&
      Number.isFinite(lngDec) &&
      mapDatum === 'WGS-84';

    return {
      verified,
      reason: verified
        ? undefined
        : rawGpsPresent
        ? 'Datum GPS tidak sesuai WGS-84.'
        : 'Koordinat GPS tidak tersedia saat pemotretan.',
      latitude: latDec,
      latitudeRef: latRef,
      longitude: lngDec,
      longitudeRef: lngRef,
      altitude: altDec,
      altitudeRef: altRef,
      gpsTimeStamp: tsStr,
      gpsDateStamp: dateStamp,
      gpsMapDatum: mapDatum,
      dateTimeOriginal: exif[piexif.ExifIFD.DateTimeOriginal] as string | undefined,
      dateTimeDigitized: exif[piexif.ExifIFD.DateTimeDigitized] as string | undefined,
      software: zeroth[piexif.ImageIFD.Software] as string | undefined,
      imageDescription: zeroth[piexif.ImageIFD.ImageDescription] as string | undefined,
      rawGpsPresent,
    };
  } catch (err) {
    return {
      verified: false,
      reason: err instanceof Error ? err.message : 'Gagal memverifikasi EXIF via piexif.load.',
      rawGpsPresent: false,
    };
  }
}
