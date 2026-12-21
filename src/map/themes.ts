import type { StyleSpecification } from 'maplibre-gl';
import type { FilmStyleId, TransportMode } from '../data/types';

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

// Free, open-source vector map styles hosted by OpenFreeMap (zero API key, crisp at any resolution)
const OPENFREEMAP_LIBERTY = 'https://tiles.openfreemap.org/styles/liberty';
const OPENFREEMAP_BRIGHT = 'https://tiles.openfreemap.org/styles/bright';
const OPENFREEMAP_FIORD = 'https://tiles.openfreemap.org/styles/fiord';
const OPENFREEMAP_DARK = 'https://tiles.openfreemap.org/styles/dark';
const OPENFREEMAP_POSITRON = 'https://tiles.openfreemap.org/styles/positron';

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
    canvasFilter: 'saturate(1.24) contrast(1.04)',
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
  trailColorMode: 'by-mode' | 'theme-accent',
): string {
  if (trailColorMode === 'theme-accent') {
    return theme.accentColor;
  }
  return MODE_COLORS[mode] ?? theme.accentColor;
}
