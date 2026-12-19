import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  GitFork,
  Layers,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CourseBifurcation,
  CourseLayer,
  OverlapAnalysisResult,
  RaceWaypoint,
} from '../types/gpx';
import { buildMergedTrack, formatDistance } from '../utils/geometry';
import { COURSE_COLORS, WAYPOINT_META } from '../utils/waypointMeta';

interface CoursesPanelProps {
  courses: CourseLayer[];
  activeCourseId: string;
  waypoints: RaceWaypoint[];
  overlapAnalysis: OverlapAnalysisResult;
  highlightOverlaps: boolean;
  isGenerating: boolean;

  onSelectCourse: (id: string) => void;
  onAddCourse: (name?: string) => void;
  onImportGpxAsNewCourse: (files: FileList | File[]) => void;
  onImportGpxIntoCourse: (courseId: string, files: FileList | File[]) => void;
  onRenameCourse: (id: string, name: string) => void;
  onChangeCourseColor: (id: string, color: string) => void;
  onToggleCourseVisibility: (id: string) => void;
  onDuplicateCourse: (id: string) => void;
  onDeleteCourse: (id: string) => void;
  onZoomCourse: (id: string) => void;
  onToggleHighlightOverlaps: (v: boolean) => void;
  onFocusBifurcation: (bif: CourseBifurcation) => void;
  onTriggerAutoSignageAndMarshals: () => void;
}

const PRESET_COURSES = ['5 km', '10 km', '25 km', '42 km'];

