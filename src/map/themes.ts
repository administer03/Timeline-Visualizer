import type { StyleSpecification } from 'maplibre-gl';
import type { FilmStyleId, MapMode, TransportMode } from '../data/types';

export interface FilmTheme {
  id: FilmStyleId;
  isDark: boolean;
  swatchGradient: string;
  accentColor: string;
  accentGlow: string;
  hudBg: string;
  hudText: string;
  hudMuted: string;
  hudBorder: string;
  canvasFilter?: string;
  canvasTint?: string;
  vignetteColor: string;
  styleSpec: string | StyleSpecification;
}

export const MODE_COLORS: Record<TransportMode, string> = {
  flying: '#0ea5e9',
  car: '#f97316',
  motorcycle: '#ef4444',
  bus: '#eab308',
  train: '#10b981',
  subway: '#14b8a6',
  ferry: '#3b82f6',
  cycling: '#84cc16',
  walking: '#a855f7',
  unknown: '#6366f1',
};

// 14 distinct high-contrast colors so every major trip in a year (including repeat visits
// to the same destination like Osaka #1 vs Osaka #2) gets its own unmistakable color.
export const TRIP_PALETTE = [
  '#38bdf8', // Sky cyan
  '#fb7185', // Coral rose
  '#34d399', // Emerald
  '#f59e0b', // Amber gold
  '#a78bfa', // Soft violet
  '#f97316', // Vibrant tangerine
  '#2dd4bf', // Turquoise
  '#ec4899', // Magenta pink
  '#a3e635', // Lime green
  '#60a5fa', // Electric blue
  '#fbbf24', // Warm yellow
  '#e879f9', // Orchid
  '#4ade80', // Mint green
  '#ef4444', // Crimson
];

// Free, open-source vector map styles hosted by OpenFreeMap (zero API key, crisp at any resolution)
const OPENFREEMAP_LIBERTY = 'https://tiles.openfreemap.org/styles/liberty';
const OPENFREEMAP_BRIGHT = 'https://tiles.openfreemap.org/styles/bright';
const OPENFREEMAP_FIORD = 'https://tiles.openfreemap.org/styles/fiord';
const OPENFREEMAP_DARK = 'https://tiles.openfreemap.org/styles/dark';
const OPENFREEMAP_POSITRON = 'https://tiles.openfreemap.org/styles/positron';

// Free, CORS-enabled Esri World Imagery satellite tiles for realistic 3D Earth Globe mode
const ESRI_SATELLITE_TILES = [
  'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
];

function makeSatelliteGlobeStyle(
  rasterPaint: Record<string, number>,
  atmosphereColor: string,
  horizonColor: string,
): StyleSpecification {
  return {
    version: 8,
    projection: { type: 'globe' },
    sources: {
      'esri-imagery': {
        type: 'raster',
        tiles: ESRI_SATELLITE_TILES,
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Esri, Maxar, Earthstar Geographics',
      },
    },
    layers: [
      {
        id: 'esri-imagery-layer',
        type: 'raster',
        source: 'esri-imagery',
        paint: rasterPaint,
      },
    ],
    sky: {
      'sky-color': atmosphereColor,
      'horizon-color': horizonColor,
      'sky-horizon-blend': 0.5,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5.5, 0.35, 8, 0],
    },
  };
}

