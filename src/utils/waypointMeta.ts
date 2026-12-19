import { MapLayerId, WaypointCategory } from '../types/gpx';

export const COURSE_COLORS = [
  '#16a34a', // Vert (ex: 5 km)
  '#2563eb', // Bleu (ex: 10 km)
  '#ea580c', // Orange (ex: 25 km)
  '#dc2626', // Rouge (ex: 42 km)
  '#9333ea', // Violet (ex: Ultra)
  '#0891b2', // Cyan
  '#d97706', // Ambre
  '#db2777', // Rose
];

export const SEGMENT_COLORS = [
  '#0f766e', // teal-700
  '#ea580c', // orange-600
  '#2563eb', // blue-600
  '#9333ea', // purple-600
  '#dc2626', // red-600
  '#16a34a', // green-600
  '#d97706', // amber-600
  '#db2777', // pink-600
  '#0891b2', // cyan-600
  '#4f46e5', // indigo-600
];

export interface WaypointMeta {
  category: WaypointCategory;
  label: string;
  shortLabel: string;
  defaultName: string;
  group: 'signage' | 'logistics';
  color: string;
  bgColor: string;
  gpxSym: string;
  gpxType: string;
  svgInner: string;
  shape: 'circle' | 'sign_square' | 'sign_circle';
}

