import {
  CourseLayer,
  ExportOptions,
  RaceWaypoint,
  TrackPoint,
  TrackSegment,
  WaypointCategory,
} from '../types/gpx';
import { uid } from './geometry';
import { SEGMENT_COLORS, WAYPOINT_META } from './waypointMeta';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function inferWaypointCategory(
  name: string,
  sym: string,
  type: string,
  desc: string
): WaypointCategory {
  const combined = `${name} ${sym} ${type} ${desc}`.toLowerCase();

  if (combined.includes('sens interdit') || combined.includes('barrage') || combined.includes('no entry')) {
    return 'sign_no_entry';
  }
  if (combined.includes('demi-tour') || combined.includes('u-turn') || combined.includes('epingle')) {
    return 'sign_uturn';
  }
  if (combined.includes('gauche') || sym.toLowerCase() === 'left') {
    return 'sign_left';
  }
  if (combined.includes('droite') || sym.toLowerCase() === 'right') {
    return 'sign_right';
  }
  if (combined.includes('tout droit') || sym.toLowerCase() === 'straight') {
    return 'sign_straight';
  }
  if (combined.includes('départ') || combined.includes('depart') || combined.includes('start') || sym.toLowerCase().includes('flag, green')) {
    return 'start';
  }
  if (combined.includes('arrivée') || combined.includes('arrivee') || combined.includes('finish') || sym.toLowerCase().includes('flag, red')) {
    return 'finish';
  }
  if (combined.includes('solide') || combined.includes('food') || combined.includes('repas')) {
    return 'aid_food';
  }
  if (combined.includes('ravito') || combined.includes('ravitaillement') || combined.includes('eau') || combined.includes('water') || combined.includes('liquide')) {
    return 'aid_water';
  }
  if (combined.includes('signaleur') || combined.includes('bénévole') || combined.includes('benevole') || combined.includes('marshal')) {
    return 'marshal';
  }
  if (combined.includes('barrière') || combined.includes('barriere') || combined.includes('cutoff') || combined.includes('horaire')) {
    return 'cutoff';
  }
  if (combined.includes('secours') || combined.includes('médical') || combined.includes('medical') || combined.includes('ambulance')) {
    return 'medical';
  }
  if (combined.includes('danger') || combined.includes('traversée') || combined.includes('route') || combined.includes('prudence')) {
    return 'danger';
  }
  return 'checkpoint';
}

function getChildText(parent: Element, tagName: string): string {
  const el = parent.getElementsByTagName(tagName)[0];
  return el?.textContent?.trim() ?? '';
}

function parsePointsFromElements(elements: HTMLCollectionOf<Element>): TrackPoint[] {
  const pts: TrackPoint[] = [];
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const latStr = el.getAttribute('lat');
    const lonStr = el.getAttribute('lon');
    if (!latStr || !lonStr) continue;
    const lat = parseFloat(latStr);
    const lon = parseFloat(lonStr);
    if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

    const eleText = getChildText(el, 'ele');
    const ele = eleText !== '' ? parseFloat(eleText) : undefined;

    pts.push({
      id: uid('pt'),
      lat,
      lon,
      ele: ele !== undefined && !Number.isNaN(ele) ? ele : undefined,
    });
  }
  return pts;
}

