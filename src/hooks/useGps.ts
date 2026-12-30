import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeocodeResult, GpsReading } from '../types';
import { getGpsQuality, haversineDistanceM, reverseGeocode } from '../utils/geo';

const INITIAL_GPS: GpsReading = {
  latitude: null,
  longitude: null,
  altitude: null,
  accuracy: null,
  speed: null,
  heading: null,
  timestamp: null,
  quality: 'none',
  error: null,
  permissionDenied: false,
  isWatching: false,
};

const INITIAL_GEOCODE: GeocodeResult = {
  address: '',
  shortLocation: '',
  source: null,
  isLoading: false,
  error: null,
  lastUpdated: null,
};

export function useGps() {
  const [gps, setGps] = useState<GpsReading>(INITIAL_GPS);
  const [geocode, setGeocode] = useState<GeocodeResult>(INITIAL_GEOCODE);
  const [compassDeg, setCompassDeg] = useState<number | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastGeoCoordRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const geoAbortRef = useRef<AbortController | null>(null);

  const runReverseGeocode = useCallback(async (lat: number, lng: number, force = false) => {
    const prev = lastGeoCoordRef.current;
    if (!force && prev) {
      const moved = haversineDistanceM(prev.lat, prev.lng, lat, lng);
      const elapsed = Date.now() - prev.time;
      if (moved < 25 && elapsed < 45000) return;
    }

    if (geoAbortRef.current) {
      geoAbortRef.current.abort();
    }
    const controller = new AbortController();
    geoAbortRef.current = controller;

    setGeocode((old) => ({ ...old, isLoading: true, error: null }));
    try {
      const result = await reverseGeocode(lat, lng, controller.signal);
      lastGeoCoordRef.current = { lat, lng, time: Date.now() };
      setGeocode({
        address: result.address,
        shortLocation: result.shortLocation,
        source: result.source,
        isLoading: false,
        error: null,
        lastUpdated: Date.now(),
      });
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
      setGeocode((old) => ({
        ...old,
        isLoading: false,
        error: err instanceof Error ? err.message : 'Gagal memuat alamat otomatis.',
      }));
    }
  }, []);

  const handlePosition = useCallback(
    (pos: GeolocationPosition, forceGeocode = false) => {
      const { latitude, longitude, altitude, accuracy, speed, heading } = pos.coords;
      setGps({
        latitude,
        longitude,
        altitude: altitude !== null && Number.isFinite(altitude) ? altitude : null,
        accuracy: accuracy !== null && Number.isFinite(accuracy) ? accuracy : null,
        speed: speed !== null && Number.isFinite(speed) ? speed : null,
        heading: heading !== null && Number.isFinite(heading) ? heading : null,
        timestamp: pos.timestamp,
        quality: getGpsQuality(accuracy),
        error: null,
        permissionDenied: false,
        isWatching: true,
      });
      if (heading !== null && Number.isFinite(heading)) {
        setCompassDeg((prev) => (prev === null ? heading : prev));
      }
      runReverseGeocode(latitude, longitude, forceGeocode);
    },
    [runReverseGeocode]
  );

  const handleError = useCallback((err: GeolocationPositionError) => {
    const denied = err.code === err.PERMISSION_DENIED;
    let msg = 'Gagal mendapatkan sinyal GPS.';
    if (err.code === err.PERMISSION_DENIED) {
      msg = 'Izin lokasi ditolak. Aktifkan izin GPS pada browser Anda.';
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      msg = 'Sinyal GPS belum tersedia. Pindah ke area terbuka.';
    } else if (err.code === err.TIMEOUT) {
      msg = 'Permintaan lokasi habis waktu. Coba segarkan lokasi.';
    }
    setGps((old) => ({
      ...old,
      error: msg,
      permissionDenied: denied,
      isWatching: false,
    }));
  }, []);

  const startWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps((old) => ({
        ...old,
        error: 'Perangkat ini tidak mendukung GPS (Geolocation API).',
        isWatching: false,
      }));
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setGps((old) => ({ ...old, isWatching: true, error: null }));

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => handlePosition(pos, false),
      handleError,
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      }
    );
  }, [handleError, handlePosition]);

  const refreshLocation = useCallback((): Promise<GpsReading | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        handleError({
          code: 2,
          message: 'Unavailable',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        } as GeolocationPositionError);
        resolve(null);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          handlePosition(pos, true);
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            altitude: pos.coords.altitude,
            accuracy: pos.coords.accuracy,
            speed: pos.coords.speed,
            heading: pos.coords.heading,
            timestamp: pos.timestamp,
            quality: getGpsQuality(pos.coords.accuracy),
            error: null,
            permissionDenied: false,
            isWatching: true,
          });
        },
        (err) => {
          handleError(err);
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 12000,
        }
      );
      startWatch();
    });
  }, [handleError, handlePosition, startWatch]);

  useEffect(() => {
    startWatch();
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (geoAbortRef.current) {
        geoAbortRef.current.abort();
      }
    };
  }, [startWatch]);

  // Device compass listener (throttled to avoid 60Hz re-render lag over camera feed)
  useEffect(() => {
    let lastUpdate = 0;
    let lastHeading: number | null = null;
    const onOrientation = (ev: DeviceOrientationEvent) => {
      const now = performance.now();
      if (now - lastUpdate < 350) return;

      const webkitHeading = (ev as unknown as { webkitCompassHeading?: number })
        .webkitCompassHeading;
      let nextHeading: number | null = null;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        nextHeading = webkitHeading;
      } else if (ev.alpha !== null && Number.isFinite(ev.alpha)) {
        nextHeading = (360 - ev.alpha) % 360;
      }
      if (nextHeading === null) return;
      if (lastHeading !== null) {
        const diff = Math.abs(((nextHeading - lastHeading + 540) % 360) - 180);
        if (diff < 2) return;
      }
      lastUpdate = now;
      lastHeading = nextHeading;
      setCompassDeg(nextHeading);
    };
    window.addEventListener('deviceorientationabsolute', onOrientation as EventListener, true);
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener(
        'deviceorientationabsolute',
        onOrientation as EventListener,
        true
      );
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, []);

  const requestCompassPermission = useCallback(async () => {
    const doe = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof doe?.requestPermission === 'function') {
      try {
        await doe.requestPermission();
      } catch {
        // Ignore denied compass permission
      }
    }
  }, []);

  return {
    gps,
    geocode,
    compassDeg,
    refreshLocation,
    retryWatch: startWatch,
    requestCompassPermission,
  };
}
