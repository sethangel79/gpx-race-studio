import { OsmIntersectionNode, RouteProfile, TrackPoint } from '../types/gpx';
import { uid } from './geometry';

function isInMetroFrance(lat: number, lon: number): boolean {
  return lat >= 41.2 && lat <= 51.2 && lon >= -5.3 && lon <= 9.7;
}

/**
 * Free & open-source routing between two points:
 * - Trail profile: BRouter (hiking-mountain -> trekking fallback)
 * - Road profile: OSRM foot public API (-> BRouter shortest fallback)
 */
export async function fetchAutoRoute(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  profile: RouteProfile
): Promise<{ points: TrackPoint[]; engine: string }> {
  if (profile === 'trail') {
    try {
      const pts = await fetchBRouter(from, to, 'hiking-mountain');
      return { points: pts, engine: 'BRouter (Trail / Sentiers)' };
    } catch {
      try {
        const pts = await fetchBRouter(from, to, 'trekking');
        return { points: pts, engine: 'BRouter (Chemins / Trekking)' };
      } catch {
        const pts = await fetchOsrmFoot(from, to);
        return { points: pts, engine: 'OSRM (Piéton)' };
      }
    }
  } else {
    try {
      const pts = await fetchOsrmFoot(from, to);
      return { points: pts, engine: 'OSRM (Route / Piéton)' };
    } catch {
      const pts = await fetchBRouter(from, to, 'shortest');
      return { points: pts, engine: 'BRouter (Route la plus courte)' };
    }
  }
}

async function fetchBRouter(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  brouterProfile: string
): Promise<TrackPoint[]> {
  const url = `https://brouter.de/brouter?lonlats=${from.lon.toFixed(6)},${from.lat.toFixed(
    6
  )}|${to.lon.toFixed(6)},${to.lat.toFixed(6)}&profile=${brouterProfile}&alternativeidx=0&format=geojson`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`BRouter HTTP ${res.status}`);
  }
  const geo = await res.json();
  const coords: number[][] | undefined = geo?.features?.[0]?.geometry?.coordinates;
  if (!coords || coords.length < 2) {
    throw new Error('BRouter: aucun itinéraire trouvé');
  }

  return coords.map((c) => ({
    id: uid('pt'),
    lon: c[0],
    lat: c[1],
    ele: typeof c[2] === 'number' && !Number.isNaN(c[2]) ? c[2] : undefined,
  }));
}

async function fetchOsrmFoot(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number }
): Promise<TrackPoint[]> {
  const url = `https://router.project-osrm.org/route/v1/foot/${from.lon.toFixed(
    6
  )},${from.lat.toFixed(6)};${to.lon.toFixed(6)},${to.lat.toFixed(
    6
  )}?overview=full&geometries=geojson`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`OSRM HTTP ${res.status}`);
  }
  const data = await res.json();
  const coords: number[][] | undefined = data?.routes?.[0]?.geometry?.coordinates;
  if (!coords || coords.length < 2) {
    throw new Error('OSRM: aucun itinéraire trouvé');
  }

  const pts: TrackPoint[] = coords.map((c) => ({
    id: uid('pt'),
    lon: c[0],
    lat: c[1],
  }));

  // Enrich OSRM points with elevation automatically
  try {
    const elevations = await fetchElevationsBatch(pts);
    return pts.map((p, idx) => ({
      ...p,
      ele: elevations[idx] ?? p.ele,
    }));
  } catch {
    return pts;
  }
}

/**
 * Fetches elevations for a list of coordinates using free APIs:
 * 1. IGN Géoplateforme Altimétrie (high precision in France, keyless)
 * 2. Open-Meteo Elevation API (global, fast, free)
 */
export async function fetchElevationsBatch(
  coords: Array<{ lat: number; lon: number }>,
  onProgress?: (done: number, total: number) => void
): Promise<Array<number | undefined>> {
  if (coords.length === 0) return [];
  const results: Array<number | undefined> = new Array(coords.length).fill(undefined);

  const allInFrance = coords.every((c) => isInMetroFrance(c.lat, c.lon));
  const CHUNK_SIZE = 75;

  for (let offset = 0; offset < coords.length; offset += CHUNK_SIZE) {
    const chunk = coords.slice(offset, offset + CHUNK_SIZE);
    let chunkElevs: Array<number | undefined> | null = null;

    if (allInFrance) {
      try {
        chunkElevs = await fetchIgnElevations(chunk);
      } catch {
        chunkElevs = null;
      }
    }

    if (!chunkElevs) {
      try {
        chunkElevs = await fetchOpenMeteoElevations(chunk);
      } catch {
        chunkElevs = chunk.map(() => undefined);
      }
    }

    for (let i = 0; i < chunk.length; i++) {
      results[offset + i] = chunkElevs[i];
    }

    onProgress?.(Math.min(coords.length, offset + chunk.length), coords.length);
  }

  return results;
}

