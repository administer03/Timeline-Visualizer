import { finalizeTimeline } from './parser';
import { haversineKm } from '../map/geo';
import type { ParsedTimeline, TimelineTrip, TrackPoint, TransportMode } from './types';

function makeTrip(
  id: string,
  mode: TransportMode,
  startIso: string,
  durationMin: number,
  coords: Array<[number, number]>,
): TimelineTrip {
  const startTime = Date.parse(startIso);
  const endTime = startTime + durationMin * 60_000;
  const points: TrackPoint[] = coords.map(([lat, lng], idx) => ({
    lat,
    lng,
    time:
      coords.length === 1
        ? startTime
        : startTime + ((endTime - startTime) * idx) / (coords.length - 1),
    mode,
  }));
  let dist = 0;
  for (let i = 1; i < points.length; i++) {
    dist += haversineKm(points[i - 1], points[i]);
  }
  return {
    id,
    startTime,
    endTime,
    mode,
    distanceKm: dist,
    points,
    isLongTrip: dist >= 15 || mode === 'flying',
  };
}

/**
 * Compact synthetic multi-mode Asia journey so users can preview the app immediately.
 */
export function createDemoTimeline(): ParsedTimeline {
  const trips: TimelineTrip[] = [
    makeTrip('demo-1', 'car', '2026-01-12T08:30:00+07:00', 45, [
      [13.7465, 100.5347],
      [13.7392, 100.5912],
      [13.7281, 100.6725],
      [13.69, 100.7501],
    ]),
    makeTrip('demo-2', 'flying', '2026-01-12T10:20:00+07:00', 75, [
      [13.69, 100.7501],
      [18.7668, 98.9626],
    ]),
    makeTrip('demo-3', 'motorcycle', '2026-01-13T09:00:00+07:00', 180, [
      [18.7883, 98.9853],
      [18.9212, 98.9381],
      [19.1243, 98.8124],
      [19.2542, 98.6108],
      [19.3582, 98.4405],
    ]),
    makeTrip('demo-4', 'car', '2026-01-15T10:00:00+07:00', 190, [
      [19.3582, 98.4405],
      [19.2102, 98.7124],
      [18.9642, 98.9125],
      [18.7883, 98.9853],
    ]),
    makeTrip('demo-5', 'train', '2026-01-18T17:00:00+07:00', 720, [
      [18.7834, 99.0174],
      [18.2888, 99.4909],
      [17.6201, 100.0993],
      [16.8211, 100.2659],
      [15.703, 100.1372],
      [14.3532, 100.5689],
      [13.8035, 100.5403],
    ]),
    makeTrip('demo-6', 'flying', '2026-03-04T09:15:00+07:00', 225, [
      [13.69, 100.7501],
      [25.0797, 121.2342],
    ]),
    makeTrip('demo-7', 'subway', '2026-03-04T14:30:00+08:00', 40, [
      [25.0797, 121.2342],
      [25.0598, 121.3871],
      [25.0478, 121.517],
      [25.033, 121.5654],
    ]),
    makeTrip('demo-8', 'train', '2026-03-06T08:30:00+08:00', 110, [
      [25.0478, 121.517],
      [24.808, 121.04],
      [24.1119, 120.6157],
      [23.4596, 120.3233],
      [22.6873, 120.3075],
    ]),
    makeTrip('demo-9', 'ferry', '2026-03-07T10:00:00+08:00', 25, [
      [22.6194, 120.2704],
      [22.6114, 120.2673],
      [22.6051, 120.2621],
    ]),
    makeTrip('demo-10', 'flying', '2026-03-10T11:30:00+08:00', 195, [
      [25.0797, 121.2342],
      [35.772, 140.3929],
    ]),
    makeTrip('demo-11', 'train', '2026-03-10T16:15:00+09:00', 60, [
      [35.772, 140.3929],
      [35.6984, 140.022],
      [35.6812, 139.7671],
    ]),
    makeTrip('demo-12', 'walking', '2026-03-11T10:00:00+09:00', 45, [
      [35.658, 139.7016],
      [35.664, 139.6982],
      [35.6702, 139.7026],
      [35.6764, 139.6993],
    ]),
    makeTrip('demo-13', 'train', '2026-03-13T09:00:00+09:00', 135, [
      [35.6812, 139.7671],
      [35.4437, 139.638],
      [35.1815, 136.9066],
      [34.9858, 135.7588],
      [34.7335, 135.5003],
    ]),
    makeTrip('demo-14', 'flying', '2026-03-16T12:00:00+09:00', 360, [
      [34.4347, 135.244],
      [13.69, 100.7501],
    ]),
  ];

  return finalizeTimeline('Demo-Asia-2026.json', 'demo', trips, [
    {
      lat: 13.7465,
      lng: 100.5347,
      startTime: Date.parse('2026-01-01T08:00:00+07:00'),
      endTime: Date.parse('2026-01-12T08:00:00+07:00'),
      placeId: 'demo-bkk',
    },
    {
      lat: 18.7883,
      lng: 98.9853,
      startTime: Date.parse('2026-01-12T12:00:00+07:00'),
      endTime: Date.parse('2026-01-13T08:30:00+07:00'),
      placeId: 'demo-cnx',
    },
    {
      lat: 25.033,
      lng: 121.5654,
      startTime: Date.parse('2026-03-04T15:30:00+08:00'),
      endTime: Date.parse('2026-03-06T08:00:00+08:00'),
      placeId: 'demo-tpe',
    },
    {
      lat: 35.6762,
      lng: 139.6503,
      startTime: Date.parse('2026-03-10T17:30:00+09:00'),
      endTime: Date.parse('2026-03-13T08:30:00+09:00'),
      placeId: 'demo-tyo',
    },
  ]);
}