export const FILM_THEMES: Record<FilmStyleId, FilmTheme> = {
  voyager: {
    id: 'voyager',
    isDark: false,
    swatchGradient: 'linear-gradient(135deg, #38bdf8 0%, #34d399 52%, #fb923c 100%)',
    accentColor: '#2563eb',
    accentGlow: 'rgba(37, 99, 235, 0.45)',
    hudBg: 'rgba(255, 255, 255, 0.86)',
    hudText: '#0f172a',
    hudMuted: '#475569',
    hudBorder: 'rgba(15, 23, 42, 0.1)',
    canvasFilter: 'saturate(1.22) contrast(1.04)',
    vignetteColor: 'rgba(15, 23, 42, 0.18)',
    styleSpec: OPENFREEMAP_LIBERTY,
  },
  classic: {
    id: 'classic',
    isDark: false,
    swatchGradient: 'linear-gradient(135deg, #60a5fa 0%, #a3e635 52%, #f43f5e 100%)',
    accentColor: '#e11d48',
    accentGlow: 'rgba(225, 29, 72, 0.45)',
    hudBg: 'rgba(255, 255, 255, 0.88)',
    hudText: '#111827',
    hudMuted: '#4b5563',
    hudBorder: 'rgba(17, 24, 39, 0.12)',
    canvasFilter: 'saturate(1.12) contrast(1.03)',
    vignetteColor: 'rgba(17, 24, 39, 0.16)',
    styleSpec: OPENFREEMAP_BRIGHT,
  },
  gold: {
    id: 'gold',
    isDark: true,
    swatchGradient: 'linear-gradient(135deg, #78350f 0%, #d97706 52%, #fde047 100%)',
    accentColor: '#f59e0b',
    accentGlow: 'rgba(245, 158, 11, 0.55)',
    hudBg: 'rgba(28, 22, 14, 0.82)',
    hudText: '#fef3c7',
    hudMuted: '#fcd34d',
    hudBorder: 'rgba(251, 191, 36, 0.3)',
    canvasFilter: 'sepia(0.32) saturate(1.3) brightness(0.95)',
    canvasTint: 'rgba(180, 110, 20, 0.14)',
    vignetteColor: 'rgba(24, 15, 5, 0.42)',
    styleSpec: OPENFREEMAP_FIORD,
  },
  midnight: {
    id: 'midnight',
    isDark: true,
    swatchGradient: 'linear-gradient(135deg, #0f172a 0%, #312e81 55%, #22d3ee 100%)',
    accentColor: '#22d3ee',
    accentGlow: 'rgba(34, 211, 238, 0.6)',
    hudBg: 'rgba(15, 23, 42, 0.84)',
    hudText: '#f8fafc',
    hudMuted: '#94a3b8',
    hudBorder: 'rgba(56, 189, 248, 0.28)',
    canvasFilter: 'contrast(1.08) brightness(1.05)',
    canvasTint: 'rgba(30, 58, 138, 0.14)',
    vignetteColor: 'rgba(2, 6, 23, 0.5)',
    styleSpec: OPENFREEMAP_DARK,
  },
  bloom: {
    id: 'bloom',
    isDark: false,
    swatchGradient: 'linear-gradient(135deg, #fbcfe8 0%, #f472b6 50%, #a78bfa 100%)',
    accentColor: '#ec4899',
    accentGlow: 'rgba(236, 72, 153, 0.45)',
    hudBg: 'rgba(255, 245, 250, 0.88)',
    hudText: '#4a1d34',
    hudMuted: '#9d4edd',
    hudBorder: 'rgba(236, 72, 153, 0.22)',
    canvasFilter: 'saturate(1.18) brightness(1.02)',
    canvasTint: 'rgba(244, 114, 182, 0.11)',
    vignetteColor: 'rgba(80, 20, 60, 0.16)',
    styleSpec: OPENFREEMAP_POSITRON,
  },
};

export function getStyleSpecForMode(
  styleId: FilmStyleId,
  mapMode: MapMode,
): string | StyleSpecification {
  if (mapMode === '2d') {
    return FILM_THEMES[styleId].styleSpec;
  }

  // 3D Globe mode: crisp Esri World Imagery satellite globe with themed atmosphere & grading
  switch (styleId) {
    case 'voyager':
      return makeSatelliteGlobeStyle(
        { 'raster-saturation': 0.22, 'raster-contrast': 0.12, 'raster-brightness-min': 0.02 },
        '#0ea5e9',
        '#bae6fd',
      );
    case 'classic':
      return makeSatelliteGlobeStyle(
        { 'raster-saturation': 0.08, 'raster-contrast': 0.08, 'raster-brightness-min': 0.04 },
        '#38bdf8',
        '#e0f2fe',
      );
    case 'gold':
      return makeSatelliteGlobeStyle(
        {
          'raster-saturation': 0.28,
          'raster-hue-rotate': -14,
          'raster-contrast': 0.18,
          'raster-brightness-max': 0.9,
        },
        '#f59e0b',
        '#fde68a',
      );
    case 'midnight':
      return makeSatelliteGlobeStyle(
        {
          'raster-saturation': 0.15,
          'raster-contrast': 0.24,
          'raster-brightness-min': 0.0,
          'raster-brightness-max': 0.72,
        },
        '#1d4ed8',
        '#60a5fa',
      );
    case 'bloom':
      return makeSatelliteGlobeStyle(
        {
          'raster-saturation': 0.26,
          'raster-hue-rotate': 16,
          'raster-contrast': 0.1,
          'raster-brightness-min': 0.04,
        },
        '#a855f7',
        '#fbcfe8',
      );
  }
}

export const FILM_THEME_LIST: FilmTheme[] = [
  FILM_THEMES.voyager,
  FILM_THEMES.classic,
  FILM_THEMES.gold,
  FILM_THEMES.midnight,
  FILM_THEMES.bloom,
];

export function getTrailColor(
  mode: TransportMode,
  theme: FilmTheme,
  trailColorMode: 'by-trip' | 'by-mode' | 'theme-accent',
  tripGroupIndex = 0,
  colorSeed = 0,
): string {
  if (trailColorMode === 'by-trip') {
    const n = TRIP_PALETTE.length;
    // Coprime stride when shuffled so adjacent trips stay visually distinct
    const stride = colorSeed === 0 ? 1 : [1, 3, 5, 9, 11][colorSeed % 5];
    const idx = ((tripGroupIndex * stride + colorSeed * 3) % n + n) % n;
    return TRIP_PALETTE[idx];
  }
  if (trailColorMode === 'theme-accent') {
    return theme.accentColor;
  }
  return MODE_COLORS[mode] ?? theme.accentColor;
}
