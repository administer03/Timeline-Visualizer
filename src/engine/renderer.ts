import maplibregl from 'maplibre-gl';
import { lookupNearestCity } from '../data/cities';
import {
  formatMonthDay,
  formatNumber,
  formatShortDate,
  TRANSLATIONS,
} from '../i18n/translations';
import { drawTransportMarker, hexToRgba, resolveDisplayMode } from '../map/icons';
import {
  FILM_THEMES,
  getStyleSpecForMode,
  getTrailColor,
  type FilmTheme,
} from '../map/themes';
import type {
  AspectRatio,
  ExportResolution,
  FilmStyleId,
  Lang,
  LatLng,
  MajorStop,
  MapMode,
  VideoSettings,
} from '../data/types';
import {
  sampleFrameState,
  type AnimationTrack,
  type FrameState,
  type PhotoShowcaseEvent,
} from './timelineBuilder';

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

// Deterministic starfield coordinates for 3D space backdrop
const STARS = Array.from({ length: 140 }, (_, i) => {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
  const s3 = Math.sin(i * 419.2 + 91.1) * 43758.5453;
  return {
    x: s1 - Math.floor(s1),
    y: s2 - Math.floor(s2),
    r: 0.55 + (s3 - Math.floor(s3)) * 1.25,
    alpha: 0.22 + ((i * 37) % 100) / 145,
    twinkleOffset: i * 0.7,
  };
});

/**
 * Checks whether a geographic coordinate lies on the front-facing hemisphere
 * of the 3D globe relative to the current camera center.
 */
