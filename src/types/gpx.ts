export interface TrackPoint {
  id: string;
  lat: number;
  lon: number;
  ele?: number;
}

export interface TrackSegment {
  id: string;
  name: string;
  sourceFile?: string;
  color: string;
  visible: boolean;
  points: TrackPoint[];
}

export type WaypointCategory =
  // Signalétique aux embranchements
  | 'sign_left'
  | 'sign_right'
  | 'sign_straight'
  | 'sign_no_entry'
  | 'sign_uturn'
  // Logistique de course
  | 'start'
  | 'finish'
  | 'aid_water'
  | 'aid_food'
  | 'marshal'
  | 'cutoff'
  | 'medical'
  | 'danger'
  | 'checkpoint';

export interface RaceWaypoint {
  id: string;
  lat: number;
  lon: number;
  ele?: number;
  name: string;
  desc: string;
  category: WaypointCategory;
  pkMeters?: number;
}

export type MapLayerId =
  | 'ign_plan'
  | 'opentopomap'
  | 'osm'
  | 'cyclosm'
  | 'ign_ortho'
  | 'esri_sat';

export type EditorMode =
  | 'navigate'
  | 'edit_points'
  | 'split_segment'
  | 'draw_points'
  | 'place_waypoint';

export type RouteProfile = 'trail' | 'road';

export interface MergedPoint {
  lat: number;
  lon: number;
  ele?: number;
  cumDist: number;
  segmentId: string;
  segmentIndex: number;
  segmentColor: string;
  segmentName: string;
  pointIndexInSegment: number;
}

export interface SegmentStats {
  distanceMeters: number;
  elevationGain: number;
  elevationLoss: number;
  minEle?: number;
  maxEle?: number;
  pointCount: number;
  hasElevation: boolean;
}

export interface LoopSpliceSuggestion {
  baseSegmentId: string;
  loopSegmentId: string;
  exitIdx: number;
  rejoinIdx: number;
  exitPkMeters: number;
  rejoinPkMeters: number;
  exitGapMeters: number;
  rejoinGapMeters: number;
}

export interface LoopSplicePreview {
  baseSegmentId: string;
  loopSegmentId: string;
  exitPoint: TrackPoint;
  rejoinPoint: TrackPoint;
  loopStartPoint: TrackPoint;
  loopEndPoint: TrackPoint;
}

export interface JunctionInfo {
  fromSegmentId: string;
  toSegmentId: string;
  fromPoint: TrackPoint;
  toPoint: TrackPoint;
  gapMeters: number;
  overlapSuggestion?: {
    trimEndA: number;
    trimStartB: number;
    joinDistanceMeters: number;
    removedPointsA: number;
    removedPointsB: number;
  };
  loopSpliceSuggestion?: LoopSpliceSuggestion;
}

export type MapContextMenuState =
  | {
      kind: 'map';
      x: number;
      y: number;
      lat: number;
      lon: number;
    }
  | {
      kind: 'segment';
      x: number;
      y: number;
      lat: number;
      lon: number;
      segmentId: string;
      pointIndex: number;
      pkMeters?: number;
      ele?: number;
    }
  | {
      kind: 'vertex';
      x: number;
      y: number;
      lat: number;
      lon: number;
      segmentId: string;
      pointIndex: number;
      ele?: number;
    }
  | {
      kind: 'waypoint';
      x: number;
      y: number;
      waypointId: string;
    };

export interface TrimPreview {
  segmentId: string;
  startIdx: number;
  endIdx: number;
}

export interface ExportOptions {
  mode: 'single_track' | 'multi_segment';
  includeLogistics: boolean;
  includeSignage: boolean;
  courseName: string;
  author: string;
  description: string;
}

export interface ProjectStateSnapshot {
  courseName: string;
  segments: TrackSegment[];
  waypoints: RaceWaypoint[];
}
