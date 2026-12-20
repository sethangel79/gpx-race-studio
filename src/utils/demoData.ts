import { CourseLayer, ProjectStateSnapshot, TrackPoint } from '../types/gpx';
import { uid } from './geometry';
import { COURSE_COLORS, SEGMENT_COLORS } from './waypointMeta';

function makePoints(raw: Array<[number, number, number]>): TrackPoint[] {
  return raw.map(([lat, lon, ele]) => ({
    id: uid('pt'),
    lat,
    lon,
    ele,
  }));
}

/**
 * Multi-course v01 demo around Lac d'Annecy & Veyrier-du-Lac:
 * - Course 1: "5 km" (Vert) — shares start corridor with 10 km & 25 km, splits left at Albigny
 * - Course 2: "10 km" (Bleu) — shares start + Albigny corridor with 25 km, splits at Veyrier
 * - Course 3: "25 km" (Orange) — composed of 3 partial GPX segments (with overlap 1->2 & gap 2->3)
 */
export function createDemoProject(): ProjectStateSnapshot {
  // Shared lakefront start corridor (Pâquier -> Albigny)
  const sharedStart: Array<[number, number, number]> = [
    [45.9006, 6.1317, 447],
    [45.9016, 6.1342, 447],
    [45.9025, 6.1369, 448],
    [45.9033, 6.1397, 448],
    [45.9041, 6.1426, 448],
    [45.9048, 6.1456, 449],
    [45.9052, 6.1487, 449],
  ];

  // === Course 1: 5 km (Vert) — splits north-west after Albigny back toward Annecy ===
  const course5kPts = makePoints([
    ...sharedStart,
    [45.9069, 6.1481, 452],
    [45.9081, 6.1455, 456],
    [45.9078, 6.1419, 455],
    [45.9066, 6.1384, 452],
    [45.9050, 6.1351, 449],
    [45.9029, 6.1328, 448],
    [45.9008, 6.1319, 447],
  ]);

  // === Course 2: 10 km (Bleu) — continues past Albigny with 25 km, splits at Veyrier ===
  const course10kPts = makePoints([
    ...sharedStart,
    [45.9044, 6.1516, 449],
    [45.9030, 6.1541, 450],
    [45.9012, 6.1565, 451],
    [45.8995, 6.1587, 453],
    [45.8975, 6.1609, 457],
    [45.8954, 6.1628, 464],
    [45.8932, 6.1646, 476],
    // Splits right toward Veyrier lakefront & returns
    [45.8920, 6.1610, 458],
    [45.8925, 6.1580, 451],
    [45.8946, 6.1578, 450],
  ]);

  // === Course 3: 25 km (Orange) — 3 partial GPX segments (overlap 1->2 & gap 2->3) ===
  const seg1 = makePoints([
    ...sharedStart,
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

  const course5kId = uid('course');
  const course10kId = uid('course');
  const course25kId = uid('course');

  const courses: CourseLayer[] = [
    {
      id: course5kId,
      name: '5 km',
      color: COURSE_COLORS[0], // Vert
      visible: true,
      segments: [
        {
          id: uid('seg'),
          name: 'Boucle 5 km Découverte',
          sourceFile: 'parcours_5km.gpx',
          color: COURSE_COLORS[0],
          visible: true,
          points: course5kPts,
        },
      ],
    },
    {
      id: course10kId,
      name: '10 km',
      color: COURSE_COLORS[1], // Bleu
      visible: true,
      segments: [
        {
          id: uid('seg'),
          name: 'Parcours 10 km Lac',
          sourceFile: 'parcours_10km.gpx',
          color: COURSE_COLORS[1],
          visible: true,
          points: course10kPts,
        },
      ],
    },
    {
      id: course25kId,
      name: '25 km',
      color: COURSE_COLORS[2], // Orange
      visible: true,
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
    },
  ];

  return {
    courseName: 'Festival Running Annecy (Démo multi-courses)',
    courses,
    activeCourseId: course25kId,
    waypoints: [
      {
        id: uid('wpt'),
        lat: 45.9006,
        lon: 6.1317,
        ele: 447,
        name: 'Arche de Départ — Le Pâquier',
        desc: 'Départ commun 5 km / 10 km / 25 km',
        category: 'start',
      },
      {
        id: uid('wpt'),
        lat: 45.9052,
        lon: 6.1487,
        ele: 449,
        name: 'Poste S1 — Bifurcation Albigny (5 km / 10 km / 25 km)',
        desc: '5 km : tourner à gauche vers Annecy-le-Vieux | 10 km & 25 km : continuer tout droit vers Veyrier',
        category: 'marshal',
        marshalNumber: 1,
        riskLevel: 'high',
        coveredCourseIds: [course5kId, course10kId, course25kId],
        schedule: 'En place 08h15 • 1er coureur 08h35 • Dernier 10h45',
        parking: 'Parking Plage d’Albigny à 90 m (accès libre avant 08h10)',
        debalisage:
          'Déposer les 3 flèches couleur (vert/bleu/orange) + rubalise après le passage du serre-file 25 km.',
      },
      {
        id: uid('wpt'),
        lat: 45.8932,
        lon: 6.1646,
        ele: 476,
        name: 'Poste S2 — Traversée D909 Veyrier (10 km / 25 km)',
        desc: 'Sécuriser la traversée routière : 10 km tourne à droite, 25 km poursuit en face vers le sentier',
        category: 'marshal',
        marshalNumber: 2,
        riskLevel: 'high',
        coveredCourseIds: [course10kId, course25kId],
        schedule: 'En place 08h30 • 1er coureur 08h50 • Dernier 11h30',
        parking: 'Parking Mairie de Veyrier à 180 m (ne pas stationner sur la D909)',
        debalisage:
          'Retirer le panneau Attention Course + 2 flèches + cônes K5a et les regrouper au point de collecte.',
      },
      {
        id: uid('wpt'),
        lat: 45.8868,
        lon: 6.1763,
        ele: 628,
        name: 'Ravitaillement Haut de Côte',
        desc: 'Eau, iso, bananes, barres (25 km)',
        category: 'aid_food',
        courseId: course25kId,
      },
      {
        id: uid('wpt'),
        lat: 45.8946,
        lon: 6.1578,
        ele: 450,
        name: 'Arrivée Veyrier-du-Lac',
        desc: 'Chronométrage + ravitaillement final (10 km / 25 km)',
        category: 'finish',
      },
    ],
  };
}
