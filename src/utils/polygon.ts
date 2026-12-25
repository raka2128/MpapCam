import type { LandMetrics, LandPoint, SavedLandPlot } from '../types';
import { haversineDistanceM } from './geo';

export const BATA_SQ_METERS = 14; // 1 bata / tumbak = 14 m² (standar Sumedang / Jawa Barat)
const EARTH_RADIUS_M = 6378137;

export function calculatePolygonMetrics(points: LandPoint[], closed = true): LandMetrics {
  if (points.length === 0) {
    return {
      areaM2: 0,
      areaHectares: 0,
      areaBata: 0,
      perimeterM: 0,
      centroid: null,
      bounds: null,
    };
  }

  let minLat = points[0].lat;
  let maxLat = points[0].lat;
  let minLng = points[0].lng;
  let maxLng = points[0].lng;
  let sumLat = 0;
  let sumLng = 0;

  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    sumLat += p.lat;
    sumLng += p.lng;
  }

  // Perimeter
  let perimeterM = 0;
  for (let i = 0; i < points.length - 1; i++) {
    perimeterM += haversineDistanceM(
      points[i].lat,
      points[i].lng,
      points[i + 1].lat,
      points[i + 1].lng
    );
  }
  if (closed && points.length >= 3) {
    perimeterM += haversineDistanceM(
      points[points.length - 1].lat,
      points[points.length - 1].lng,
      points[0].lat,
      points[0].lng
    );
  }

  // Spherical excess geodesic polygon area (accurate across small & large plots)
  let areaM2 = 0;
  if (points.length >= 3) {
    const toRad = (d: number) => (d * Math.PI) / 180;
    let total = 0;
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      total +=
        (toRad(p2.lng) - toRad(p1.lng)) *
        (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
    }
    areaM2 = Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
  }

  return {
    areaM2,
    areaHectares: areaM2 / 10000,
    areaBata: areaM2 / BATA_SQ_METERS,
    perimeterM,
    centroid: { lat: sumLat / points.length, lng: sumLng / points.length },
    bounds: { minLat, maxLat, minLng, maxLng },
  };
}

export function formatAreaM2(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0,0 m²';
  if (value >= 1000) {
    return `${value.toLocaleString('id-ID', { maximumFractionDigits: 1 })} m²`;
  }
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m²`;
}

export function formatAreaHa(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0,0000 ha';
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  })} ha`;
}

export function formatAreaBata(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0,0 bata';
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  })} bata`;
}

export function formatPerimeter(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters >= 1000) {
    return `${(meters / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`;
  }
  return `${meters.toLocaleString('id-ID', { maximumFractionDigits: 1 })} m`;
}

export function buildPlotGeoJson(plot: SavedLandPlot): string {
  const ring = plot.points.map((p) => [p.lng, p.lat, ...(p.alt !== null ? [p.alt] : [])]);
  if (plot.points.length >= 3 && plot.closed) {
    const first = plot.points[0];
    ring.push([first.lng, first.lat, ...(first.alt !== null ? [first.alt] : [])]);
  }

  const featureCollection = {
    type: 'FeatureCollection',
    generator: 'MpapCam v1.0 - Iman (mpap) Sumedang 2026',
    features: [
      {
        type: 'Feature',
        properties: {
          id: plot.id,
          nama_bidang: plot.name,
          catatan: plot.note,
          jumlah_titik: plot.points.length,
          tertutup: plot.closed,
          luas_m2: Number(plot.metrics.areaM2.toFixed(2)),
          luas_hektar: Number(plot.metrics.areaHectares.toFixed(6)),
          luas_bata_tumbak: Number(plot.metrics.areaBata.toFixed(2)),
          konversi_1_bata_m2: BATA_SQ_METERS,
          keliling_m: Number(plot.metrics.perimeterM.toFixed(2)),
          sumber_peta: plot.mapProvider === 'esri' ? 'Esri Satellite' : 'OpenStreetMap',
          dibuat_pada: new Date(plot.createdAt).toISOString(),
        },
        geometry: {
          type: plot.closed && plot.points.length >= 3 ? 'Polygon' : 'LineString',
          coordinates: plot.closed && plot.points.length >= 3 ? [ring] : ring,
        },
      },
      ...plot.points.map((p, idx) => ({
        type: 'Feature',
        properties: {
          titik: `P${idx + 1}`,
          peran:
            idx === 0
              ? 'Titik Awal'
              : idx === plot.points.length - 1 && plot.closed
              ? 'Titik Akhir'
              : 'Titik Sudut',
          akurasi_m: p.accuracy !== null ? Number(p.accuracy.toFixed(1)) : null,
          altitude_m: p.alt !== null ? Number(p.alt.toFixed(1)) : null,
          waktu: new Date(p.timestamp).toISOString(),
        },
        geometry: {
          type: 'Point',
          coordinates: [p.lng, p.lat, ...(p.alt !== null ? [p.alt] : [])],
        },
      })),
    ],
  };

  return JSON.stringify(featureCollection, null, 2);
}