export const WAYPOINT_META: Record<WaypointCategory, WaypointMeta> = {
  // === Signalétique aux embranchements ===
  sign_left: {
    category: 'sign_left',
    label: 'Flèche à gauche',
    shortLabel: 'Gauche',
    defaultName: 'Tourner à gauche',
    group: 'signage',
    color: '#ffffff',
    bgColor: '#1d4ed8',
    gpxSym: 'Left',
    gpxType: 'Signalétique - Flèche gauche',
    shape: 'sign_square',
    svgInner:
      '<path d="M18 12H7M7 12l5-5M7 12l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  sign_right: {
    category: 'sign_right',
    label: 'Flèche à droite',
    shortLabel: 'Droite',
    defaultName: 'Tourner à droite',
    group: 'signage',
    color: '#ffffff',
    bgColor: '#1d4ed8',
    gpxSym: 'Right',
    gpxType: 'Signalétique - Flèche droite',
    shape: 'sign_square',
    svgInner:
      '<path d="M6 12h11M17 12l-5-5M17 12l-5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  sign_straight: {
    category: 'sign_straight',
    label: 'Flèche tout droit',
    shortLabel: 'Tout droit',
    defaultName: 'Continuer tout droit',
    group: 'signage',
    color: '#ffffff',
    bgColor: '#1d4ed8',
    gpxSym: 'Straight',
    gpxType: 'Signalétique - Tout droit',
    shape: 'sign_square',
    svgInner:
      '<path d="M12 18V6M12 6l-5 5M12 6l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  sign_no_entry: {
    category: 'sign_no_entry',
    label: 'Sens interdit / Barrage',
    shortLabel: 'Sens interdit',
    defaultName: 'Sens interdit (rubalise)',
    group: 'signage',
    color: '#ffffff',
    bgColor: '#dc2626',
    gpxSym: 'Danger',
    gpxType: 'Signalétique - Sens interdit',
    shape: 'sign_circle',
    svgInner:
      '<rect x="5" y="10" width="14" height="4" rx="1.2" fill="currentColor"/>',
  },
  sign_uturn: {
    category: 'sign_uturn',
    label: 'Demi-tour / Épingle',
    shortLabel: 'Demi-tour',
    defaultName: 'Demi-tour',
    group: 'signage',
    color: '#ffffff',
    bgColor: '#7c3aed',
    gpxSym: 'U-Turn',
    gpxType: 'Signalétique - Demi-tour',
    shape: 'sign_square',
    svgInner:
      '<path d="M16 18v-7a4 4 0 0 0-8 0v4M8 15l-3-3M8 15l3-3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },

  // === Logistique de course ===
  start: {
    category: 'start',
    label: 'Départ',
    shortLabel: 'Départ',
    defaultName: 'Départ',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#16a34a',
    gpxSym: 'Flag, Green',
    gpxType: 'Départ',
    shape: 'circle',
    svgInner:
      '<path d="M7 19V5m0 0l10 3.5L7 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.25"/>',
  },
  finish: {
    category: 'finish',
    label: 'Arrivée',
    shortLabel: 'Arrivée',
    defaultName: 'Arrivée',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#0f172a',
    gpxSym: 'Flag, Red',
    gpxType: 'Arrivée',
    shape: 'circle',
    svgInner:
      '<path d="M6 19V5m0 0h11l-2.5 4L17 13H6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.2"/>',
  },
  aid_water: {
    category: 'aid_water',
    label: 'Ravitaillement liquide',
    shortLabel: 'Ravito eau',
    defaultName: 'Ravitaillement liquide',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#0284c7',
    gpxSym: 'Drinking Water',
    gpxType: 'Ravitaillement liquide',
    shape: 'circle',
    svgInner:
      '<path d="M12 4.5s5.5 6.2 5.5 10a5.5 5.5 0 1 1-11 0c0-3.8 5.5-10 5.5-10z" stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity="0.28"/>',
  },
  aid_food: {
    category: 'aid_food',
    label: 'Ravitaillement solide',
    shortLabel: 'Ravito complet',
    defaultName: 'Ravitaillement solide',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#ea580c',
    gpxSym: 'Food',
    gpxType: 'Ravitaillement solide',
    shape: 'circle',
    svgInner:
      '<path d="M7 5v5a2.5 2.5 0 0 0 5 0V5M9.5 5v14M16 5v14m0-14c2 0 3 2 3 4.5S18 13 16 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  marshal: {
    category: 'marshal',
    label: 'Signaleur / Bénévole',
    shortLabel: 'Signaleur',
    defaultName: 'Poste signaleur',
    group: 'logistics',
    color: '#1e293b',
    bgColor: '#facc15',
    gpxSym: 'Information',
    gpxType: 'Signaleur',
    shape: 'circle',
    svgInner:
      '<circle cx="12" cy="7.5" r="2.5" fill="currentColor"/><path d="M7.5 18.5v-3.5a4.5 4.5 0 0 1 9 0v3.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>',
  },
  cutoff: {
    category: 'cutoff',
    label: 'Barrière horaire',
    shortLabel: 'Barrière H.',
    defaultName: 'Barrière horaire',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#b91c1c',
    gpxSym: 'Bell',
    gpxType: 'Barrière horaire',
    shape: 'circle',
    svgInner:
      '<circle cx="12" cy="12" r="6.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 8.5V12l2.5 2" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>',
  },
  medical: {
    category: 'medical',
    label: 'Poste de secours',
    shortLabel: 'Secours',
    defaultName: 'Poste de secours',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#e11d48',
    gpxSym: 'Medical Facility',
    gpxType: 'Secours',
    shape: 'circle',
    svgInner:
      '<path d="M12 6.5v11M6.5 12h11" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>',
  },
  danger: {
    category: 'danger',
    label: 'Danger / Traversée route',
    shortLabel: 'Danger',
    defaultName: 'Point dangereux',
    group: 'logistics',
    color: '#1e293b',
    bgColor: '#fb923c',
    gpxSym: 'Danger Area',
    gpxType: 'Danger',
    shape: 'circle',
    svgInner:
      '<path d="M12 5L4.5 18h15L12 5z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"/><path d="M12 10v3.5M12 16v.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  },
  checkpoint: {
    category: 'checkpoint',
    label: 'Point de contrôle / POI',
    shortLabel: 'Contrôle',
    defaultName: 'Point de passage',
    group: 'logistics',
    color: '#ffffff',
    bgColor: '#0f766e',
    gpxSym: 'Waypoint',
    gpxType: 'Point de contrôle',
    shape: 'circle',
    svgInner:
      '<circle cx="12" cy="10.5" r="3" fill="currentColor"/><path d="M12 19.5s6-5 6-9a6 6 0 1 0-12 0c0 4 6 9 6 9z" stroke="currentColor" stroke-width="1.8" fill="none"/>',
  },
};

export const SIGNAGE_CATEGORIES: WaypointCategory[] = [
  'sign_left',
  'sign_right',
  'sign_straight',
  'sign_no_entry',
  'sign_uturn',
];

export const LOGISTICS_CATEGORIES: WaypointCategory[] = [
  'start',
  'finish',
  'aid_water',
  'aid_food',
  'marshal',
  'cutoff',
  'medical',
  'danger',
  'checkpoint',
];

export interface MapLayerConfig {
  id: MapLayerId;
  name: string;
  subtitle: string;
  url: string;
  attribution: string;
  maxZoom: number;
  maxNativeZoom?: number;
}

export const MAP_LAYERS: Record<MapLayerId, MapLayerConfig> = {
  ign_plan: {
    id: 'ign_plan',
    name: 'Plan IGN v2 (France)',
    subtitle: 'Sentiers, routes & reliefs — Gratuit Géoplateforme',
    url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    attribution: '&copy; IGN — Géoplateforme (Licence Ouverte)',
    maxZoom: 19,
    maxNativeZoom: 18,
  },
  opentopomap: {
    id: 'opentopomap',
    name: 'OpenTopoMap (Trail)',
    subtitle: 'Courbes de niveau & sentiers mondial',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; OpenStreetMap contributors, SRTM | Style: &copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 18,
    maxNativeZoom: 17,
  },
  osm: {
    id: 'osm',
    name: 'OpenStreetMap (Route)',
    subtitle: 'Carte routière & urbaine standard',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  cyclosm: {
    id: 'cyclosm',
    name: 'CyclOSM (Chemins)',
    subtitle: 'Revêtements, pistes & voies vertes',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors | CyclOSM',
    maxZoom: 19,
    maxNativeZoom: 18,
  },
  ign_ortho: {
    id: 'ign_ortho',
    name: 'IGN Satellite / Ortho (France)',
    subtitle: 'Photos aériennes haute résolution — Gratuit',
    url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
    attribution: '&copy; IGN — Géoplateforme Orthophotos',
    maxZoom: 19,
    maxNativeZoom: 19,
  },
  esri_sat: {
    id: 'esri_sat',
    name: 'Esri Satellite (Monde)',
    subtitle: 'Imagerie satellite mondiale gratuite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
    maxNativeZoom: 18,
  },
};

export interface WaypointIconOptions {
  selected?: boolean;
  colorOverride?: string;
  marshalNumber?: number;
  riskLevel?: 'high' | 'medium';
  badgeLabel?: string;
  coveredColors?: string[];
  incomingBearingDeg?: number;
  outgoingBearingDeg?: number;
}

/**
 * Generates a crisp directional SVG arrow oriented along the true race heading on the map:
 * - Straight: points exactly along outgoingBearingDeg (0° = North, 90° = East, 180° = South, 270° = West)
 * - Left / Right: curved bend entering from incomingBearingDeg and pointing out along outgoingBearingDeg
 * - U-turn: U-turn loop oriented along incomingBearingDeg
 */
function buildOrientedSignageSvg(
  category: WaypointCategory,
  incomingDeg?: number,
  outgoingDeg?: number
): string | null {
  if (category === 'sign_no_entry') return null;
  if (incomingDeg === undefined && outgoingDeg === undefined) return null;

  const inDeg = incomingDeg ?? outgoingDeg ?? 0;
  const outDeg = outgoingDeg ?? incomingDeg ?? 0;

  if (category === 'sign_uturn') {
    // U-turn path drawn for North (0°) approach, rotated to match runner approach heading
    return `<g transform="rotate(${inDeg.toFixed(1)} 12 12)">
      <path d="M15.5 19v-7.5a3.5 3.5 0 0 0-7 0V16.5M8.5 16.5l-2.8-2.8M8.5 16.5l2.8-2.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </g>`;
  }

  let diff = ((outDeg - inDeg + 540) % 360) - 180;

  if (category === 'sign_straight' || Math.abs(diff) < 18) {
    return `<g transform="rotate(${outDeg.toFixed(1)} 12 12)">
      <path d="M12 19V5.5M12 5.5l-4.8 4.8M12 5.5l4.8 4.8" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </g>`;
  }

  // True-angle bent arrow from incoming approach to outgoing race direction
  const toRad = (d: number) => (d * Math.PI) / 180;
  const uxIn = Math.sin(toRad(inDeg));
  const uyIn = -Math.cos(toRad(inDeg));
  const uxOut = Math.sin(toRad(outDeg));
  const uyOut = -Math.cos(toRad(outDeg));

  const ex = 12 - uxIn * 7.2;
  const ey = 12 - uyIn * 7.2;
  const cx = 12 + uxIn * 1.4;
  const cy = 12 + uyIn * 1.4;
  const tx = 12 + uxOut * 7.6;
  const ty = 12 + uyOut * 7.6;

  const wingLen = 4.9;
  const w1Rad = toRad(outDeg + 180 - 38);
  const w2Rad = toRad(outDeg + 180 + 38);
  const w1x = tx + Math.sin(w1Rad) * wingLen;
  const w1y = ty - Math.cos(w1Rad) * wingLen;
  const w2x = tx + Math.sin(w2Rad) * wingLen;
  const w2y = ty - Math.cos(w2Rad) * wingLen;

  return `<path d="M${ex.toFixed(1)} ${ey.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(
    1
  )} ${tx.toFixed(1)} ${ty.toFixed(1)} M${w1x.toFixed(1)} ${w1y.toFixed(
    1
  )} L${tx.toFixed(1)} ${ty.toFixed(1)} L${w2x.toFixed(1)} ${w2y.toFixed(
    1
  )}" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
}

export function createWaypointIconHtml(
  category: WaypointCategory,
  selectedOrOpts: boolean | WaypointIconOptions = false
): string {
  const opts: WaypointIconOptions =
    typeof selectedOrOpts === 'boolean'
      ? { selected: selectedOrOpts }
      : selectedOrOpts;

  const meta = WAYPOINT_META[category];
  const selected = Boolean(opts.selected);

  // Numbered marshal post badge!
  if (category === 'marshal' && opts.marshalNumber !== undefined) {
    const borderCol = opts.riskLevel === 'high' ? '#dc2626' : '#0f172a';
    const ring = selected
      ? 'box-shadow: 0 0 0 3px #ffffff, 0 0 0 5.5px #0f766e, 0 4px 10px rgba(0,0,0,0.4);'
      : 'box-shadow: 0 2px 8px rgba(15,23,42,0.4);';
    const dotsHtml =
      opts.coveredColors && opts.coveredColors.length > 0
        ? `<div style="display:flex;gap:2px;margin-top:2px;background:rgba(15,23,42,0.85);padding:1.5px 4px;border-radius:9999px;border:1px solid #fff;">
            ${opts.coveredColors
              .slice(0, 5)
              .map(
                (c) =>
                  `<span style="width:6px;height:6px;border-radius:9999px;background:${c};display:inline-block;"></span>`
              )
              .join('')}
           </div>`
        : '';

    return `<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
      <div style="min-width:28px;height:28px;padding:0 5px;border-radius:9999px;background:#facc15;color:#0f172a;border:2.5px solid ${borderCol};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;font-family:ui-monospace,monospace;${ring}transition:transform 0.12s ease;">
        S${opts.marshalNumber}
      </div>
      ${dotsHtml}
    </div>`;
  }

  // Course-colored directional arrows (oriented along race bearing!)
  const useCourseColor =
    meta.group === 'signage' &&
    category !== 'sign_no_entry' &&
    Boolean(opts.colorOverride);
  const bg = useCourseColor ? opts.colorOverride! : meta.bgColor;

  const orientedInner =
    meta.group === 'signage'
      ? buildOrientedSignageSvg(
          category,
          opts.incomingBearingDeg,
          opts.outgoingBearingDeg
        )
      : null;

  const ring = selected
    ? 'box-shadow: 0 0 0 3px #ffffff, 0 0 0 5.5px #0f766e, 0 4px 10px rgba(0,0,0,0.35);'
    : 'box-shadow: 0 2px 7px rgba(15,23,42,0.35);';
  const radius = meta.shape === 'sign_square' ? '7px' : '9999px';
  const border =
    meta.category === 'sign_no_entry'
      ? '2.5px solid #ffffff'
      : '2px solid #ffffff';

  const labelPill = opts.badgeLabel
    ? `<div style="margin-top:1px;background:${bg};color:#fff;font-size:9px;font-weight:800;padding:0 4px;border-radius:4px;border:1px solid #fff;white-space:nowrap;line-height:13px;box-shadow:0 1px 3px rgba(0,0,0,0.28);">${opts.badgeLabel}</div>`
    : '';

  return `<div style="display:flex;flex-direction:column;align-items:center;">
    <div style="width:26px;height:26px;border-radius:${radius};background:${bg};color:${meta.color};border:${border};display:flex;align-items:center;justify-content:center;${ring}transition:transform 0.12s ease;">
      <svg viewBox="0 0 24 24" width="16" height="16">${orientedInner ?? meta.svgInner}</svg>
    </div>
    ${labelPill}
  </div>`;
}
