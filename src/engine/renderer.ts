import maplibregl from 'maplibre-gl';
import { lookupNearestCity } from '../data/cities';
import {
  formatMonthDay,
  formatNumber,
  formatShortDate,
  TRANSLATIONS,
} from '../i18n/translations';
import { drawTransportMarker, hexToRgba, resolveDisplayMode } from '../map/icons';
import { FILM_THEMES, getTrailColor, type FilmTheme } from '../map/themes';
import type {
  AspectRatio,
  ExportResolution,
  FilmStyleId,
  Lang,
  VideoSettings,
} from '../data/types';
import { sampleFrameState, type AnimationTrack, type FrameState } from './timelineBuilder';

export function getExportDimensions(
  aspectRatio: AspectRatio,
  resolution: ExportResolution,
): { width: number; height: number } {
  const shortSide = resolution === '1080p' ? 1080 : 720;
  if (aspectRatio === '9:16') {
    return { width: shortSide, height: Math.round((shortSide * 16) / 9) };
  }
  if (aspectRatio === '16:9') {
    return { width: Math.round((shortSide * 16) / 9), height: shortSide };
  }
  return { width: shortSide, height: shortSide };
}

export class TimelineVideoRenderer {
  private mapContainer: HTMLDivElement;
  private map: maplibregl.Map;
  private currentStyleId: FilmStyleId;
  private readyPromise: Promise<void>;
  private destroyed = false;

  constructor(
    container: HTMLDivElement,
    styleId: FilmStyleId,
    initialCenter: [number, number] = [100.5018, 13.7563],
    initialZoom = 5,
    pixelRatio?: number,
  ) {
    this.mapContainer = container;
    this.currentStyleId = styleId;
    const theme = FILM_THEMES[styleId];

    this.map = new maplibregl.Map({
      container,
      style: theme.styleSpec,
      center: initialCenter,
      zoom: initialZoom,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: pixelRatio ?? Math.min(2, window.devicePixelRatio || 1),
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
        antialias: true,
      },
    });

