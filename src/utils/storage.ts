import type { AppSettings, SavedLandPlot } from '../types';

const SETTINGS_KEY = 'mpapcam_settings_v1';
const PLOTS_KEY = 'mpapcam_land_plots_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  template: 'pro',
  position: 'bottom',
  show: {
    map: true,
    address: true,
    coordinates: true,
    datetime: true,
    altitude: true,
    accuracy: true,
    compass: true,
    notes: true,
    logo: true,
    polygon: true,
  },
  coordFormat: 'DMS',
  timezone: 'WIB',
  mapProvider: 'esri',
  mapZoom: 17,
  manualAddress: '',
  useManualAddress: false,
  activityNote: '',
  officerName: '',
  institutionName: '',
  logoDataUrl: null,
  textSize: 'sedang',
  textColor: '#F4F7F6',
  cardOpacity: 0.78,
  aspectRatio: '4:3',
  resolution: 'max',
  jpgQuality: 0.95,
  saveMode: 'auto',
  saveFolderName: 'MpapCam',
  showGrid: true,
  shutterSound: true,
  screenFlash: true,
  activePlotId: null,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      show: {
        ...DEFAULT_SETTINGS.show,
        ...(parsed.show ?? {}),
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedPlots(): SavedLandPlot[] {
  try {
    const raw = localStorage.getItem(PLOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistSavedPlots(plots: SavedLandPlot[]): boolean {
  try {
    localStorage.setItem(PLOTS_KEY, JSON.stringify(plots));
    return true;
  } catch {
    return false;
  }
}
