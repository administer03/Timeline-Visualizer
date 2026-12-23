import type { MarkerStyle, TransportMode } from '../data/types';

export interface DrawMarkerOptions {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  mode: TransportMode;
  bearingDeg: number;
  color: string;
  markerStyle: MarkerStyle;
  scale: number;
  altitudeFactor?: number; // 0..1 for flying arc altitude effect
  pulsePhase?: number; // 0..1 continuous animation phase
  is3d?: boolean;
}

export function resolveDisplayMode(
  rawMode: TransportMode,
  markerStyle: MarkerStyle,
): TransportMode {
  if (markerStyle === 'plane-car') {
    return rawMode === 'flying' ? 'flying' : 'car';
  }
  if (markerStyle === 'plane-car-train') {
    if (rawMode === 'flying') return 'flying';
    if (rawMode === 'train' || rawMode === 'subway') return 'train';
    return 'car';
  }
  return rawMode;
}

/**
 * Draws the animated vehicle / character pin at (x, y) on the composite canvas.
 * - Plane renders as a sleek heading-rotated jet with dynamic altitude shadow & size boost.
 * - Car, Train, Bus, Motorcycle, Bike, Ferry, Walker render as crisp high-contrast vector badges
 *   with a directional heading chevron so icons stay upright and immediately recognizable.
 */
export function drawTransportMarker(opts: DrawMarkerOptions): void {
  const {
    ctx,
    x,
    y,
    mode,
    bearingDeg,
    color,
    markerStyle,
    scale,
    altitudeFactor = 0,
    pulsePhase = 0,
    is3d = false,
  } = opts;

  ctx.save();

  // Subtle pulsing beacon ring beneath marker
  const pulseRadius = (24 + pulsePhase * 24) * scale;
  const pulseAlpha = (1 - pulsePhase) * 0.42;
  ctx.beginPath();
  ctx.arc(x, y, pulseRadius, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(color, pulseAlpha);
  ctx.fill();

  if (markerStyle === 'dot') {
    drawMinimalDot(ctx, x, y, bearingDeg, color, scale);
    ctx.restore();
    return;
  }

  if (mode === 'flying') {
    drawAirplane(ctx, x, y, bearingDeg, color, scale, altitudeFactor, is3d);
    ctx.restore();
    return;
  }

  // Directional heading pointer arrow on rim
  const badgeR = 23 * scale;
  const rad = ((bearingDeg - 90) * Math.PI) / 180;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);
  ctx.beginPath();
  ctx.moveTo(badgeR + 11 * scale, 0);
  ctx.lineTo(badgeR - 1 * scale, -7.5 * scale);
  ctx.lineTo(badgeR - 1 * scale, 7.5 * scale);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 8 * scale;
  ctx.fill();
  ctx.restore();

  // Outer shadow + circular badge
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 16 * scale;
  ctx.shadowOffsetY = 4 * scale;
  ctx.beginPath();
  ctx.arc(x, y, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();

  // Crisp white ring border
  ctx.beginPath();
  ctx.arc(x, y, badgeR, 0, Math.PI * 2);
  ctx.lineWidth = 3.4 * scale;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Draw crisp upright vector icon inside badge
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * 1.32, scale * 1.32);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (mode) {
    case 'car':
      drawCarGlyph(ctx);
      break;
    case 'motorcycle':
      drawMotorcycleGlyph(ctx);
      break;
    case 'bus':
      drawBusGlyph(ctx);
      break;
    case 'train':
    case 'subway':
      drawTrainGlyph(ctx);
      break;
    case 'ferry':
      drawFerryGlyph(ctx);
      break;
    case 'cycling':
      drawBikeGlyph(ctx);
      break;
    case 'walking':
      drawWalkerGlyph(ctx);
      break;
    default:
      drawCompassGlyph(ctx);
      break;
  }

  ctx.restore();
  ctx.restore();
}

function drawMinimalDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bearingDeg: number,
  color: string,
  scale: number,
): void {
  const r = 13.5 * scale;
  const rad = ((bearingDeg - 90) * Math.PI) / 180;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rad);
  ctx.beginPath();
  ctx.moveTo(r + 9 * scale, 0);
  ctx.lineTo(r - 1 * scale, -6 * scale);
  ctx.lineTo(r - 1 * scale, 6 * scale);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 18 * scale;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3.5 * scale;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

function drawAirplane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bearingDeg: number,
  color: string,
  scale: number,
  altitudeFactor: number,
  is3d = false,
): void {
  const rad = (bearingDeg * Math.PI) / 180;
  const planeScale = scale * (is3d ? 1.85 + altitudeFactor * 0.65 : 1.65 + altitudeFactor * 0.55);
  const shadowOffset = (is3d ? 12 + altitudeFactor * 26 : 8 + altitudeFactor * 20) * scale;

  const tracePlanePath = (c: CanvasRenderingContext2D) => {
    // Nose points UP (0 deg North)
    c.beginPath();
    c.moveTo(0, -17);
    c.quadraticCurveTo(2.4, -13, 2.5, -6);
    c.lineTo(16, 3);
    c.lineTo(16, 6.2);
    c.lineTo(2.6, 2.2);
    c.lineTo(2.1, 10.5);
    c.lineTo(6.8, 13.8);
    c.lineTo(6.8, 16.2);
    c.lineTo(0, 14);
    c.lineTo(-6.8, 16.2);
    c.lineTo(-6.8, 13.8);
    c.lineTo(-2.1, 10.5);
    c.lineTo(-2.6, 2.2);
    c.lineTo(-16, 6.2);
    c.lineTo(-16, 3);
    c.lineTo(-2.5, -6);
    c.quadraticCurveTo(-2.4, -13, 0, -17);
    c.closePath();
  };

  // Ground altitude shadow
  ctx.save();
  ctx.translate(x + shadowOffset * 0.65, y + shadowOffset);
  ctx.rotate(rad);
  ctx.scale(planeScale * 0.88, planeScale * 0.88);
  tracePlanePath(ctx);
  ctx.fillStyle = is3d ? 'rgba(2, 6, 23, 0.48)' : 'rgba(15, 23, 42, 0.32)';
  ctx.filter = `blur(${Math.max(1, 2.8 * scale)}px)`;
  ctx.fill();
  ctx.restore();

  // Main jet body: crisp pure white airliner in 3D Globe mode (matching reference video), colored badge-jet in 2D
  ctx.save();
  ctx.translate(x, y - altitudeFactor * (is3d ? 10 : 6) * scale);
  ctx.rotate(rad);
  ctx.scale(planeScale, planeScale);
  tracePlanePath(ctx);
  if (is3d) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.stroke();

    // Subtle right-wing shading for 3D depth
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(2.5, -6);
    ctx.lineTo(16, 3);
    ctx.lineTo(16, 6.2);
    ctx.lineTo(2.6, 2.2);
    ctx.lineTo(2.1, 10.5);
    ctx.lineTo(6.8, 13.8);
    ctx.lineTo(6.8, 16.2);
    ctx.lineTo(0, 14);
    ctx.closePath();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fill();

    // Cockpit window
    ctx.beginPath();
    ctx.ellipse(0, -11, 1.3, 2.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
  } else {
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, -9, 1.1, 2.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
  }
  ctx.restore();
}