export function parseGpxXml(
  xmlText: string,
  fileName: string,
  colorOffset = 0
): { segments: TrackSegment[]; waypoints: RaceWaypoint[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseErr = doc.querySelector('parsererror');
  if (parseErr) {
    throw new Error(`Le fichier "${fileName}" n'est pas un XML/GPX valide.`);
  }

  const baseFileName = fileName.replace(/\.gpx$/i, '');
  const segments: TrackSegment[] = [];
  let colorIdx = colorOffset;

  // 1. Parse <trk> / <trkseg>
  const trks = doc.getElementsByTagName('trk');
  for (let t = 0; t < trks.length; t++) {
    const trk = trks[t];
    const trkName = getChildText(trk, 'name') || baseFileName;
    const trksegs = trk.getElementsByTagName('trkseg');

    for (let s = 0; s < trksegs.length; s++) {
      const pts = parsePointsFromElements(trksegs[s].getElementsByTagName('trkpt'));
      if (pts.length > 0) {
        const segName =
          trksegs.length > 1 ? `${trkName} (Segment ${s + 1})` : trkName;
        segments.push({
          id: uid('seg'),
          name: segName,
          sourceFile: fileName,
          color: SEGMENT_COLORS[colorIdx % SEGMENT_COLORS.length],
          visible: true,
          points: pts,
        });
        colorIdx++;
      }
    }
  }

  // 2. Fallback or additional <rte> routes
  const rtes = doc.getElementsByTagName('rte');
  for (let r = 0; r < rtes.length; r++) {
    const rte = rtes[r];
    const rteName = getChildText(rte, 'name') || `${baseFileName} (Route ${r + 1})`;
    const pts = parsePointsFromElements(rte.getElementsByTagName('rtept'));
    if (pts.length > 0) {
      segments.push({
        id: uid('seg'),
        name: rteName,
        sourceFile: fileName,
        color: SEGMENT_COLORS[colorIdx % SEGMENT_COLORS.length],
        visible: true,
        points: pts,
      });
      colorIdx++;
    }
  }

  // 3. Parse <wpt> waypoints
  const waypoints: RaceWaypoint[] = [];
  const wpts = doc.getElementsByTagName('wpt');
  for (let w = 0; w < wpts.length; w++) {
    const wpt = wpts[w];
    const lat = parseFloat(wpt.getAttribute('lat') ?? '');
    const lon = parseFloat(wpt.getAttribute('lon') ?? '');
    if (Number.isNaN(lat) || Number.isNaN(lon)) continue;

    const eleText = getChildText(wpt, 'ele');
    const ele = eleText !== '' && !Number.isNaN(parseFloat(eleText)) ? parseFloat(eleText) : undefined;
    const name = getChildText(wpt, 'name') || `Point ${w + 1}`;
    const desc = getChildText(wpt, 'desc') || getChildText(wpt, 'cmt');
    const sym = getChildText(wpt, 'sym');
    const type = getChildText(wpt, 'type');

    waypoints.push({
      id: uid('wpt'),
      lat,
      lon,
      ele,
      name,
      desc,
      category: inferWaypointCategory(name, sym, type, desc),
    });
  }

  if (segments.length === 0 && waypoints.length === 0) {
    throw new Error(`Aucune trace ni waypoint trouvé dans "${fileName}".`);
  }

  return { segments, waypoints };
}

export function generateGpxXml(
  segments: TrackSegment[],
  waypoints: RaceWaypoint[],
  options: ExportOptions,
  allCourses?: CourseLayer[]
): string {
  const nowIso = new Date().toISOString();

  const filteredWaypoints = waypoints.filter((wp) => {
    const group = WAYPOINT_META[wp.category].group;
    if (group === 'signage' && !options.includeSignage) return false;
    if (group === 'logistics' && !options.includeLogistics) return false;
    return true;
  });

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="TraceCourse Studio v01 (Open-Source)"',
    '  xmlns="http://www.topografix.com/GPX/1/1"',
    '  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    '  xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
    '  <metadata>',
    `    <name>${escapeXml(options.courseName || 'Parcours fusionné')}</name>`,
  ];

  if (options.description.trim()) {
    lines.push(`    <desc>${escapeXml(options.description.trim())}</desc>`);
  }
  if (options.author.trim()) {
    lines.push('    <author>');
    lines.push(`      <name>${escapeXml(options.author.trim())}</name>`);
    lines.push('    </author>');
  }
  lines.push(`    <time>${nowIso}</time>`);
  lines.push('  </metadata>');

  // Waypoints sorted by PK when available
  const sortedWpts = [...filteredWaypoints].sort((a, b) => {
    const pkA = a.pkMeters ?? Number.POSITIVE_INFINITY;
    const pkB = b.pkMeters ?? Number.POSITIVE_INFINITY;
    return pkA - pkB;
  });

  for (const wp of sortedWpts) {
    const meta = WAYPOINT_META[wp.category];
    lines.push(`  <wpt lat="${wp.lat.toFixed(6)}" lon="${wp.lon.toFixed(6)}">`);
    if (wp.ele !== undefined && !Number.isNaN(wp.ele)) {
      lines.push(`    <ele>${wp.ele.toFixed(1)}</ele>`);
    }
    lines.push(`    <name>${escapeXml(wp.name)}</name>`);
    if (wp.desc.trim()) {
      lines.push(`    <desc>${escapeXml(wp.desc.trim())}</desc>`);
    }
    lines.push(`    <sym>${escapeXml(meta.gpxSym)}</sym>`);
    lines.push(`    <type>${escapeXml(meta.gpxType)}</type>`);
    lines.push('  </wpt>');
  }

  const writeTrackBlock = (trkName: string, segs: TrackSegment[]) => {
    const visibleSegments = segs.filter((s) => s.visible && s.points.length > 0);
    if (visibleSegments.length === 0) return;

    lines.push('  <trk>');
    lines.push(`    <name>${escapeXml(trkName)}</name>`);

    if (options.mode === 'single_track') {
      lines.push('    <trkseg>');
      let lastLat: number | null = null;
      let lastLon: number | null = null;

      for (const seg of visibleSegments) {
        for (const pt of seg.points) {
          if (
            lastLat !== null &&
            lastLon !== null &&
            Math.abs(pt.lat - lastLat) < 1e-7 &&
            Math.abs(pt.lon - lastLon) < 1e-7
          ) {
            continue;
          }
          lastLat = pt.lat;
          lastLon = pt.lon;
          lines.push(`      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">`);
          if (pt.ele !== undefined && !Number.isNaN(pt.ele)) {
            lines.push(`        <ele>${pt.ele.toFixed(1)}</ele>`);
          }
          lines.push('      </trkpt>');
        }
      }
      lines.push('    </trkseg>');
    } else {
      for (const seg of visibleSegments) {
        lines.push(`    <!-- Segment: ${escapeXml(seg.name)} -->`);
        lines.push('    <trkseg>');
        for (const pt of seg.points) {
          lines.push(`      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}">`);
          if (pt.ele !== undefined && !Number.isNaN(pt.ele)) {
            lines.push(`        <ele>${pt.ele.toFixed(1)}</ele>`);
          }
          lines.push('      </trkpt>');
        }
        lines.push('    </trkseg>');
      }
    }

    lines.push('  </trk>');
  };

  if (options.exportScope === 'all_visible_courses' && allCourses && allCourses.length > 0) {
    for (const c of allCourses) {
      if (!c.visible) continue;
      writeTrackBlock(c.name, c.segments);
    }
  } else {
    writeTrackBlock(options.courseName || 'Parcours fusionné', segments);
  }

  lines.push('</gpx>');
  return lines.join('\n');
}

