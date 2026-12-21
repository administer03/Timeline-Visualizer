import type { LatLng } from '../data/types';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Initial compass bearing in degrees [0, 360) where 0 = North, 90 = East.
 */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;
}

/**
 * Generates intermediate points along a great-circle arc between a and b,
 * with a gentle visual curve offset for mid-range flights so flight paths feel dynamic.
 */
export function interpolateGeodesic(
  a: LatLng,
  b: LatLng,
  steps: number,
): LatLng[] {
  const lat1 = a.lat * DEG_TO_RAD;
  const lng1 = a.lng * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const lng2 = b.lng * DEG_TO_RAD;

  const x1 = Math.cos(lat1) * Math.cos(lng1);
  const y1 = Math.cos(lat1) * Math.sin(lng1);
  const z1 = Math.sin(lat1);

  const x2 = Math.cos(lat2) * Math.cos(lng2);
  const y2 = Math.cos(lat2) * Math.sin(lng2);
  const z2 = Math.sin(lat2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);

  const pts: LatLng[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    if (omega < 1e-6) {
      pts.push({
        lat: a.lat + (b.lat - a.lat) * f,
        lng: a.lng + (b.lng - a.lng) * f,
      });
      continue;
    }
    const sinOmega = Math.sin(omega);
    const s1 = Math.sin((1 - f) * omega) / sinOmega;
    const s2 = Math.sin(f * omega) / sinOmega;
    const x = s1 * x1 + s2 * x2;
    const y = s1 * y1 + s2 * y2;
    const z = s1 * z1 + s2 * z2;
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) * RAD_TO_DEG;
    const lng = Math.atan2(y, x) * RAD_TO_DEG;
    pts.push({ lat, lng });
  }
  return pts;
}

/**
 * Move a point by distanceKm along bearingDeg.
 */
export function offsetPoint(origin: LatLng, distanceKm: number, bearing: number): LatLng {
  const angDist = distanceKm / EARTH_RADIUS_KM;
  const brng = bearing * DEG_TO_RAD;
  const lat1 = origin.lat * DEG_TO_RAD;
  const lng1 = origin.lng * DEG_TO_RAD;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angDist) +
      Math.cos(lat1) * Math.sin(angDist) * Math.cos(brng),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angDist) * Math.cos(lat1),
      Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2),
    );

  return {
    lat: lat2 * RAD_TO_DEG,
    lng: ((((lng2 * RAD_TO_DEG) + 540) % 360) - 180),
  };
}

export function lerpAngleDeg(from: number, to: number, t: number): number {
  let diff = ((to - from + 540) % 360) - 180;
  return (from + diff * t + 360) % 360;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Compute ideal MapLibre zoom level to show a geographic span in km nicely inside a viewport.
 */
export function zoomForSpanKm(spanKm: number, viewportMinPx: number): number {
  if (spanKm < 0.8) return 14.2;
  const kmPerPx = Math.max(0.005, (spanKm * 1.45) / Math.max(240, viewportMinPx));
  // At zoom 0, ~156.543 km/px at equator
  const z = Math.log2(156.543 / kmPerPx);
  return clamp(z, 2.2, 14.5);
}

/**
 * Coarse landmass / island group identifier used to detect physically impossible
 * cross-ocean car/train legs (e.g., Thailand <-> Japan, Thailand <-> Taiwan, Taiwan <-> Japan).
 */
export function getLandmassRegion(pt: LatLng): string {
  const { lat, lng } = pt;

  // Japan (main islands + Okinawa)
  if (lat >= 24.0 && lat <= 46.0 && lng >= 122.8 && lng <= 146.5) {
    // Distinguish Taiwan (lat <= 25.4, lng <= 122.2) handled below
    if (!(lat <= 25.6 && lng <= 122.4)) {
      return 'japan';
    }
  }
  // Taiwan
  if (lat >= 21.7 && lat <= 25.5 && lng >= 119.3 && lng <= 122.2) {
    return 'taiwan';
  }
  // Philippines
  if (lat >= 4.5 && lat <= 21.3 && lng >= 116.5 && lng <= 127.0) {
    return 'philippines';
  }
  // Indonesia / Borneo / Java / Bali / Sumatra
  if (lat >= -11.5 && lat <= 5.8 && lng >= 95.0 && lng <= 141.0) {
    // Exclude Singapore / Peninsular Malaysia (lat >= 1.15, lng >= 99.5 && lng <= 104.6)
    if (!(lat >= 1.1 && lng >= 99.5 && lng <= 104.6)) {
      return 'indonesia';
    }
  }
  // Sri Lanka
  if (lat >= 5.8 && lat <= 10.0 && lng >= 79.5 && lng <= 82.0) {
    return 'sri-lanka';
  }
  // Australia & New Zealand
  if (lat <= -10.0 && lng >= 110.0 && lng <= 180.0) {
    return lng >= 165.0 ? 'new-zealand' : 'australia';
  }
  // UK & Ireland
  if (lat >= 49.8 && lat <= 61.0 && lng >= -11.0 && lng <= 2.0) {
    return 'british-isles';
  }
  // Iceland
  if (lat >= 63.0 && lat <= 67.0 && lng >= -25.0 && lng <= -13.0) {
    return 'iceland';
  }
  // Americas (West of Atlantic)
  if (lng <= -30.0) {
    return lat >= 12.0 ? 'north-america' : 'south-america';
  }
  // Eurasia / Africa mainland
  return 'eurasia-africa';
}

/**
 * Returns true if traveling directly between `a` and `b` crosses an ocean/sea
 * between distinct landmasses where driving a car or taking a train is impossible.
 */
export function isOverseasCrossing(a: LatLng, b: LatLng): boolean {
  const dist = haversineKm(a, b);
  if (dist < 120) return false;
  return getLandmassRegion(a) !== getLandmassRegion(b);
}