export const CoursesPanel: React.FC<CoursesPanelProps> = ({
  courses,
  activeCourseId,
  waypoints,
  overlapAnalysis,
  highlightOverlaps,
  isGenerating,
  onSelectCourse,
  onAddCourse,
  onImportGpxAsNewCourse,
  onImportGpxIntoCourse,
  onRenameCourse,
  onChangeCourseColor,
  onToggleCourseVisibility,
  onDuplicateCourse,
  onDeleteCourse,
  onZoomCourse,
  onToggleHighlightOverlaps,
  onFocusBifurcation,
  onTriggerAutoSignageAndMarshals,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [colorPickerId, setColorPickerId] = useState<string | null>(null);

  const courseById = new Map(courses.map((c) => [c.id, c]));

  const marshalCount = waypoints.filter((w) => w.category === 'marshal').length;
  const sharedMarshalCount = waypoints.filter(
    (w) => w.category === 'marshal' && (w.coveredCourseIds?.length ?? 0) >= 2
  ).length;

  return (
    <div className="flex flex-col h-full">
      {/* Top Action Bar: Add Course Layer or Import GPX as New Layer */}
      <div className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-teal-700" />
            <span>Calques de parcours</span>
          </span>
          <button
            type="button"
            onClick={() => onAddCourse()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-700 text-white hover:bg-teal-800 text-[11px] font-semibold transition"
          >
            <Plus className="w-3 h-3" />
            <span>Nouveau calque</span>
          </button>
        </div>

        {/* Quick presets */}
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] text-slate-500 mr-0.5">Rapide :</span>
          {PRESET_COURSES.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onAddCourse(preset)}
              className="px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:border-teal-400 hover:bg-teal-50 text-[11px] font-semibold text-slate-700 transition"
              title={`Créer un calque "${preset}"`}
            >
              + {preset}
            </button>
          ))}
        </div>

        {/* Direct import GPX as new course layer */}
        <label className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-dashed border-slate-300 hover:border-teal-500 hover:bg-teal-50/40 cursor-pointer text-[11px] font-semibold text-teal-800 transition">
          <Upload className="w-3.5 h-3.5" />
          <span>Importer un GPX en tant que nouveau calque</span>
          <input
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            multiple
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onImportGpxAsNewCourse(e.target.files);
                e.target.value = '';
              }
            }}
            className="hidden"
          />
        </label>
      </div>

      {/* Scrollable Body: Course Layers + Superposition Analysis */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* Course Cards */}
        <div className="space-y-2">
          {courses.map((course) => {
            const isActive = course.id === activeCourseId;
            const built = buildMergedTrack(course.segments);
            const arrowCount = waypoints.filter(
              (w) =>
                w.courseId === course.id &&
                WAYPOINT_META[w.category].group === 'signage'
            ).length;

            return (
              <div
                key={course.id}
                onClick={() => onSelectCourse(course.id)}
                className={`rounded-xl border bg-white transition cursor-pointer ${
                  isActive
                    ? 'border-teal-600 ring-2 ring-teal-500/15 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300'
                } ${!course.visible ? 'opacity-55' : ''}`}
              >
                <div className="p-2.5 flex items-start gap-2">
                  {/* Color dot button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setColorPickerId(colorPickerId === course.id ? null : course.id);
                    }}
                    className="mt-0.5 w-5 h-5 rounded-full shrink-0 border-2 border-white shadow ring-1 ring-slate-300 hover:scale-110 transition"
                    style={{ backgroundColor: course.color }}
                    title="Choisir la couleur du parcours et de ses flèches"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {editingId === course.id ? (
                        <input
                          autoFocus
                          defaultValue={course.name}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => {
                            onRenameCourse(
                              course.id,
                              e.target.value.trim() || course.name
                            );
                            setEditingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onRenameCourse(
                                course.id,
                                (e.target as HTMLInputElement).value.trim() ||
                                  course.name
                              );
                              setEditingId(null);
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
                            }
                          }}
                          className="w-full text-xs font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded border border-teal-400 outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingId(course.id);
                          }}
                          className="text-xs font-bold text-slate-900 truncate hover:text-teal-700"
                          title="Double-cliquer pour renommer"
                        >
                          {course.name}
                        </button>
                      )}
                      {isActive && (
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-teal-700 text-white shrink-0">
                          Actif
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] font-mono text-slate-500">
                      <span className="font-semibold text-slate-800">
                        {formatDistance(built.stats.distanceMeters)}
                      </span>
                      {built.stats.hasElevation && (
                        <span className="text-emerald-700">
                          +{built.stats.elevationGain}m
                        </span>
                      )}
                      <span>{course.segments.length} seg.</span>
                      {arrowCount > 0 && (
                        <span
                          className="font-sans font-semibold px-1.5 rounded-full text-[10px] text-white"
                          style={{ backgroundColor: course.color }}
                        >
                          {arrowCount} flèches
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick controls */}
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleCourseVisibility(course.id)}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      title={course.visible ? 'Masquer ce parcours' : 'Afficher ce parcours'}
                    >
                      {course.visible ? (
                        <Eye className="w-3.5 h-3.5 text-teal-700" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onZoomCourse(course.id)}
                      className="p-1 rounded text-slate-400 hover:text-teal-700 hover:bg-slate-100"
                      title="Centrer la carte sur ce parcours"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                    <label
                      className="p-1 rounded text-slate-400 hover:text-teal-700 hover:bg-slate-100 cursor-pointer"
                      title="Importer un fichier GPX dans ce parcours"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept=".gpx,application/gpx+xml,application/xml,text/xml"
                        multiple
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            onImportGpxIntoCourse(course.id, e.target.files);
                            e.target.value = '';
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onDuplicateCourse(course.id)}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      title="Dupliquer ce parcours"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {courses.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteCourse(course.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Supprimer ce parcours"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline color palette */}
                {colorPickerId === course.id && (
                  <div
                    className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-100 bg-slate-50/70 rounded-b-xl flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {COURSE_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => {
                            onChangeCourseColor(course.id, col);
                            setColorPickerId(null);
                          }}
                          className={`w-5 h-5 rounded-full border-2 transition ${
                            course.color === col
                              ? 'border-slate-900 scale-110'
                              : 'border-white shadow-xs hover:scale-110'
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>
                    <input
                      type="color"
                      value={course.color}
                      onChange={(e) => onChangeCourseColor(course.id, e.target.value)}
                      className="w-6 h-6 rounded cursor-pointer border border-slate-300 bg-white"
                      title="Couleur personnalisée"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Superposition Check Section */}
        {courses.filter((c) => c.visible).length >= 2 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>Vérification superposition</span>
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-800 cursor-pointer select-none">
                <span>Surligner</span>
                <input
                  type="checkbox"
                  checked={highlightOverlaps}
                  onChange={(e) => onToggleHighlightOverlaps(e.target.checked)}
                  className="accent-teal-700 w-3.5 h-3.5"
                />
              </label>
            </div>

            {overlapAnalysis.pairStats.length > 0 && (
              <div className="space-y-1.5">
                {overlapAnalysis.pairStats.map((pair) => {
                  const cA = courseById.get(pair.courseAId);
                  const cB = courseById.get(pair.courseBId);
                  if (!cA || !cB) return null;
                  const goodAlign = pair.avgOffsetMeters <= 10;
                  return (
                    <div
                      key={`${pair.courseAId}_${pair.courseBId}`}
                      className="p-2 rounded-lg bg-white border border-slate-200 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-slate-800 flex items-center gap-1.5 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cA.color }}
                          />
                          {cA.name}
                          <span className="text-slate-400">↔</span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cB.color }}
                          />
                          {cB.name}
                        </span>
                        <span className="font-mono font-bold text-slate-900">
                          {formatDistance(pair.overlapMeters)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          Recouvrement : {pair.overlapPercentA}% / {pair.overlapPercentB}%
                        </span>
                        {pair.overlapMeters > 0 ? (
                          <span
                            className={`font-semibold ${
                              goodAlign ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            Écart moy. {pair.avgOffsetMeters} m
                          </span>
                        ) : (
                          <span>Aucun tronçon commun</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Detected Bifurcations List */}
            {overlapAnalysis.bifurcations.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wide text-purple-900 flex items-center gap-1">
                  <GitFork className="w-3 h-3" />
                  <span>
                    Bifurcations / regroupements ({overlapAnalysis.bifurcations.length})
                  </span>
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {overlapAnalysis.bifurcations.map((bif) => (
                    <button
                      key={bif.id}
                      type="button"
                      onClick={() => onFocusBifurcation(bif)}
                      className="w-full text-left px-2 py-1.5 rounded-lg bg-white hover:bg-purple-50 border border-slate-200 hover:border-purple-300 flex items-center justify-between gap-2 text-[11px] transition"
                    >
                      <span className="font-medium text-slate-800 truncate">
                        {bif.label}
                      </span>
                      <span className="flex items-center gap-0.5 shrink-0">
                        {bif.courseIds.map((cid) => (
                          <span
                            key={cid}
                            className="w-2 h-2 rounded-full"
                            style={{
                              backgroundColor: courseById.get(cid)?.color ?? '#64748b',
                            }}
                          />
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Marshal summary pill */}
        {marshalCount > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="w-4 h-4 text-amber-700" />
              <span>{marshalCount} postes signaleurs (S1–S{marshalCount})</span>
            </span>
            {sharedMarshalCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-200 text-amber-950 font-bold text-[10px]">
                {sharedMarshalCount} mutualisé{sharedMarshalCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer CTA: Auto-generate colored arrows + optimized numbered marshals */}
      <div className="p-3 border-t border-slate-200 bg-slate-50">
        <button
          type="button"
          disabled={isGenerating}
          onClick={onTriggerAutoSignageAndMarshals}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>
            {isGenerating
              ? 'Analyse des intersections…'
              : 'Flèches par couleur & signaleurs optimisés'}
          </span>
        </button>
      </div>
    </div>
  );
};