    this.readyPromise = new Promise<void>((resolve) => {
      if (this.map.loaded()) {
        resolve();
      } else {
        this.map.once('load', () => resolve());
        setTimeout(resolve, 4000);
      }
    });
  }

  public async waitReady(): Promise<void> {
    await this.readyPromise;
  }

  public resize(): void {
    if (this.destroyed) return;
    this.map.resize();
  }

  public async setStyle(styleId: FilmStyleId): Promise<void> {
    if (this.destroyed || styleId === this.currentStyleId) return;
    this.currentStyleId = styleId;
    const theme = FILM_THEMES[styleId];
    const styleLoaded = new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.map.off('style.load', finish);
        resolve();
      };
      this.map.once('style.load', finish);
      setTimeout(finish, 3000);
    });
    this.map.setStyle(theme.styleSpec);
    await styleLoaded;
    await this.waitForTiles(2500);
  }

  public jumpCamera(
    lat: number,
    lng: number,
    zoom: number,
    padding?: { top: number; bottom: number; left: number; right: number },
  ): void {
    if (this.destroyed) return;
    this.map.jumpTo({
      center: [lng, lat],
      zoom,
      bearing: 0,
      pitch: 0,
      padding: padding ?? { top: 0, bottom: 0, left: 0, right: 0 },
    });
  }

  /**
   * Computes MapLibre viewport padding so during the ending poster the full
   * journey route frames cleanly in the upper map window above the summary card.
   */
  public getPaddingForState(state: FrameState): {
    top: number;
    bottom: number;
    left: number;
    right: number;
  } {
    if (!state.isEnding) {
      return { top: 0, bottom: 0, left: 0, right: 0 };
    }
    const cssH = Math.max(1, this.mapContainer.clientHeight || 640);
    const cssW = Math.max(1, this.mapContainer.clientWidth || 360);
    const ease = 1 - Math.pow(1 - Math.min(1, state.endingProgress * 2.2), 3);
    const isPortrait = cssH > cssW * 1.15;
    const isWide = cssW > cssH * 1.15;

    if (isWide) {
      // Widescreen 16:9: card sits cleanly on the bottom-right / bottom band
      return {
        top: Math.round(cssH * 0.14 * ease),
        bottom: Math.round(cssH * 0.42 * ease),
        left: Math.round(cssW * 0.06 * ease),
        right: Math.round(cssW * 0.06 * ease),
      };
    }
    if (!isPortrait) {
      // Square 1:1
      return {
        top: Math.round(cssH * 0.14 * ease),
        bottom: Math.round(cssH * 0.44 * ease),
        left: Math.round(cssW * 0.06 * ease),
        right: Math.round(cssW * 0.06 * ease),
      };
    }
    // 9:16 portrait postcard: header at top (~17%), summary card at bottom (~44%)
    return {
      top: Math.round(cssH * 0.18 * ease),
      bottom: Math.round(cssH * 0.46 * ease),
      left: Math.round(cssW * 0.08 * ease),
      right: Math.round(cssW * 0.08 * ease),
    };
  }

  public async waitForTiles(timeoutMs = 1800): Promise<void> {
    if (this.destroyed) return;
    if (this.map.areTilesLoaded()) {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      return;
    }
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.map.off('idle', finish);
        resolve();
      };
      this.map.once('idle', finish);
      setTimeout(finish, timeoutMs);
    });
  }

  private flushMapWebGL(): void {
    const mapInternal = this.map as unknown as { _render?: () => void; triggerRepaint?: () => void };
    if (typeof mapInternal._render === 'function') {
      mapInternal._render();
    } else if (typeof mapInternal.triggerRepaint === 'function') {
      mapInternal.triggerRepaint();
    }
  }

  /**
   * Renders a single video frame at `sec` onto `targetCanvas`.
   */
  public renderFrame(
    targetCanvas: HTMLCanvasElement,
    track: AnimationTrack,
    sec: number,
    settings: VideoSettings,
    lang: Lang,
  ): FrameState {
    const state = sampleFrameState(track, sec);
    this.jumpCamera(
      state.cameraCenter.lat,
      state.cameraCenter.lng,
      state.cameraZoom,
      this.getPaddingForState(state),
    );
    this.compositeToCanvas(targetCanvas, track, state, settings, lang);
    return state;
  }

  /**
   * Composites current MapLibre frame + trails + icons + HUD + ending card onto `targetCanvas`.
   * Separate from jumpCamera so the export pipeline can await tiles cleanly between jump & composite.
   */
  public compositeToCanvas(
    targetCanvas: HTMLCanvasElement,
    track: AnimationTrack,
    state: FrameState,
    settings: VideoSettings,
    lang: Lang,
  ): void {
    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;

    // Guarantee WebGL canvas matches the latest jumpCamera() before drawImage()
    this.flushMapWebGL();

    const w = targetCanvas.width;
    const h = targetCanvas.height;
    const theme = FILM_THEMES[settings.style];
    const scale = Math.min(w, h) / 720;

    // 1. Draw base MapLibre canvas with optional color-grade filter
    const mapCanvas = this.map.getCanvas();
    ctx.clearRect(0, 0, w, h);
    if (mapCanvas.width > 0 && mapCanvas.height > 0) {
      ctx.save();
      if (theme.canvasFilter) {
        ctx.filter = theme.canvasFilter;
      }
      ctx.drawImage(mapCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // 2. Subtle theme color-grade tint + edge vignette
    if (theme.canvasTint) {
      ctx.fillStyle = theme.canvasTint;
      ctx.fillRect(0, 0, w, h);
    }
    drawVignette(ctx, w, h, theme.vignetteColor);

    // Projection scale from MapLibre CSS pixels -> targetCanvas pixels
    const rectW = Math.max(1, this.mapContainer.clientWidth || mapCanvas.width);
    const rectH = Math.max(1, this.mapContainer.clientHeight || mapCanvas.height);
    const sx = w / rectW;
    const sy = h / rectH;

    const project = (lat: number, lng: number): [number, number] => {
      const p = this.map.project([lng, lat]);
      return [p.x * sx, p.y * sy];
    };

    // 3. Draw trails (completed segments + active segment up to current progress)
    if (track.segments.length > 0 && state.activeSegmentIndex >= 0) {
      const maxSeg = state.isEnding ? track.segments.length - 1 : state.activeSegmentIndex;

      // Completed historical trails
      for (let i = 0; i < maxSeg; i++) {
        const seg = track.segments[i];
        const displayMode = resolveDisplayMode(seg.mode, settings.markerStyle);
        const color = getTrailColor(displayMode, theme, settings.trailColorMode);
        drawSegmentTrail(ctx, seg.points, 1, project, color, seg.isFlight, false, scale);
      }

      // Active segment (brightly glowing!)
      const activeSeg = track.segments[maxSeg];
      const activeDisplayMode = resolveDisplayMode(activeSeg.mode, settings.markerStyle);
      const activeColor = getTrailColor(activeDisplayMode, theme, settings.trailColorMode);
      const activeProgress = state.isEnding ? 1 : state.activeSegmentProgress;
      drawSegmentTrail(
        ctx,
        activeSeg.points,
        activeProgress,
        project,
        activeColor,
        activeSeg.isFlight,
        !state.isEnding,
        scale,
      );

      // 4. Draw moving vehicle / character pin during playback, OR Start/End dots on the ending poster
      if (!state.isEnding) {
        const [mx, my] = project(state.lat, state.lng);
        drawTransportMarker({
          ctx,
          x: mx,
          y: my,
          mode: resolveDisplayMode(state.mode, settings.markerStyle),
          bearingDeg: state.bearing,
          color: activeColor,
          markerStyle: settings.markerStyle,
          scale: scale * 1.05,
          altitudeFactor: state.altitude,
          pulsePhase: (state.sec * 1.1) % 1,
        });
      } else {
        const dotAlpha = Math.min(1, state.endingProgress * 2.6);
        const [sxPt, syPt] = project(track.startPoint.lat, track.startPoint.lng);
        const [exPt, eyPt] = project(track.endPoint.lat, track.endPoint.lng);
        drawEndpointRing(ctx, sxPt, syPt, '#0f172a', scale, dotAlpha);
        drawEndpointRing(ctx, exPt, eyPt, theme.accentColor, scale, dotAlpha);
      }
    }

    // 5. Draw live HUD overlays (fade out quickly as the ending poster fades in)
    const hudAlpha = state.isEnding ? Math.max(0, 1 - state.endingProgress * 4.0) : 1;
    if (hudAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = hudAlpha;
      drawVideoHud(ctx, w, h, scale, state, track, settings, theme, lang);
      ctx.restore();
    }

    // 6. Draw postcard ending summary (journey map stays unobstructed above, summary card below!)
    if (state.isEnding) {
      drawEndingCard(ctx, w, h, scale, state.endingProgress, track, settings, theme, lang);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.map.remove();
  }
}

function drawSegmentTrail(
  ctx: CanvasRenderingContext2D,
  points: Array<{ lat: number; lng: number; progress: number }>,
  progressLimit: number,
  project: (lat: number, lng: number) => [number, number],
  color: string,
  isFlight: boolean,
  isActive: boolean,
  scale: number,
): void {
  if (points.length < 2 || progressLimit <= 0) return;

  const coords: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.progress <= progressLimit) {
      coords.push(project(p.lat, p.lng));
    } else {
      if (i > 0) {
        const prev = points[i - 1];
        const span = Math.max(1e-6, p.progress - prev.progress);
        const t = Math.max(0, Math.min(1, (progressLimit - prev.progress) / span));
        const lat = prev.lat + (p.lat - prev.lat) * t;
        const lng = prev.lng + (p.lng - prev.lng) * t;
        coords.push(project(lat, lng));
      }
      break;
    }
  }

  if (coords.length < 2) return;

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(coords[0][0], coords[0][1]);
    for (let i = 1; i < coords.length; i++) {
      ctx.lineTo(coords[i][0], coords[i][1]);
    }
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (isFlight) {
    // Glowing outer flight arc
    trace();
    ctx.strokeStyle = hexToRgba(color, isActive ? 0.36 : 0.18);
    ctx.lineWidth = (isActive ? 10 : 6) * scale;
    ctx.stroke();

    // Dashed crisp flight path
    trace();
    ctx.setLineDash([10 * scale, 7 * scale]);
    ctx.strokeStyle = isActive ? '#ffffff' : hexToRgba(color, 0.72);
    ctx.lineWidth = (isActive ? 3.2 : 2.2) * scale;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Outer soft glow
    trace();
    ctx.strokeStyle = hexToRgba(color, isActive ? 0.42 : 0.22);
    ctx.lineWidth = (isActive ? 11 : 7) * scale;
    ctx.stroke();

    // Colored body
    trace();
    ctx.strokeStyle = hexToRgba(color, isActive ? 0.98 : 0.75);
    ctx.lineWidth = (isActive ? 4.8 : 3.2) * scale;
    ctx.stroke();

    // Crisp bright center line on active trip
    if (isActive) {
      trace();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.6 * scale;
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  vignetteColor: string,
): void {
  // Subtle top & bottom gradient scrims so HUD text is always razor-sharp
  const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.24);
  topGrad.addColorStop(0, vignetteColor);
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h * 0.24);

  const botGrad = ctx.createLinearGradient(0, h * 0.76, 0, h);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(1, vignetteColor);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h * 0.76, w, h * 0.24);
}