function drawCarGlyph(ctx: CanvasRenderingContext2D): void {
  // Clean side-front car silhouette
  ctx.beginPath();
  ctx.moveTo(-9, 2);
  ctx.lineTo(-8, -3);
  ctx.lineTo(-5, -7);
  ctx.lineTo(5, -7);
  ctx.lineTo(8, -3);
  ctx.lineTo(9, 2);
  ctx.lineTo(9, 5);
  ctx.lineTo(-9, 5);
  ctx.closePath();
  ctx.fill();

  // Windshield cutout (dark translucent)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.moveTo(-6, -2.5);
  ctx.lineTo(-4, -5.5);
  ctx.lineTo(4, -5.5);
  ctx.lineTo(6, -2.5);
  ctx.closePath();
  ctx.fill();

  // Wheels
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5.5, 5.5, 2.3, 0, Math.PI * 2);
  ctx.arc(5.5, 5.5, 2.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawTrainGlyph(ctx: CanvasRenderingContext2D): void {
  // Rounded train front
  roundRectPath(ctx, -6.5, -8.5, 13, 13.5, 3.2);
  ctx.fill();
  // Window
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  roundRectPath(ctx, -4.5, -6, 9, 5.2, 1.4);
  ctx.fill();
  // Headlights
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.arc(-3.2, 2.2, 1.2, 0, Math.PI * 2);
  ctx.arc(3.2, 2.2, 1.2, 0, Math.PI * 2);
  ctx.fill();
  // Tracks
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-4, 5.5);
  ctx.lineTo(-6.5, 8.8);
  ctx.moveTo(4, 5.5);
  ctx.lineTo(6.5, 8.8);
  ctx.stroke();
}

function drawBusGlyph(ctx: CanvasRenderingContext2D): void {
  roundRectPath(ctx, -7.5, -8, 15, 13, 2.4);
  ctx.fill();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  roundRectPath(ctx, -5.5, -5.8, 11, 5.2, 1);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-4.5, 6.2, 1.8, 0, Math.PI * 2);
  ctx.arc(4.5, 6.2, 1.8, 0, Math.PI * 2);
  ctx.fill();
}

function drawMotorcycleGlyph(ctx: CanvasRenderingContext2D): void {
  ctx.lineWidth = 2;
  // Two wheels
  ctx.beginPath();
  ctx.arc(-6, 4.2, 3.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(6, 4.2, 3.3, 0, Math.PI * 2);
  ctx.stroke();
  // Body + handlebars
  ctx.beginPath();
  ctx.moveTo(-6, 4.2);
  ctx.lineTo(-1, -1.5);
  ctx.lineTo(4, -1.5);
  ctx.lineTo(6, 4.2);
  ctx.moveTo(3, -1.5);
  ctx.lineTo(5.5, -6);
  ctx.lineTo(8, -6);
  ctx.stroke();
}

function drawBikeGlyph(ctx: CanvasRenderingContext2D): void {
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(-5.8, 4, 3.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(5.8, 4, 3.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-5.8, 4);
  ctx.lineTo(-1.2, -2.5);
  ctx.lineTo(4.2, -2.5);
  ctx.lineTo(0, 4);
  ctx.closePath();
  ctx.moveTo(4.2, -2.5);
  ctx.lineTo(5.8, 4);
  ctx.moveTo(3.5, -5);
  ctx.lineTo(6, -5);
  ctx.stroke();
}

function drawFerryGlyph(ctx: CanvasRenderingContext2D): void {
  // Hull
  ctx.beginPath();
  ctx.moveTo(-8.5, 1.5);
  ctx.lineTo(8.5, 1.5);
  ctx.lineTo(6, 6.5);
  ctx.lineTo(-6, 6.5);
  ctx.closePath();
  ctx.fill();
  // Cabin
  roundRectPath(ctx, -4.8, -4.5, 9.6, 5.5, 1.2);
  ctx.fill();
  // Chimney
  ctx.fillRect(-1.5, -7.8, 3, 3.5);
}

function drawWalkerGlyph(ctx: CanvasRenderingContext2D): void {
  // Head
  ctx.beginPath();
  ctx.arc(0.8, -6.8, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Body & limbs
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(0.4, -4);
  ctx.lineTo(-0.4, 1.8);
  // Legs
  ctx.moveTo(-0.4, 1.8);
  ctx.lineTo(-4.2, 7.8);
  ctx.moveTo(-0.4, 1.8);
  ctx.lineTo(4.2, 7.4);
  // Arms
  ctx.moveTo(0.2, -2.6);
  ctx.lineTo(-4.2, 0.8);
  ctx.moveTo(0.2, -2.6);
  ctx.lineTo(4.5, -0.2);
  ctx.stroke();
}

function drawCompassGlyph(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(5, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