async function fetchIgnElevations(
  coords: Array<{ lat: number; lon: number }>
): Promise<Array<number | undefined>> {
  const lons = coords.map((c) => c.lon.toFixed(6)).join('|');
  const lats = coords.map((c) => c.lat.toFixed(6)).join('|');
  const url = `https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${encodeURIComponent(
    lons
  )}&lat=${encodeURIComponent(lats)}&resource=ign_rge_alti_wld&delimiter=|&indent=false&measures=false&zonly=true`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`IGN Alti HTTP ${res.status}`);
  const data = await res.json();
  const elevs: number[] | undefined = data?.elevations;
  if (!Array.isArray(elevs) || elevs.length !== coords.length) {
    throw new Error('IGN Alti format inattendu');
  }
  return elevs.map((z) => (typeof z === 'number' && z > -1000 ? Math.round(z * 10) / 10 : undefined));
}

async function fetchOpenMeteoElevations(
  coords: Array<{ lat: number; lon: number }>
): Promise<Array<number | undefined>> {
  const lats = coords.map((c) => c.lat.toFixed(5)).join(',');
  const lons = coords.map((c) => c.lon.toFixed(5)).join(',');
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();
  const elevs: number[] | undefined = data?.elevation;
  if (!Array.isArray(elevs) || elevs.length !== coords.length) {
    throw new Error('Open-Meteo format inattendu');
  }
  return elevs.map((z) => (typeof z === 'number' && !Number.isNaN(z) ? Math.round(z * 10) / 10 : undefined));
}

export async function fetchSingleElevation(lat: number, lon: number): Promise<number | undefined> {
  const res = await fetchElevationsBatch([{ lat, lon }]);
  return res[0];
}

const VEHICLE_ROAD_TYPES = new Set([
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'service',
]);

/**
 * Queries the free OpenStreetMap Overpass API to find real road/trail intersections
 * (nodes shared by >= 2 distinct highway ways) inside the tracks' bounding box.
 */
export async function fetchOsmIntersections(
  points: Array<{ lat: number; lon: number }>
): Promise<OsmIntersectionNode[]> {
  if (points.length < 2) return [];

  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;

  for (const p of points) {
    if (p.lat < south) south = p.lat;
    if (p.lat > north) north = p.lat;
    if (p.lon < west) west = p.lon;
    if (p.lon > east) east = p.lon;
  }

  // Pad bbox by ~120m
  const pad = 0.0012;
  south -= pad;
  north += pad;
  west -= pad;
  east += pad;

  // Guard against gigantic bounding boxes (> ~35 km span) to avoid Overpass timeouts
  if (north - south > 0.35 || east - west > 0.45) {
    return [];
  }

  const query = `[out:json][timeout:12];
way["highway"]["highway"!~"proposed|construction|motorway|motorway_link|bus_guideway|raceway"](${south.toFixed(
    5
  )},${west.toFixed(5)},${north.toFixed(5)},${east.toFixed(5)});
out body;
>;
out skel qt;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  let data: {
    elements?: Array<{
      type: string;
      id: number;
      lat?: number;
      lon?: number;
      nodes?: number[];
      tags?: Record<string, string>;
    }>;
  } | null = null;

  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 13000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        data = await res.json();
        break;
      }
    } catch {
      // Try next mirror
    }
  }

  if (!data?.elements) return [];

  const nodeCoords = new Map<number, { lat: number; lon: number }>();
  const nodeUsage = new Map<
    number,
    { count: number; branches: number; types: Set<string>; hasRoad: boolean }
  >();

  for (const el of data.elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodeCoords.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  for (const el of data.elements) {
    if (el.type !== 'way' || !Array.isArray(el.nodes)) continue;
    const hw = el.tags?.highway ?? 'path';
    const isRoad = VEHICLE_ROAD_TYPES.has(hw);

    for (let i = 0; i < el.nodes.length; i++) {
      const nid = el.nodes[i];
      const isEndpoint = i === 0 || i === el.nodes.length - 1;
      // An interior node adds 2 branches (in + out), an endpoint adds 1 branch
      const branchDelta = isEndpoint ? 1 : 2;
      let entry = nodeUsage.get(nid);
      if (!entry) {
        entry = { count: 0, branches: 0, types: new Set<string>(), hasRoad: false };
        nodeUsage.set(nid, entry);
      }
      entry.count += 1;
      entry.branches += branchDelta;
      entry.types.add(hw);
      if (isRoad) entry.hasRoad = true;
    }
  }

  const intersections: OsmIntersectionNode[] = [];
  for (const [nid, info] of nodeUsage.entries()) {
    // True junction: at least 3 outgoing branches (T, Y, X intersection)
    // OR 2 ways meeting where one is a road and the other is a trail/path
    const isTrueJunction =
      info.branches >= 3 || (info.count >= 2 && info.hasRoad && info.types.size >= 2);
    if (!isTrueJunction) continue;

    const coords = nodeCoords.get(nid);
    if (!coords) continue;

    intersections.push({
      id: nid,
      lat: coords.lat,
      lon: coords.lon,
      wayCount: info.branches,
      hasRoad: info.hasRoad,
      highwayTypes: Array.from(info.types),
    });
  }

  return intersections;
}