function isVisibleOnGlobe(pt: LatLng, camCenter: LatLng, zoom: number): boolean {
  if (zoom >= 4.2) return true;
  const toRad = Math.PI / 180;
  const lat1 = pt.lat * toRad;
  const lng1 = pt.lng * toRad;
  const lat2 = camCenter.lat * toRad;
  const lng2 = camCenter.lng * toRad;
  const dot =
    Math.sin(lat1) * Math.sin(lat2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.cos(lng1 - lng2);
  return dot > 0.02;
}

export class TimelineVideoRenderer {
  private mapContainer: HTMLDivElement;
  private map: maplibregl.Map;
  private currentStyleId: FilmStyleId;
  private currentMapMode: MapMode;
  private readyPromise: Promise<void>;
  private destroyed = false;

  constructor(
    container: HTMLDivElement,
    styleId: FilmStyleId,
    initialCenter: [number, number] = [100.5018, 13.7563],
    initialZoom = 5,
    pixelRatio?: number,
    mapMode: MapMode = '2d',
  ) {
    this.mapContainer = container;
    this.currentStyleId = styleId;
    this.currentMapMode = mapMode;

    this.map = new maplibregl.Map({
      container,
      style: getStyleSpecForMode(styleId, mapMode),
      center: initialCenter,
      zoom: initialZoom,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: pixelRatio ?? Math.min(2, window.devicePixelRatio || 1),
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
        antialias: true,
        alpha: true,
      },
    });

    this.readyPromise = new Promise<void>((resolve) => {
      const applyProjection = () => {
        try {
          this.map.setProjection({ type: mapMode === '3d' ? 'globe' : 'mercator' });
        } catch {
          // Projection already set inside inline style spec
        }
        resolve();
      };
      if (this.map.loaded()) {
        applyProjection();
      } else {
        this.map.once('load', applyProjection);
        setTimeout(applyProjection, 4000);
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

  public async setStyleAndMode(styleId: FilmStyleId, mapMode: MapMode): Promise<void> {
    if (this.destroyed) return;
    if (styleId === this.currentStyleId && mapMode === this.currentMapMode) return;
    this.currentStyleId = styleId;
    this.currentMapMode = mapMode;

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

    this.map.setStyle(getStyleSpecForMode(styleId, mapMode));
    await styleLoaded;
    try {
      this.map.setProjection({ type: mapMode === '3d' ? 'globe' : 'mercator' });
    } catch {
      // Ignore if already configured in style spec
    }
    await this.waitForTiles(2500);
  }

  public jumpCamera(
    lat: number,
    lng: number,
    zoom: number,
    padding?: { top: number; bottom: number; left: number; right: number },
    pitch = 0,
  ): void {
    if (this.destroyed) return;
    this.map.jumpTo({
      center: [lng, lat],
      zoom,
      bearing: 0,
      pitch,
      padding: padding ?? { top: 0, bottom: 0, left: 0, right: 0 },
    });
  }

  /**
   * Computes MapLibre viewport padding so during the ending summary the map or 3D globe
   * sits balanced between the minimal top title and the clean 4-column stat strip below.
   */
  public getPaddingForState(state: FrameState, mapMode: MapMode = '2d'): {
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

    if (mapMode === '3d') {
      // Center the round Earth globe comfortably between top title (~16%) and bottom 4-col stats (~18%)
      return {
        top: Math.round(cssH * 0.14 * ease),
        bottom: Math.round(cssH * 0.17 * ease),
        left: Math.round(cssW * 0.04 * ease),
        right: Math.round(cssW * 0.04 * ease),
      };
    }

    // 2D mode: generous unobstructed map area (~66% of the frame!)
    return {
      top: Math.round(cssH * 0.16 * ease),
      bottom: Math.round(cssH * 0.2 * ease),
      left: Math.round(cssW * 0.06 * ease),
      right: Math.round(cssW * 0.06 * ease),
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
      this.getPaddingForState(state, settings.mapMode),
      state.cameraPitch,
    );
    this.compositeToCanvas(targetCanvas, track, state, settings, lang);
    return state;
  }

  /**
   * Composites current MapLibre frame + starry space (3D) + trails + flag pills + icons +
   * minimal HUD / humanized editorial ending summary onto `targetCanvas`.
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

    this.flushMapWebGL();

    const w = targetCanvas.width;
    const h = targetCanvas.height;
    const is3d = settings.mapMode === '3d';
    const theme = FILM_THEMES[settings.style];
    const scale = Math.min(w, h) / 720;

    ctx.clearRect(0, 0, w, h);

    // 1. In 3D Globe mode, draw deep starry space backdrop behind the transparent MapLibre globe canvas
    if (is3d) {
      drawSpaceBackdrop(ctx, w, h, state);
    }

    // 2. Draw base MapLibre WebGL canvas (with subtle color-grade in 2D)
    const mapCanvas = this.map.getCanvas();
    if (mapCanvas.width > 0 && mapCanvas.height > 0) {
      ctx.save();
      if (!is3d && theme.canvasFilter) {
        ctx.filter = theme.canvasFilter;
      }
      ctx.drawImage(mapCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // Subtle theme color tint in 2D only (keep 3D satellite globe natural & crisp)
    if (!is3d && theme.canvasTint) {
      ctx.fillStyle = theme.canvasTint;
      ctx.fillRect(0, 0, w, h);
    }

    if (!state.isEnding) {
      drawEdgeScrims(ctx, w, h, is3d ? 'rgba(6, 9, 18, 0.56)' : theme.vignetteColor);
    }

    // Projection scale from MapLibre CSS pixels -> targetCanvas pixels
    const rectW = Math.max(1, this.mapContainer.clientWidth || mapCanvas.width);
    const rectH = Math.max(1, this.mapContainer.clientHeight || mapCanvas.height);
    const sx = w / rectW;
    const sy = h / rectH;

    const project = (lat: number, lng: number, altitude = 0): [number, number] => {
      const p = this.map.project([lng, lat]);
      // Subtle visual arc lift for 3D globe flights so flight beams curve gracefully above Earth
      const liftPx = is3d && altitude > 0 ? altitude * Math.min(28, 12 + (5 - Math.min(5, state.cameraZoom)) * 4) * scale : 0;
      return [p.x * sx, p.y * sy - liftPx];
    };

    const isVisible = (lat: number, lng: number): boolean => {
      if (!is3d) return true;
      return isVisibleOnGlobe({ lat, lng }, state.cameraCenter, state.cameraZoom);
    };

    // 3. Draw trails (completed segments + active segment up to current progress)
    if (track.segments.length > 0 && state.activeSegmentIndex >= 0) {
      const maxSeg = state.isEnding ? track.segments.length - 1 : state.activeSegmentIndex;

      for (let i = 0; i < maxSeg; i++) {
        const seg = track.segments[i];
        const displayMode = resolveDisplayMode(seg.mode, settings.markerStyle);
        const color = getTrailColor(
          displayMode,
          theme,
          settings.trailColorMode,
          seg.tripGroupIndex,
          settings.colorSeed,
        );
        drawSegmentTrail(
          ctx,
          seg.points,
          1,
          project,
          isVisible,
          color,
          seg.isFlight,
          false,
          settings.lineStyle,
          is3d,
          scale,
        );
      }

      const activeSeg = track.segments[maxSeg];
      const activeDisplayMode = resolveDisplayMode(activeSeg.mode, settings.markerStyle);
      const activeColor = getTrailColor(
        activeDisplayMode,
        theme,
        settings.trailColorMode,
        activeSeg.tripGroupIndex,
        settings.colorSeed,
      );
      const activeProgress = state.isEnding ? 1 : state.activeSegmentProgress;
      drawSegmentTrail(
        ctx,
        activeSeg.points,
        activeProgress,
        project,
        isVisible,
        activeColor,
        activeSeg.isFlight,
        !state.isEnding,
        settings.lineStyle,
        is3d,
        scale,
      );

      // 4. Floating Flag + City pills on major visited hubs (always shown in 3D & on 2D ending)
      if (settings.showPlaceNames && track.majorStops.length > 0 && (is3d || state.isEnding)) {
        drawMajorStopPills(
          ctx,
          w,
          h,
          scale,
          track.majorStops,
          state,
          project,
          isVisible,
          is3d || theme.isDark,
        );
      }

      // 5. Moving vehicle / character pin during playback, OR subtle Start/End markers on 2D ending
      if (!state.isEnding) {
        if (isVisible(state.lat, state.lng)) {
          const [mx, my] = project(state.lat, state.lng, state.altitude);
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
            is3d,
          });
        }
      } else if (!is3d) {
        const dotAlpha = Math.min(1, state.endingProgress * 2.6);
        const [sxPt, syPt] = project(track.startPoint.lat, track.startPoint.lng);
        const [exPt, eyPt] = project(track.endPoint.lat, track.endPoint.lng);
        drawEndpointDot(ctx, sxPt, syPt, '#0f172a', scale, dotAlpha);
        drawEndpointDot(ctx, exPt, eyPt, theme.accentColor, scale, dotAlpha);
      }

      // 5b. Fixed, rock-solid photo card docked neatly in the lower screen above the HUD —
      //     stays completely still so the photo is easy to see while the map & character keep moving above!
      if (!state.isEnding && state.activePhotoShowcase) {
        drawFixedBottomPhotoCard(
          ctx,
          w,
          h,
          scale,
          state.activePhotoShowcase,
          state.photoShowcaseProgress,
          settings,
          lang,
        );
      }
    }

    // 6. Live playback HUD (stays crisp & unobstructed while photo floats cleanly above the pin)
    const hudAlpha = state.isEnding ? Math.max(0, 1 - state.endingProgress * 4.2) : 1;
    if (hudAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = hudAlpha;
      drawVideoHud(ctx, w, h, scale, state, track, settings, theme, lang, is3d);
      ctx.restore();
    }

    // 7. Humanized Editorial Ending Summary (clean title above, 4-column typographic stats below, NO boxy card!)
    if (state.isEnding) {
      drawEditorialEndingSummary(
        ctx,
        w,
        h,
        scale,
        state.endingProgress,
        track,
        settings,
        theme,
        lang,
        is3d,
      );
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.map.remove();
  }
}

function drawSpaceBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: FrameState,
): void {
  // Smoothly blend from deep cosmic space during travel to soft charcoal matte (#16181e) on ending
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.08, w * 0.5, h * 0.48, Math.max(w, h) * 0.78);
  if (state.isEnding) {
    grad.addColorStop(0, '#181c26');
    grad.addColorStop(0.65, '#13151b');
    grad.addColorStop(1, '#0e1015');
  } else {
    grad.addColorStop(0, '#0a1226');
    grad.addColorStop(0.55, '#060913');
    grad.addColorStop(1, '#03050b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle stars (gently parallax-shifted by globe longitude; dimmed on the matte ending frame)
  const starOpacityScale = state.isEnding ? Math.max(0.18, 1 - state.endingProgress * 0.85) : 1;
  const shiftX = ((state.cameraCenter.lng / 360) % 1 + 1) % 1;
  ctx.save();
  for (const s of STARS) {
    const sx = ((s.x - shiftX * 0.25 + 1) % 1) * w;
    const sy = s.y * h;
    const twinkle = 0.7 + 0.3 * Math.sin(state.sec * 2.1 + s.twinkleOffset);
    ctx.globalAlpha = s.alpha * twinkle * starOpacityScale;
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSegmentTrail(
  ctx: CanvasRenderingContext2D,
  points: Array<{ lat: number; lng: number; progress: number; altitude: number }>,
  progressLimit: number,
  project: (lat: number, lng: number, altitude?: number) => [number, number],
  isVisible: (lat: number, lng: number) => boolean,
  color: string,
  isFlight: boolean,
  isActive: boolean,
  lineStyle: 'light' | 'normal',
  is3d: boolean,
  scale: number,
): void {
  if (points.length < 2 || progressLimit <= 0) return;

  // Build visible polylines (splitting if a 3D globe route wraps behind the horizon)
  const polylines: Array<Array<[number, number]>> = [];
  let currentLine: Array<[number, number]> = [];

  const pushPoint = (lat: number, lng: number, alt: number) => {
    if (!isVisible(lat, lng)) {
      if (currentLine.length >= 2) polylines.push(currentLine);
      currentLine = [];
      return;
    }
    const pt = project(lat, lng, alt);
    currentLine.push(pt);
  };

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.progress <= progressLimit) {
      pushPoint(p.lat, p.lng, p.altitude);
    } else {
      if (i > 0) {
        const prev = points[i - 1];
        const span = Math.max(1e-6, p.progress - prev.progress);
        const t = Math.max(0, Math.min(1, (progressLimit - prev.progress) / span));
        const lat = prev.lat + (p.lat - prev.lat) * t;
        const lng = prev.lng + (p.lng - prev.lng) * t;
        const alt = prev.altitude + (p.altitude - prev.altitude) * t;
        pushPoint(lat, lng, alt);
      }
      break;
    }
  }
  if (currentLine.length >= 2) polylines.push(currentLine);
  if (polylines.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const coords of polylines) {
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(coords[0][0], coords[0][1]);
      for (let i = 1; i < coords.length; i++) {
        ctx.lineTo(coords[i][0], coords[i][1]);
      }
    };

    if (lineStyle === 'light') {
      // 1. Light line: luminous glowing neon beam with soft aura + bright white core
      trace();
      ctx.strokeStyle = hexToRgba(color, isActive ? 0.54 : 0.34);
      ctx.lineWidth = (isActive ? 13 : 8.5) * scale;
      ctx.stroke();

      trace();
      ctx.strokeStyle = hexToRgba(color, isActive ? 0.98 : 0.86);
      ctx.lineWidth = (isActive ? 4.8 : 3.2) * scale;
      ctx.stroke();

      trace();
      if (isFlight && !is3d) {
        ctx.setLineDash([10 * scale, 7 * scale]);
      }
      ctx.strokeStyle = isActive ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.7)';
      ctx.lineWidth = (isActive ? 2.0 : 1.2) * scale;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // 2. Normal line: crisp, clean solid route line without heavy neon bloom
      trace();
      ctx.strokeStyle = is3d ? 'rgba(0, 0, 0, 0.35)' : 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = (isActive ? 6.2 : 4.6) * scale;
      ctx.stroke();

      trace();
      if (isFlight && !is3d) {
        ctx.setLineDash([9 * scale, 6 * scale]);
      }
      ctx.strokeStyle = hexToRgba(color, isActive ? 1.0 : 0.86);
      ctx.lineWidth = (isActive ? 3.8 : 2.8) * scale;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.restore();
}

function drawMajorStopPills(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  stops: MajorStop[],
  state: FrameState,
  project: (lat: number, lng: number, altitude?: number) => [number, number],
  isVisible: (lat: number, lng: number) => boolean,
  darkSurface: boolean,
): void {
  const fontStack =
    '"Inter", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const safeTop = h * 0.19;
  const safeBottom = h * 0.79;
  const safeSide = 22 * scale;
  const maxPills = state.isEnding ? 8 : 5;
  let drawn = 0;

  ctx.save();
  const fontSize = Math.round(15 * scale);
  ctx.font = `600 ${fontSize}px ${fontStack}`;

  for (const stop of stops) {
    if (drawn >= maxPills) break;
    // During playback, reveal stops once the journey reaches them
    if (!state.isEnding && stop.firstSeenTime > state.realTime + 3_600_000) continue;
    if (!isVisible(stop.lat, stop.lng)) continue;

    const [px, py] = project(stop.lat, stop.lng, 0);
    if (px < safeSide || px > w - safeSide || py < safeTop || py > safeBottom) continue;

    const label = `${stop.flag} ${stop.city}`;
    const textW = ctx.measureText(label).width;
    const pillW = textW + 20 * scale;
    const pillH = 28 * scale;

    // Try placing pill right above the dot, or right/left if near edge
    let bx = px - pillW / 2;
    let by = py - pillH - 9 * scale;
    if (bx < safeSide) bx = safeSide;
    if (bx + pillW > w - safeSide) bx = w - safeSide - pillW;
    if (by < safeTop) by = py + 11 * scale;

    const box = { x1: bx - 4 * scale, y1: by - 4 * scale, x2: bx + pillW + 4 * scale, y2: by + pillH + 4 * scale };
    const overlaps = placedBoxes.some(
      (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2),
    );
    if (overlaps) continue;
    placedBoxes.push(box);

    const alpha = state.isEnding ? Math.min(1, state.endingProgress * 2.5) : 0.94;
    ctx.globalAlpha = alpha;

    // Glowing anchor dot on the map/globe
    ctx.beginPath();
    ctx.arc(px, py, 6.5 * scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 3.2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Compact dark frosted pill (just like the reference JPG & MP4!)
    ctx.fillStyle = darkSurface ? 'rgba(15, 20, 32, 0.72)' : 'rgba(15, 23, 42, 0.76)';
    fillRoundedRect(ctx, bx, by, pillW, pillH, pillH / 2);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    strokeRoundedRect(ctx, bx, by, pillW, pillH, pillH / 2);

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + pillW / 2, by + pillH / 2 + 0.5 * scale);
    drawn++;
  }

  ctx.restore();
}

function drawEdgeScrims(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scrimColor: string,
): void {
  const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.22);
  topGrad.addColorStop(0, scrimColor);
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h * 0.22);

  const botGrad = ctx.createLinearGradient(0, h * 0.76, 0, h);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(1, scrimColor);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h * 0.76, w, h * 0.24);
}

/**
 * Clean, understated live playback HUD — floating editorial typography over soft edge scrims
 * instead of heavy bordered boxes.
 */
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
  is3d: boolean,
): void {
  const tr = TRANSLATIONS[lang];
  const pad = 30 * scale;
  const fontStack =
    '"Inter", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const onDark = is3d || theme.isDark;
  const primaryText = onDark ? '#f8fafc' : '#0f172a';
  const secondaryText = onDark ? 'rgba(226, 232, 240, 0.82)' : 'rgba(15, 23, 42, 0.72)';
  const textShadow = onDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(255, 255, 255, 0.88)';

  // Top Title + optional @handle (clean floating typography)
  const titleText = settings.title.trim();
  const handleText = settings.handle.trim();
  if (titleText || handleText) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = textShadow;
    ctx.shadowBlur = 14 * scale;
    let topY = pad * 1.6;
    if (titleText) {
      ctx.font = `700 ${Math.round(28 * scale)}px ${fontStack}`;
      ctx.fillStyle = primaryText;
      ctx.fillText(titleText, w / 2, topY, w - pad * 2);
      topY += 28 * scale;
    }
    if (handleText) {
      ctx.font = `500 ${Math.round(15 * scale)}px ${fontStack}`;
      ctx.fillStyle = secondaryText;
      ctx.fillText(handleText, w / 2, topY, w - pad * 2);
    }
    ctx.restore();
  }

  // Bottom bar: left = Flag + City / Date + Mode, right = Animated Distance
  const bottomY = h - pad * 1.15;
  const displayMode = resolveDisplayMode(state.mode, settings.markerStyle);
  const activeSegGroup =
    state.activeSegmentIndex >= 0 && state.activeSegmentIndex < track.segments.length
      ? track.segments[state.activeSegmentIndex].tripGroupIndex
      : 0;
  const modeColor = getTrailColor(
    displayMode,
    theme,
    settings.trailColorMode,
    activeSegGroup,
    settings.colorSeed,
  );
  const modeLabel = tr.modes[displayMode] ?? tr.modes.unknown;
  const cityInfo = settings.showPlaceNames
    ? lookupNearestCity(state.lat, state.lng, lang)
    : null;

  ctx.save();
  ctx.shadowColor = textShadow;
  ctx.shadowBlur = 12 * scale;
  ctx.textBaseline = 'middle';

  // Bottom-left primary label
  ctx.textAlign = 'left';
  const primaryLeft = cityInfo
    ? `${cityInfo.flag} ${cityInfo.label}`
    : !settings.hideDates
      ? formatShortDate(state.realTime, lang)
      : modeLabel;
  ctx.font = `700 ${Math.round(22 * scale)}px ${fontStack}`;
  ctx.fillStyle = primaryText;
  ctx.fillText(primaryLeft, pad, bottomY - 40 * scale, w * 0.62);

  // Bottom-left quiet metadata line (colored dot + mode · date)
  const metaY = bottomY - 16 * scale;
  ctx.beginPath();
  ctx.arc(pad + 5 * scale, metaY, 4 * scale, 0, Math.PI * 2);
  ctx.fillStyle = modeColor;
  ctx.fill();

  const metaText =
    cityInfo && !settings.hideDates
      ? `${modeLabel}  ·  ${formatShortDate(state.realTime, lang)}`
      : modeLabel;
  ctx.font = `600 ${Math.round(14.5 * scale)}px ${fontStack}`;
  ctx.fillStyle = secondaryText;
  ctx.fillText(metaText, pad + 16 * scale, metaY + 0.5 * scale, w * 0.56);

  // Bottom-right odometer
  const rightX = w - pad;
  ctx.textAlign = 'right';
  ctx.font = `800 ${Math.round(28 * scale)}px ${fontStack}`;
  ctx.fillStyle = primaryText;
  ctx.fillText(formatNumber(state.cumulativeKm, lang), rightX, bottomY - 40 * scale);

  ctx.font = `600 ${Math.round(12.5 * scale)}px ${fontStack}`;
  ctx.fillStyle = secondaryText;
  ctx.fillText(tr.kmUnit.toUpperCase(), rightX, bottomY - 16 * scale);
  ctx.restore();

  // Subtle ultra-thin progress bar along very bottom
  const barY = h - 12 * scale;
  const barH = 3 * scale;
  const barW = w - pad * 2;
  const progress = Math.max(
    0,
    Math.min(1, state.sec / Math.max(0.1, track.playbackDurationSec)),
  );
  ctx.fillStyle = onDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)';
  fillRoundedRect(ctx, pad, barY, barW, barH, barH / 2);
  ctx.fillStyle = modeColor;
  fillRoundedRect(ctx, pad, barY, Math.max(barH, barW * progress), barH, barH / 2);
}

function drawEndpointDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ringColor: string,
  scale: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 8 * scale;

  ctx.beginPath();
  ctx.arc(x, y, 10 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, 7 * scale, 0, Math.PI * 2);
  ctx.fillStyle = ringColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, 2.8 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

/**
 * Humanized, editorial "Travel Wrapped" ending summary inspired directly by the user's reference JPG:
 * - No boxy rounded card, no top orange bar, no bordered spreadsheet grid, no "(APPROX.)" clutter
 * - Clean bold title + quiet subtitle at top over a feathered wash
 * - Unobstructed 2D map or glowing 3D Earth globe with floating flag + city pills in the center
 * - Balanced 4-column typographic stat strip (PLACES · FLIGHTS/TRIPS · COUNTRIES · KM) at the bottom
 */
/**
 * Draws a rock-solid stationary Polaroid memory card docked cleanly in the lower screen
 * (centered just above the bottom HUD) so the image is crisp and easy to view while the
 * character and route keep moving unobstructed across the map above.
 */
function drawFixedBottomPhotoCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  showcase: PhotoShowcaseEvent,
  progress: number,
  settings: VideoSettings,
  lang: Lang,
): void {
  const photos = showcase.photos;
  if (photos.length === 0) return;

  const fontStack =
    '"Inter", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  // Smooth fade + gentle slide-up on entry (0..0.14), completely STILL in the middle, soft fade-out (0.86..1.0)
  const enterT = Math.min(1, progress / 0.14);
  const exitT = progress > 0.86 ? Math.max(0, (1 - progress) / 0.14) : 1;
  const enterEase = 1 - Math.pow(1 - enterT, 3);
  const exitEase = 1 - Math.pow(1 - exitT, 2);
  const alpha = Math.min(enterEase, exitEase);
  if (alpha <= 0.01) return;

  // Active photo + subtle crossfade when multiple photos are attached to the trip
  const count = photos.length;
  const scaledPos = progress * count;
  const photoIdx = Math.min(count - 1, Math.floor(scaledPos));
  const localT = Math.max(0, Math.min(1, scaledPos - photoIdx));
  const nextIdx = Math.min(count - 1, photoIdx + 1);
  const crossfade =
    count > 1 && photoIdx < count - 1 && localT > 0.8 ? (localT - 0.8) / 0.2 : 0;

  const img = photos[photoIdx].image;
  const natW = Math.max(1, img.naturalWidth || img.width || 1);
  const natH = Math.max(1, img.naturalHeight || img.height || 1);
  const targetAspect = Math.max(0.75, Math.min(1.65, natW / natH));

  const isPortrait = h > w * 1.15;
  const isWide = w > h * 1.15;

  // Comfortable, easy-to-see sizing docked in the lower screen without blocking the main map above
  const maxPhotoW = isPortrait ? w * 0.56 : isWide ? w * 0.28 : w * 0.44;
  const maxPhotoH = isPortrait ? h * 0.24 : isWide ? h * 0.34 : h * 0.3;

  let photoW = maxPhotoW;
  let photoH = photoW / targetAspect;
  if (photoH > maxPhotoH) {
    photoH = maxPhotoH;
    photoW = photoH * targetAspect;
  }

  const sideMat = Math.round(8 * scale);
  const bottomMat = Math.round(32 * scale);
  const cardW = photoW + sideMat * 2;
  const cardH = photoH + sideMat + bottomMat;
  const cardR = 16 * scale;
  const innerR = 10 * scale;

  // Fixed centered position right above the bottom city/km HUD bar
  const slideY = (1 - enterEase) * 18 * scale + (1 - exitEase) * 10 * scale;
  const cardX = (w - cardW) / 2;
  const cardY = h - 106 * scale - cardH + slideY;

  ctx.save();
  ctx.globalAlpha = alpha;

  // 1. Clean white Polaroid mat with soft deep drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.42)';
  ctx.shadowBlur = 28 * scale;
  ctx.shadowOffsetY = 10 * scale;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
  fillRoundedRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.restore();

  // 2. Crisp cover-cropped photo inside rounded clip (still and sharp!)
  const innerX = cardX + sideMat;
  const innerY = cardY + sideMat;
  ctx.save();
  const rad = Math.min(innerR, photoW / 2, photoH / 2);
  ctx.beginPath();
  ctx.moveTo(innerX + rad, innerY);
  ctx.lineTo(innerX + photoW - rad, innerY);
  ctx.quadraticCurveTo(innerX + photoW, innerY, innerX + photoW, innerY + rad);
  ctx.lineTo(innerX + photoW, innerY + photoH - rad);
  ctx.quadraticCurveTo(innerX + photoW, innerY + photoH, innerX + photoW - rad, innerY + photoH);
  ctx.lineTo(innerX + rad, innerY + photoH);
  ctx.quadraticCurveTo(innerX, innerY + photoH, innerX, innerY + photoH - rad);
  ctx.lineTo(innerX, innerY + rad);
  ctx.quadraticCurveTo(innerX, innerY, innerX + rad, innerY);
  ctx.closePath();
  ctx.clip();

  const drawCover = (imageEl: HTMLImageElement, imgAlpha: number) => {
    const iw = Math.max(1, imageEl.naturalWidth || imageEl.width || 1);
    const ih = Math.max(1, imageEl.naturalHeight || imageEl.height || 1);
    const coverScale = Math.max(photoW / iw, photoH / ih);
    const dw = iw * coverScale;
    const dh = ih * coverScale;
    const dx = innerX + (photoW - dw) / 2;
    const dy = innerY + (photoH - dh) / 2;
    ctx.save();
    ctx.globalAlpha = alpha * imgAlpha;
    ctx.drawImage(imageEl, dx, dy, dw, dh);
    ctx.restore();
  };

  drawCover(img, 1);
  if (crossfade > 0 && nextIdx !== photoIdx) {
    drawCover(photos[nextIdx].image, crossfade);
  }
  ctx.restore();

  // 3. Clean caption on the bottom mat (Flag + City + optional date + multi-photo dots)
  const capY = innerY + photoH + bottomMat / 2;
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(13.5 * scale)}px ${fontStack}`;
  ctx.fillStyle = '#0f172a';

  const dateTag = !settings.hideDates
    ? showcase.durationDays <= 1
      ? ` · ${formatMonthDay(showcase.startTime, lang)}`
      : ` · ${formatMonthDay(showcase.startTime, lang)} – ${formatMonthDay(showcase.endTime, lang)}`
    : '';
  const captionText = `${showcase.flag} ${showcase.city}${dateTag}`;

  if (count > 1) {
    ctx.textAlign = 'left';
    ctx.fillText(captionText, innerX + 4 * scale, capY, photoW - count * 10 * scale - 10 * scale);
    const dotGap = 9 * scale;
    const rightStart = innerX + photoW - 5 * scale - (count - 1) * dotGap;
    for (let i = 0; i < count; i++) {
      ctx.beginPath();
      ctx.arc(rightStart + i * dotGap, capY, (i === photoIdx ? 3.2 : 2.2) * scale, 0, Math.PI * 2);
      ctx.fillStyle = i === photoIdx ? '#0f172a' : 'rgba(15, 23, 42, 0.25)';
      ctx.fill();
    }
  } else {
    ctx.textAlign = 'center';
    ctx.fillText(captionText, cardX + cardW / 2, capY, photoW - 6 * scale);
  }

  ctx.restore();
}

function drawEditorialEndingSummary(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scale: number,
  progress: number,
  track: AnimationTrack,
  settings: VideoSettings,
  theme: FilmTheme,
  lang: Lang,
  is3d: boolean,
): void {
  const tr = TRANSLATIONS[lang];
  const fade = Math.min(1, progress * 2.8);
  const ease = 1 - Math.pow(1 - fade, 3);
  const fontStack =
    '"Inter", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  const isPortrait = h > w * 1.15;
  const onDark = is3d || theme.isDark;

  const scrimSolid = is3d
    ? 'rgba(16, 18, 24, 0.94)'
    : theme.isDark
      ? 'rgba(11, 15, 28, 0.92)'
      : 'rgba(250, 249, 246, 0.94)';
  const scrimMid = is3d
    ? 'rgba(16, 18, 24, 0.65)'
    : theme.isDark
      ? 'rgba(11, 15, 28, 0.65)'
      : 'rgba(250, 249, 246, 0.7)';

  const textPrimary = onDark ? '#f8fafc' : '#111827';
  const textSecondary = onDark ? 'rgba(226, 232, 240, 0.72)' : 'rgba(17, 24, 39, 0.62)';
  const textLabel = onDark ? 'rgba(203, 213, 225, 0.68)' : 'rgba(17, 24, 39, 0.56)';

  ctx.save();
  ctx.globalAlpha = ease;

  // 1. Soft top gradient wash for editorial header (feathers seamlessly into the map/space)
  const topH = isPortrait ? h * 0.21 : h * 0.2;
  const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
  topGrad.addColorStop(0, scrimSolid);
  topGrad.addColorStop(0.58, scrimMid);
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, topH);

  // Title (confident, clean editorial type — uppercase in English for crisp Wrapped feel)
  const rawTitle = settings.title.trim() || tr.titlePlaceholder;
  const displayTitle = lang === 'en' ? rawTitle.toUpperCase() : rawTitle;
  const titleSize = Math.round((isPortrait ? 40 : 32) * scale);
  const titleY = isPortrait ? h * 0.088 : h * 0.075;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${titleSize}px ${fontStack}`;
  ctx.fillStyle = textPrimary;
  ctx.fillText(displayTitle, w / 2, titleY, w - 68 * scale);

  // Quiet subtitle directly underneath (handle and/or clean date span — no pill, no lines!)
  const subtitleParts: string[] = [];
  if (settings.handle.trim()) {
    subtitleParts.push(settings.handle.trim());
  }
  if (!settings.hideDates) {
    const startYear = new Date(track.startTime).getFullYear();
    const endYear = new Date(track.endTime).getFullYear();
    const dateSpan =
      startYear === endYear
        ? `${formatMonthDay(track.startTime, lang)} – ${formatShortDate(track.endTime, lang)}`
        : `${formatShortDate(track.startTime, lang)} – ${formatShortDate(track.endTime, lang)}`;
    subtitleParts.push(dateSpan);
  }

  if (subtitleParts.length > 0) {
    const subSize = Math.round((isPortrait ? 19 : 16) * scale);
    ctx.font = `500 ${subSize}px ${fontStack}`;
    ctx.fillStyle = textSecondary;
    ctx.fillText(
      subtitleParts.join('  ·  '),
      w / 2,
      titleY + (isPortrait ? 38 : 30) * scale,
      w - 72 * scale,
    );
  }

  // 2. Soft bottom gradient wash — zero box edges, blends naturally into the canvas!
  const botH = isPortrait ? h * 0.25 : h * 0.27;
  const botY = h - botH;
  const botGrad = ctx.createLinearGradient(0, botY, 0, h);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(0.36, scrimMid);
  botGrad.addColorStop(0.76, scrimSolid);
  botGrad.addColorStop(1, scrimSolid);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, botY, w, botH);

  // 3. Clean 4-column typographic stat strip (identical rhythm to the attached JPG reference!)
  const slideY = (1 - ease) * 18 * scale;
  const numY = h - (isPortrait ? h * 0.115 : h * 0.135) + slideY;
  const labelY = numY + (isPortrait ? 32 : 26) * scale;

  const hasFlights = track.flightCount > 0;
  const statsCols = [
    {
      value: formatNumber(track.placesCount, lang),
      label: tr.wrappedPlaces,
    },
    {
      value: formatNumber(hasFlights ? track.flightCount : track.tripCount, lang),
      label: hasFlights ? tr.wrappedFlights : tr.wrappedTrips,
    },
    {
      value: formatNumber(Math.max(1, track.countries.length), lang),
      label: tr.wrappedCountries,
    },
    {
      value: formatNumber(track.totalDistanceKm, lang),
      label: tr.wrappedKm,
    },
  ];

  // Give slightly more horizontal room to the 4th column (KM can be 5-6 digits like 125,785)
  const padX = (isPortrait ? 28 : 56) * scale;
  const usableW = w - padX * 2;
  const colWeights = [0.21, 0.22, 0.24, 0.33];
  let cursorX = padX;

  const numFontSize = Math.round((isPortrait ? 38 : 32) * scale);
  const labelFontSize = Math.round((isPortrait ? 12.5 : 11.5) * scale);

  for (let i = 0; i < statsCols.length; i++) {
    const colW = usableW * colWeights[i];
    const cx = cursorX + colW / 2;
    const col = statsCols[i];

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp bold numeral
    ctx.font = `800 ${numFontSize}px ${fontStack}`;
    ctx.fillStyle = textPrimary;
    ctx.fillText(col.value, cx, numY, colW - 8 * scale);

    // Wide-tracked quiet uppercase label underneath
    ctx.font = `600 ${labelFontSize}px ${fontStack}`;
    ctx.fillStyle = textLabel;
    const trackedLabel =
      lang === 'en' ? col.label.toUpperCase().split('').join('\u200A') : col.label;
    ctx.fillText(trackedLabel, cx, labelY, colW - 4 * scale);

    cursorX += colW;
  }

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