function drawVideoHud(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  state: FrameState,
  track: AnimationTrack,
  settings: VideoSettings,
  theme: FilmTheme,
  lang: Lang,
): void {
  const tr = TRANSLATIONS[lang];
  const pad = 28 * scale;
  const fontStack =
    '"Inter", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  // Top Header Card: Title + optional @handle
  const titleText = settings.title.trim();
  const handleText = settings.handle.trim();
  if (titleText || handleText) {
    ctx.save();
    ctx.font = `700 ${Math.round(28 * scale)}px ${fontStack}`;
    const titleW = titleText ? ctx.measureText(titleText).width : 0;
    ctx.font = `500 ${Math.round(16 * scale)}px ${fontStack}`;
    const handleW = handleText ? ctx.measureText(handleText).width : 0;

    const boxW = Math.min(w - pad * 2, Math.max(titleW, handleW) + 38 * scale);
    const boxH =
      (titleText ? 36 * scale : 0) +
      (handleText ? 22 * scale : 0) +
      (titleText && handleText ? 6 * scale : 0) +
      22 * scale;
    const boxX = (w - boxW) / 2;
    const boxY = pad * 1.15;

    drawGlassPill(ctx, boxX, boxY, boxW, boxH, 18 * scale, theme);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let textY = boxY + 11 * scale;
    if (titleText) {
      ctx.font = `700 ${Math.round(26 * scale)}px ${fontStack}`;
      ctx.fillStyle = theme.hudText;
      ctx.fillText(titleText, w / 2, textY + 18 * scale, boxW - 28 * scale);
      textY += 38 * scale;
    }
    if (handleText) {
      ctx.font = `600 ${Math.round(15 * scale)}px ${fontStack}`;
      ctx.fillStyle = theme.hudMuted;
      ctx.fillText(handleText, w / 2, textY + 10 * scale, boxW - 28 * scale);
    }
    ctx.restore();
  }

  // Bottom HUD bar
  const bottomY = h - pad * 1.25;
  const cardH = 82 * scale;
  const cardY = bottomY - cardH - 12 * scale;
  const cardW = w - pad * 2;
  drawGlassPill(ctx, pad, cardY, cardW, cardH, 20 * scale, theme);

  // Left side: City/Country (offline) + Date + Transport Mode pill
  const leftX = pad + 18 * scale;
  const displayMode = resolveDisplayMode(state.mode, settings.markerStyle);
  const modeColor = getTrailColor(displayMode, theme, settings.trailColorMode);
  const modeLabel = tr.modes[displayMode] ?? tr.modes.unknown;
  const cityInfo = settings.showPlaceNames
    ? lookupNearestCity(state.lat, state.lng, lang)
    : null;

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Top line on left: City name or Date
  const primaryLeft = cityInfo
    ? cityInfo.label
    : !settings.hideDates
      ? formatShortDate(state.realTime, lang)
      : modeLabel;

  ctx.font = `700 ${Math.round(20 * scale)}px ${fontStack}`;
  ctx.fillStyle = theme.hudText;
  ctx.fillText(primaryLeft, leftX, cardY + 28 * scale, cardW * 0.58);

  // Second line on left: Mode pill + Date (if city shown and dates not hidden)
  const pillY = cardY + 57 * scale;
  ctx.font = `700 ${Math.round(13 * scale)}px ${fontStack}`;
  const modeTextW = ctx.measureText(modeLabel).width;
  const pillW = modeTextW + 22 * scale;
  const pillH = 22 * scale;

  ctx.fillStyle = hexToRgba(modeColor, theme.isDark ? 0.28 : 0.16);
  fillRoundedRect(ctx, leftX, pillY - pillH / 2, pillW, pillH, pillH / 2);
  ctx.fillStyle = modeColor;
  ctx.beginPath();
  ctx.arc(leftX + 9 * scale, pillY, 3.6 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = theme.isDark ? '#f8fafc' : theme.hudText;
  ctx.fillText(modeLabel, leftX + 16 * scale, pillY + 0.5 * scale);

  if (cityInfo && !settings.hideDates) {
    ctx.font = `500 ${Math.round(14 * scale)}px ${fontStack}`;
    ctx.fillStyle = theme.hudMuted;
    ctx.fillText(
      formatShortDate(state.realTime, lang),
      leftX + pillW + 10 * scale,
      pillY + 0.5 * scale,
      cardW * 0.34,
    );
  }

  // Right side: Animated distance counter
  const rightX = pad + cardW - 18 * scale;
  ctx.textAlign = 'right';
  ctx.font = `800 ${Math.round(26 * scale)}px ${fontStack}`;
  ctx.fillStyle = theme.hudText;
  const distStr = formatNumber(state.cumulativeKm, lang);
  ctx.fillText(distStr, rightX, cardY + 32 * scale);

  ctx.font = `600 ${Math.round(13 * scale)}px ${fontStack}`;
  ctx.fillStyle = theme.hudMuted;
  ctx.fillText(tr.kmUnit.toUpperCase(), rightX, cardY + 58 * scale);
  ctx.restore();

  // Slim progress bar at the very bottom
  const barY = bottomY - 2 * scale;
  const barH = 4 * scale;
  const progress = Math.max(0, Math.min(1, state.sec / Math.max(0.1, track.motionDurationSec)));
  ctx.fillStyle = theme.isDark ? 'rgba(255,255,255,0.2)' : 'rgba(15,23,42,0.16)';
  fillRoundedRect(ctx, pad, barY, cardW, barH, barH / 2);
  ctx.fillStyle = modeColor;
  fillRoundedRect(ctx, pad, barY, Math.max(barH, cardW * progress), barH, barH / 2);
}

function drawEndpointRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ringColor: string,
  scale: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 10 * scale;

  ctx.beginPath();
  ctx.arc(x, y, 13 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, 9.5 * scale, 0, Math.PI * 2);
  ctx.fillStyle = ringColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, 4 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

function drawEndingCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  progress: number,
  track: AnimationTrack,
  settings: VideoSettings,
  theme: FilmTheme,
  lang: Lang,
): void {
  const tr = TRANSLATIONS[lang];
  const fade = Math.min(1, progress * 3.0);
  const ease = 1 - Math.pow(1 - fade, 3);
  const fontStack =
    '"Inter", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  const isPortrait = h > w * 1.15;
  const accent = settings.trailColorMode === 'by-mode' ? '#f97316' : theme.accentColor;
  const cardBg = theme.isDark ? 'rgba(15, 23, 42, 0.94)' : '#fcfbf7';
  const cardText = theme.isDark ? '#f8fafc' : '#111827';
  const cardLabel = theme.isDark ? '#94a3b8' : '#6b7280';
  const cardSub = theme.isDark ? '#cbd5e1' : '#6b7280';
  const dividerColor = theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)';
  const topFadeColor = theme.isDark ? 'rgba(10, 15, 30, 0.96)' : 'rgba(252, 250, 244, 0.97)';
  const topFadeMid = theme.isDark ? 'rgba(10, 15, 30, 0.78)' : 'rgba(252, 250, 244, 0.78)';

  ctx.save();
  ctx.globalAlpha = ease;

  // 1. Soft top wash for crisp poster title + date range (leaves the journey map cleanly visible below it!)
  const headerH = isPortrait ? h * 0.21 : h * 0.19;
  const topWash = ctx.createLinearGradient(0, 0, 0, headerH);
  topWash.addColorStop(0, topFadeColor);
  topWash.addColorStop(0.62, topFadeMid);
  topWash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topWash;
  ctx.fillRect(0, 0, w, headerH);

  // Title
  const title = settings.title.trim() || tr.titlePlaceholder;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleSize = Math.round((isPortrait ? 52 : 36) * scale);
  ctx.font = `800 ${titleSize}px ${fontStack}`;
  ctx.fillStyle = cardText;
  const titleY = isPortrait ? h * 0.085 : h * 0.068;
  ctx.fillText(title, w / 2, titleY, w - 64 * scale);

  // Date range flanked by sleek accent dashes (e.g. "── Jan 3 – Dec 17, 2026 ──")
  if (!settings.hideDates) {
    const startYear = new Date(track.startTime).getFullYear();
    const endYear = new Date(track.endTime).getFullYear();
    const dateRangeStr =
      startYear === endYear
        ? `${formatMonthDay(track.startTime, lang)} – ${formatShortDate(track.endTime, lang)}`
        : `${formatShortDate(track.startTime, lang)} – ${formatShortDate(track.endTime, lang)}`;

    const dateSize = Math.round((isPortrait ? 21 : 16) * scale);
    ctx.font = `700 ${dateSize}px ${fontStack}`;
    ctx.fillStyle = theme.isDark ? '#e2e8f0' : '#374151';
    const dateY = titleY + (isPortrait ? 48 : 34) * scale;
    const dateW = ctx.measureText(dateRangeStr).width;
    ctx.fillText(dateRangeStr, w / 2, dateY);

    // Accent lines on both sides
    const dashLen = (isPortrait ? 40 : 28) * scale;
    const dashGap = 14 * scale;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w / 2 - dateW / 2 - dashGap - dashLen, dateY);
    ctx.lineTo(w / 2 - dateW / 2 - dashGap, dateY);
    ctx.moveTo(w / 2 + dateW / 2 + dashGap, dateY);
    ctx.lineTo(w / 2 + dateW / 2 + dashGap + dashLen, dateY);
    ctx.stroke();
  }

  if (settings.handle.trim()) {
    ctx.font = `600 ${Math.round(15 * scale)}px ${fontStack}`;
    ctx.fillStyle = cardLabel;
    ctx.fillText(
      settings.handle.trim(),
      w / 2,
      titleY + (isPortrait ? 78 : 58) * scale,
    );
  }

  // 2. Lower Boarding-Pass / Postcard Summary Card (sits cleanly BELOW the map!)
  const sidePad = (isPortrait ? 38 : 34) * scale;
  const bottomPad = (isPortrait ? 44 : 26) * scale;
  const cardW = w - sidePad * 2;
  const cardH = isPortrait ? h * 0.415 : h * 0.42;
  const cardX = sidePad;
  const slideOffset = (1 - ease) * 36 * scale;
  const cardY = h - bottomPad - cardH + slideOffset;
  const cardR = 24 * scale;

  // Card drop shadow + background
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  ctx.shadowBlur = 32 * scale;
  ctx.shadowOffsetY = 12 * scale;
  ctx.fillStyle = cardBg;
  fillRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.restore();

  // Clip inside card for crisp top accent bar
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cardX + cardR, cardY);
  ctx.lineTo(cardX + cardW - cardR, cardY);
  ctx.quadraticCurveTo(cardX + cardW, cardY, cardX + cardW, cardY + cardR);
  ctx.lineTo(cardX + cardW, cardY + cardH - cardR);
  ctx.quadraticCurveTo(cardX + cardW, cardY + cardH, cardX + cardW - cardR, cardY + cardH);
  ctx.lineTo(cardX + cardR, cardY + cardH);
  ctx.quadraticCurveTo(cardX, cardY + cardH, cardX, cardY + cardH - cardR);
  ctx.lineTo(cardX, cardY + cardR);
  ctx.quadraticCurveTo(cardX, cardY, cardX + cardR, cardY);
  ctx.closePath();
  ctx.clip();

  // Colored top strip across the card
  ctx.fillStyle = accent;
  ctx.fillRect(cardX, cardY, cardW, 7 * scale);
  ctx.restore();

  // Subtle card border
  ctx.save();
  ctx.strokeStyle = theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)';
  ctx.lineWidth = 1.5;
  strokeRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.restore();

  // Stats grid layout inside the card
  const innerPadX = (isPortrait ? 30 : 24) * scale;
  const gridTop = cardY + (isPortrait ? 28 : 20) * scale;
  const footerH = (isPortrait ? 68 : 48) * scale;
  const gridH = cardH - (gridTop - cardY) - footerH;
  const rowH = gridH / 3;
  const col1X = cardX + innerPadX;
  const col2X = cardX + cardW * 0.52;
  const colMaxW = cardW * 0.44;

  const labelFontSize = Math.round((isPortrait ? 13.5 : 11) * scale);
  const valFontSize = Math.round((isPortrait ? 34 : 23) * scale);
  const subFontSize = Math.round((isPortrait ? 14 : 11) * scale);

  const earthPct = Math.max(1, Math.round((track.totalDistanceKm / 40075) * 100));
  const countryCount = Math.max(1, track.countries.length);
  const countrySummary =
    track.countries.length <= 3
      ? track.countries.join(' · ')
      : `${track.countries.slice(0, 3).join(' · ')} ${tr.endingMoreCountries(track.countries.length - 3)}`;

  const drawStatCell = (
    x: number,
    rowIdx: number,
    label: string,
    value: string,
    sub?: string,
  ) => {
    const ry = gridTop + rowIdx * rowH;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    ctx.font = `700 ${labelFontSize}px ${fontStack}`;
    ctx.fillStyle = cardLabel;
    ctx.fillText(label, x, ry + 4 * scale, colMaxW);

    ctx.font = `800 ${valFontSize}px ${fontStack}`;
    ctx.fillStyle = cardText;
    ctx.fillText(value, x, ry + labelFontSize + 10 * scale, colMaxW);

    if (sub) {
      ctx.font = `500 ${subFontSize}px ${fontStack}`;
      ctx.fillStyle = cardSub;
      ctx.fillText(sub, x, ry + labelFontSize + valFontSize + 15 * scale, colMaxW);
    }
  };

  // Row 1: DISTANCE | DAYS TRAVELING
  drawStatCell(
    col1X,
    0,
    tr.endingDistance,
    `${formatNumber(track.totalDistanceKm, lang)} ${tr.kmUnit}`,
    tr.endingAroundEarth(earthPct),
  );
  drawStatCell(
    col2X,
    0,
    tr.endingDaysTraveling,
    formatNumber(track.dayCount, lang),
    tr.endingOfDays(track.spanDays),
  );

  // Row 2: PLACES | COUNTRIES
  drawStatCell(col1X, 1, tr.endingPlaces, formatNumber(track.placesCount, lang));
  drawStatCell(
    col2X,
    1,
    tr.endingCountries,
    formatNumber(countryCount, lang),
    countrySummary || undefined,
  );

  // Row 3: LONGEST HOP | FARTHEST FROM START
  drawStatCell(
    col1X,
    2,
    tr.endingLongestHop,
    `${formatNumber(track.longestHopKm, lang)} ${tr.kmUnit}`,
    !settings.hideDates ? formatMonthDay(track.longestHopTime, lang) : undefined,
  );
  drawStatCell(
    col2X,
    2,
    tr.endingFarthestFromStart,
    `${formatNumber(track.farthestFromStartKm, lang)} ${tr.kmUnit}`,
  );

  // Subtle horizontal dividers between rows 1-2 and 2-3
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 1.2;
  for (let r = 1; r <= 2; r++) {
    const dy = gridTop + r * rowH - 6 * scale;
    ctx.beginPath();
    ctx.moveTo(cardX + innerPadX, dy);
    ctx.lineTo(cardX + cardW - innerPadX, dy);
    ctx.stroke();
  }

  // Perforated ticket dashed divider above footer
  const tearY = cardY + cardH - footerH;
  ctx.save();
  ctx.setLineDash([7 * scale, 6 * scale]);
  ctx.strokeStyle = theme.isDark ? 'rgba(255,255,255,0.2)' : 'rgba(15,23,42,0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 18 * scale, tearY);
  ctx.lineTo(cardX + cardW - 18 * scale, tearY);
  ctx.stroke();
  ctx.restore();

  // Footer left: Biggest day
  const footMidY = tearY + footerH / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round((isPortrait ? 16 : 13) * scale)}px ${fontStack}`;
  ctx.fillStyle = cardText;
  const biggestText = !settings.hideDates
    ? `${tr.endingBiggestDay}: ${formatMonthDay(track.biggestDayTime, lang)} · ${formatNumber(track.biggestDayKm, lang)} ${tr.kmUnit}`
    : `${tr.endingBiggestDay}: ${formatNumber(track.biggestDayKm, lang)} ${tr.kmUnit}`;
  ctx.fillText(biggestText, col1X, footMidY, cardW * 0.72);

  // Footer right: Miniature route silhouette sparkline
  if (track.miniRoutePoints.length >= 2) {
    const miniW = (isPortrait ? 58 : 44) * scale;
    const miniH = (isPortrait ? 32 : 24) * scale;
    const miniX = cardX + cardW - innerPadX - miniW;
    const miniY = footMidY - miniH / 2;

    ctx.save();
    ctx.strokeStyle = theme.isDark ? '#e2e8f0' : '#1e293b';
    ctx.lineWidth = 2 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.miniRoutePoints.forEach((pt, idx) => {
      const px = miniX + pt.x * miniW;
      const py = miniY + pt.y * miniH;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Accent end dot on mini sparkline
    const lastMini = track.miniRoutePoints[track.miniRoutePoints.length - 1];
    ctx.beginPath();
    ctx.arc(miniX + lastMini.x * miniW, miniY + lastMini.y * miniH, 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.lineWidth = 1.4 * scale;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawGlassPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  theme: FilmTheme,
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = theme.hudBg;
  fillRoundedRect(ctx, x, y, w, h, r);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = theme.hudBorder;
  ctx.lineWidth = 1.5;
  strokeRoundedRect(ctx, x, y, w, h, r);
  ctx.restore();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
  ctx.stroke();
}
