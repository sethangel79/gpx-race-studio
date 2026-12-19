import { RouteProfile, TrackPoint } from '../types/gpx';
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