export function generateRoadbookCsv(
  waypoints: RaceWaypoint[],
  courseName: string,
  courses: CourseLayer[] = []
): string {
  const courseMap = new Map(courses.map((c) => [c.id, c.name]));

  const sorted = [...waypoints].sort((a, b) => {
    const pkA = a.pkMeters ?? Number.POSITIVE_INFINITY;
    const pkB = b.pkMeters ?? Number.POSITIVE_INFINITY;
    return pkA - pkB;
  });

  const csvEscape = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const header = [
    'Événement',
    'N° Signaleur',
    'Parcours concerné(s)',
    'Niveau de risque',
    'PK (km)',
    'Groupe',
    'Type / Signalétique',
    'Libellé',
    'Consignes / Détails',
    'Horaires',
    'Stationnement',
    'Consignes de débalisage',
    'Lien Google Maps',
    'Latitude',
    'Longitude',
    'Altitude (m)',
  ];

  const rows = sorted.map((wp) => {
    const meta = WAYPOINT_META[wp.category];
    const coveredNames =
      wp.coveredCourseIds && wp.coveredCourseIds.length > 0
        ? wp.coveredCourseIds.map((id) => courseMap.get(id) ?? id).join(' + ')
        : wp.courseId
        ? courseMap.get(wp.courseId) ?? ''
        : 'Tous';
    const riskStr =
      wp.riskLevel === 'high'
        ? 'Élevé'
        : wp.riskLevel === 'medium'
        ? 'Modéré'
        : '';
    const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${wp.lat.toFixed(
      6
    )},${wp.lon.toFixed(6)}`;

    return [
      courseName,
      wp.marshalNumber !== undefined ? `S${wp.marshalNumber}` : '',
      coveredNames,
      riskStr,
      wp.pkMeters !== undefined ? (wp.pkMeters / 1000).toFixed(2) : '',
      meta.group === 'signage' ? 'Signalétique' : 'Logistique',
      meta.label,
      wp.name,
      wp.desc,
      wp.schedule ?? '',
      wp.parking ?? '',
      wp.debalisage ?? '',
      gmapsUrl,
      wp.lat.toFixed(6),
      wp.lon.toFixed(6),
      wp.ele !== undefined ? Math.round(wp.ele).toString() : '',
    ]
      .map(csvEscape)
      .join(';');
  });

  return '\uFEFF' + [header.map(csvEscape).join(';'), ...rows].join('\r\n');
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
