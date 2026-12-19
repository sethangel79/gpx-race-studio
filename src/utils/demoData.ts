import { ProjectStateSnapshot, TrackPoint } from '../types/gpx';
import { uid } from './geometry';
import { SEGMENT_COLORS } from './waypointMeta';

function makePoints(raw: Array<[number, number, number]>): TrackPoint[] {
  return raw.map(([lat, lon, ele]) => ({
    id: uid('pt'),
    lat,
    lon,
    ele,
  }));
}

/**
 * Realistic multi-segment demo around Lac d'Annecy & Veyrier-du-Lac:
 * - Segment 1: Départ Pâquier -> Promenade du lac (with an intentional tail overlap)
 * - Segment 2: Transition route -> Montée sentier Mont Veyrier (overlaps slightly with Seg 1!)
 * - Segment 3: Boucle forestière & retour (has a ~350m gap after Seg 2 to demonstrate BRouter/OSRM auto-routing!)
 */
export function createDemoProject(): ProjectStateSnapshot {
  const seg1 = makePoints([
    [45.9006, 6.1317, 447],
    [45.9016, 6.1342, 447],
    [45.9025, 6.1369, 448],
    [45.9033, 6.1397, 448],
    [45.9041, 6.1426, 448],
    [45.9048, 6.1456, 449],
    [45.9052, 6.1487, 449],
    [45.9044, 6.1516, 449],
    [45.9030, 6.1541, 450],
    // Tail overlap beyond junction point
    [45.9012, 6.1564, 451],
    [45.8995, 6.1586, 453],
    [45.8981, 6.1605, 455],
  ]);

  const seg2 = makePoints([
    // Head overlap with Seg 1 (imperfect GPS offset by ~12m)
    [45.9028, 6.1543, 450],
    [45.9011, 6.1566, 451],
    [45.8994, 6.1588, 453],
    [45.8975, 6.1609, 457],
    [45.8954, 6.1628, 464],
    [45.8932, 6.1646, 476],
    [45.8913, 6.1665, 495],
    [45.8898, 6.1688, 522],
    [45.8884, 6.1712, 558],
    [45.8875, 6.1738, 594],
    [45.8868, 6.1763, 628],
    [45.8856, 6.1782, 661],
  ]);

  const seg3 = makePoints([
    // ~360m gap from end of seg2 (ideal to test auto-routing!)
    [45.8832, 6.1753, 642],
    [45.8819, 6.1728, 615],
    [45.8813, 6.1699, 582],
    [45.8818, 6.1671, 548],
    [45.8831, 6.1646, 514],
    [45.8849, 6.1625, 488],
    [45.8871, 6.1608, 472],
    [45.8895, 6.1595, 461],
    [45.8920, 6.1584, 454],
    [45.8946, 6.1578, 450],
  ]);

  return {
    courseName: 'Trail & Route du Lac d’Annecy (Démo)',
    segments: [
      {
        id: uid('seg'),
        name: '1. Départ Pâquier — Bord du lac',
        sourceFile: 'troncon_1_lac.gpx',
        color: SEGMENT_COLORS[0],
        visible: true,
        points: seg1,
      },
      {
        id: uid('seg'),
        name: '2. Montée sentier Mont Veyrier',
        sourceFile: 'troncon_2_montee.gpx',
        color: SEGMENT_COLORS[1],
        visible: true,
        points: seg2,
      },
      {
        id: uid('seg'),
        name: '3. Descente forestière — Arrivée Veyrier',
        sourceFile: 'troncon_3_descente.gpx',
        color: SEGMENT_COLORS[2],
        visible: true,
        points: seg3,
      },
    ],
    waypoints: [
      {
        id: uid('wpt'),
        lat: 45.9006,
        lon: 6.1317,
        ele: 447,
        name: 'Arche de Départ — Le Pâquier',
        desc: 'Sas élite + grand public',
        category: 'start',
      },
      {
        id: uid('wpt'),
        lat: 45.9052,
        lon: 6.1487,
        ele: 449,
        name: 'Flèche à droite — Pont d’Albigny',
        desc: 'Panneau flèche droite + rubalise côté plage',
        category: 'sign_right',
      },
      {
        id: uid('wpt'),
        lat: 45.8932,
        lon: 6.1646,
        ele: 476,
        name: 'Signaleur traversée D909',
        desc: '2 bénévoles gilet jaune + stop trafic',
        category: 'marshal',
      },
      {
        id: uid('wpt'),
        lat: 45.8868,
        lon: 6.1763,
        ele: 628,
        name: 'Ravitaillement Haut de Côte',
        desc: 'Eau, iso, bananes, barres',
        category: 'aid_food',
      },
      {
        id: uid('wpt'),
        lat: 45.8946,
        lon: 6.1578,
        ele: 450,
        name: 'Arrivée Veyrier-du-Lac',
        desc: 'Chronométrage + ravitaillement final',
        category: 'finish',
      },
    ],
  };
}
