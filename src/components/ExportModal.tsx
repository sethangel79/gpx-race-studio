import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, GitMerge, Layers, X } from 'lucide-react';
import {
  CourseLayer,
  ExportOptions,
  RaceWaypoint,
  SegmentStats,
  TrackSegment,
} from '../types/gpx';
import { formatDistance } from '../utils/geometry';
import { WAYPOINT_META } from '../utils/waypointMeta';

interface ExportModalProps {
  isOpen: boolean;
  courseName: string;
  courses: CourseLayer[];
  activeCourseName: string;
  segments: TrackSegment[];
  waypoints: RaceWaypoint[];
  stats: SegmentStats;
  onClose: () => void;
  onExportGpx: (options: ExportOptions) => void;
  onExportCsv: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  courseName,
  courses,
  activeCourseName,
  segments,
  waypoints,
  stats,
  onClose,
  onExportGpx,
  onExportCsv,
}) => {
  const [name, setName] = useState(courseName);
  const [author, setAuthor] = useState('Organisation Course');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<'single_track' | 'multi_segment'>('single_track');
  const [exportScope, setExportScope] = useState<'active_course' | 'all_visible_courses'>('active_course');
  const [includeLogistics, setIncludeLogistics] = useState(true);
  const [includeSignage, setIncludeSignage] = useState(true);

  useEffect(() => {
    if (isOpen) {
      setName(courseName);
    }
  }, [isOpen, courseName]);

  if (!isOpen) return null;

  const visibleSegments = segments.filter((s) => s.visible && s.points.length > 0);
  const signageCount = waypoints.filter(
    (w) => WAYPOINT_META[w.category].group === 'signage'
  ).length;
  const logisticsCount = waypoints.length - signageCount;

  const selectedWptCount =
    (includeLogistics ? logisticsCount : 0) + (includeSignage ? signageCount : 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onExportGpx({
      mode,
      exportScope,
      includeLogistics,
      includeSignage,
      courseName: name.trim() || 'Parcours fusionné',
      author,
      description,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[1000] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Exporter le parcours GPX
            </h2>
            <p className="text-xs text-slate-500">
              Format GPX 1.1 standard — compatible montres GPS, OpenRunner, TraceDeTrail, Strava
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Course Metadata */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nom du parcours
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Organisateur / Auteur
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:border-teal-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description (optionnel)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Édition, distance officielle..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:border-teal-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Course scope when multi-course */}
          {courses.length >= 2 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Parcours à inclure
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setExportScope('active_course')}
                  className={`px-3 py-2 rounded-xl border text-left font-semibold transition ${
                    exportScope === 'active_course'
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Calque actif ({activeCourseName})
                </button>
                <button
                  type="button"
                  onClick={() => setExportScope('all_visible_courses')}
                  className={`px-3 py-2 rounded-xl border text-left font-semibold transition ${
                    exportScope === 'all_visible_courses'
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Tous les calques visibles ({courses.filter((c) => c.visible).length})
                </button>
              </div>
            </div>
          )}

          {/* Structure Choice */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Structure du fichier GPX
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMode('single_track')}
                className={`p-3 rounded-xl border text-left transition ${
                  mode === 'single_track'
                    ? 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <GitMerge className="w-4 h-4 text-teal-700" />
                  <span>Trace unique continue</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Un seul <code className="text-[10px]">&lt;trkseg&gt;</code> continu, sans horodatages incohérents. Idéal pour la diffusion coureurs.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('multi_segment')}
                className={`p-3 rounded-xl border text-left transition ${
                  mode === 'multi_segment'
                    ? 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Layers className="w-4 h-4 text-teal-700" />
                  <span>Segments distincts</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1">
                  Conserve les {visibleSegments.length} segments (<code className="text-[10px]">&lt;trkseg&gt;</code>) séparés dans l'ordre défini.
                </p>
              </button>
            </div>
          </div>

          {/* Waypoint inclusions */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Waypoints à inclure dans le GPX
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
              <span>Points logistiques (Départ, Arrivée, Ravitos, Signaleurs...)</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-slate-500">
                  {logisticsCount}
                </span>
                <input
                  type="checkbox"
                  checked={includeLogistics}
                  onChange={(e) => setIncludeLogistics(e.target.checked)}
                  className="accent-teal-700 w-4 h-4"
                />
              </span>
            </label>
            <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-xs">
              <span>Signalétique aux embranchements (Flèches, Sens interdit...)</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-slate-500">
                  {signageCount}
                </span>
                <input
                  type="checkbox"
                  checked={includeSignage}
                  onChange={(e) => setIncludeSignage(e.target.checked)}
                  className="accent-teal-700 w-4 h-4"
                />
              </span>
            </label>
          </div>

          {/* Summary Box */}
          <div className="grid grid-cols-4 gap-2 p-3 rounded-xl bg-slate-100 text-center">
            <div>
              <div className="text-[10px] uppercase text-slate-500 font-semibold">Distance</div>
              <div className="text-xs font-bold font-mono text-slate-900">
                {formatDistance(stats.distanceMeters)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500 font-semibold">D+ / D-</div>
              <div className="text-xs font-bold font-mono text-slate-900">
                +{stats.elevationGain} / -{stats.elevationLoss}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500 font-semibold">Points GPS</div>
              <div className="text-xs font-bold font-mono text-slate-900">
                {stats.pointCount}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500 font-semibold">Waypoints</div>
              <div className="text-xs font-bold font-mono text-slate-900">
                {selectedWptCount}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={waypoints.length === 0}
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold transition"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Roadbook .CSV</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={visibleSegments.length === 0 && selectedWptCount === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 text-xs font-bold shadow-sm transition"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger .GPX</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
