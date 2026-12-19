import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  GitBranch,
  GitMerge,
  GripVertical,
  Loader2,
  Mountain,
  Pencil,
  Plus,
  Route,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  JunctionInfo,
  RouteProfile,
  TrackSegment,
  TrimPreview,
} from '../types/gpx';
import {
  computePointsStats,
  formatDistance,
  simplifyTrackPoints,
} from '../utils/geometry';
import { SEGMENT_COLORS } from '../utils/waypointMeta';

interface SegmentsPanelProps {
  segments: TrackSegment[];
  junctions: JunctionInfo[];
  selectedSegmentId: string | null;
  trimPreview: TrimPreview | null;
  routingJunctionKey: string | null;
  routeProfile: RouteProfile;
  isFetchingElevations: boolean;
  elevationProgress: { done: number; total: number } | null;

  onImportFiles: (files: FileList | File[]) => void;
  onSelectSegment: (id: string) => void;
  onZoomSegment: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onRenameSegment: (id: string, name: string) => void;
  onChangeColor: (id: string, color: string) => void;
  onMoveSegment: (fromIdx: number, toIdx: number) => void;
  onReverseSegment: (id: string) => void;
  onDuplicateSegment: (id: string) => void;
  onDeleteSegment: (id: string) => void;
  onEditSegmentPoints: (id: string) => void;
  onSetTrimPreview: (preview: TrimPreview | null) => void;
  onApplyTrim: (segmentId: string, startIdx: number, endIdx: number) => void;
  onSimplifySegment: (segmentId: string, toleranceMeters: number) => void;
  onApplyOverlapTrim: (junction: JunctionInfo) => void;
  onRouteJunction: (junction: JunctionInfo, profile: RouteProfile) => void;
  onChangeRouteProfile: (profile: RouteProfile) => void;
  onMergeAllSegments: () => void;
  onStartManualSegment: () => void;
  onEnrichElevations: () => void;
  onOpenLoopSplice: (baseId: string | null, loopId: string | null) => void;
  onContextMenuSegment: (e: React.MouseEvent, seg: TrackSegment) => void;
}

export const SegmentsPanel: React.FC<SegmentsPanelProps> = ({
  segments,
  junctions,
  selectedSegmentId,
  trimPreview,
  routingJunctionKey,
  routeProfile,
  isFetchingElevations,
  elevationProgress,
  onImportFiles,
  onSelectSegment,
  onZoomSegment,
  onToggleVisibility,
  onRenameSegment,
  onChangeColor,
  onMoveSegment,
  onReverseSegment,
  onDuplicateSegment,
  onDeleteSegment,
  onEditSegmentPoints,
  onSetTrimPreview,
  onApplyTrim,
  onSimplifySegment,
  onApplyOverlapTrim,
  onRouteJunction,
  onChangeRouteProfile,
  onMergeAllSegments,
  onStartManualSegment,
  onEnrichElevations,
  onOpenLoopSplice,
  onContextMenuSegment,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [simplifyOpenId, setSimplifyOpenId] = useState<string | null>(null);
  const [simplifyTolerance, setSimplifyTolerance] = useState<number>(5);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);

  const junctionMap = useMemo(() => {
    const map = new Map<string, JunctionInfo>();
    for (const j of junctions) {
      map.set(j.fromSegmentId, j);
    }
    return map;
  }, [junctions]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onImportFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Upload Dropzone */}
      <div className="p-3 border-b border-slate-200 bg-slate-50/70">
        <label className="flex flex-col items-center justify-center gap-1.5 px-3 py-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-teal-500 hover:bg-teal-50/40 cursor-pointer transition text-center">
          <div className="flex items-center gap-2 text-teal-700 font-semibold text-xs">
            <Upload className="w-4 h-4" />
            <span>Importer un ou plusieurs fichiers .GPX</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Glissez-déposez vos traces partielles ici ou cliquez pour parcourir
          </span>
          <input
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {/* Routing profile selector */}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-600 font-medium">Routage jonctions :</span>
          <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5">
            <button
              type="button"
              onClick={() => onChangeRouteProfile('trail')}
              className={`px-2 py-0.5 rounded-md font-medium transition ${
                routeProfile === 'trail'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="BRouter Sentiers & Randonnée (gratuit)"
            >
              Trail / Sentier
            </button>
            <button
              type="button"
              onClick={() => onChangeRouteProfile('road')}
              className={`px-2 py-0.5 rounded-md font-medium transition ${
                routeProfile === 'road'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="OSRM Route & Piéton (gratuit)"
            >
              Route / Bitume
            </button>
          </div>
        </div>
      </div>

      {/* Segment List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {segments.length === 0 ? (
          <div className="text-center py-8 px-3">
            <p className="text-sm font-medium text-slate-700">Aucune trace importée</p>
            <p className="text-xs text-slate-500 mt-1">
              Importez plusieurs fichiers GPX pour les ordonner, couper les chevauchements et les fusionner, ou cliquez sur <strong>Démo</strong> en haut.
            </p>
            <button
              type="button"
              onClick={onStartManualSegment}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Tracer manuellement sur la carte
            </button>
          </div>
        ) : (
          segments.map((seg, idx) => {
            const stats = computePointsStats(seg.points);
            const isSelected = seg.id === selectedSegmentId;
            const isTrimOpen = trimPreview?.segmentId === seg.id;
            const isSimplifyOpen = simplifyOpenId === seg.id;
            const junction = junctionMap.get(seg.id);

            const simplifiedPreviewCount = isSimplifyOpen
              ? simplifyTrackPoints(seg.points, simplifyTolerance).length
              : seg.points.length;

            return (
              <React.Fragment key={seg.id}>
                <div
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIndex !== idx) setDragOverIndex(idx);
                  }}
                  onDrop={() => {
                    if (dragIndex !== null && dragIndex !== idx) {
                      onMoveSegment(dragIndex, idx);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onClick={() => onSelectSegment(seg.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onSelectSegment(seg.id);
                    onContextMenuSegment(e, seg);
                  }}
                  className={`rounded-xl border transition-all bg-white ${
                    isSelected
                      ? 'border-teal-500 ring-2 ring-teal-500/15 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
                  } ${dragOverIndex === idx && dragIndex !== idx ? 'border-t-4 border-t-teal-600' : ''} ${
                    !seg.visible ? 'opacity-60' : ''
                  }`}
                >
                  {/* Header row */}
                  <div className="flex items-start gap-2 p-2.5">
                    <div
                      className="mt-0.5 text-slate-400 cursor-grab active:cursor-grabbing hover:text-slate-600 shrink-0"
                      title="Glisser pour réordonner"
                    >
                      <GripVertical className="w-4 h-4" />
                    </div>

                    {/* Color cycle button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const nextColor =
                          SEGMENT_COLORS[
                            (SEGMENT_COLORS.indexOf(seg.color) + 1) % SEGMENT_COLORS.length
                          ];
                        onChangeColor(seg.id, nextColor);
                      }}
                      className="mt-1 w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white shadow-xs cursor-pointer"
                      style={{ backgroundColor: seg.color }}
                      title="Cliquer pour changer la couleur"
                    />

                    {/* Title + stats */}
                    <div className="flex-1 min-w-0">
                      {editingNameId === seg.id ? (
                        <input
                          autoFocus
                          defaultValue={seg.name}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => {
                            onRenameSegment(seg.id, e.target.value.trim() || seg.name);
                            setEditingNameId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onRenameSegment(
                                seg.id,
                                (e.target as HTMLInputElement).value.trim() || seg.name
                              );
                              setEditingNameId(null);
                            } else if (e.key === 'Escape') {
                              setEditingNameId(null);
                            }
                          }}
                          className="w-full text-xs font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded border border-teal-400 outline-none"
                        />
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] font-bold text-slate-400 font-mono">
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setEditingNameId(seg.id);
                            }}
                            className="text-xs font-semibold text-slate-800 truncate text-left hover:text-teal-700"
                            title="Double-cliquer pour renommer"
                          >
                            {seg.name}
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-[11px] font-mono text-slate-500">
                        <span className="font-semibold text-slate-700">
                          {formatDistance(stats.distanceMeters)}
                        </span>
                        {stats.hasElevation && (
                          <>
                            <span className="text-emerald-700">+{stats.elevationGain}m</span>
                            <span className="text-rose-600">-{stats.elevationLoss}m</span>
                          </>
                        )}
                        <span>{stats.pointCount} pts</span>
                      </div>
                    </div>

                    {/* Reorder & Visibility */}
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveSegment(idx, idx - 1);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                        title="Monter dans l'ordre"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === segments.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveSegment(idx, idx + 1);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                        title="Descendre dans l'ordre"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleVisibility(seg.id);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                        title={seg.visible ? 'Masquer ce segment' : 'Afficher ce segment'}
                      >
                        {seg.visible ? (
                          <Eye className="w-3.5 h-3.5 text-teal-700" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Quick Actions bar */}
                  <div
                    className="flex items-center justify-between gap-1 px-2.5 py-1.5 border-t border-slate-100 bg-slate-50/70 rounded-b-xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-0.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onEditSegmentPoints(seg.id)}
                        className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium text-slate-600 hover:bg-teal-50 hover:text-teal-800 transition"
                        title="Éditer les points sur la carte"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Points</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onReverseSegment(seg.id)}
                        className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition"
                        title="Inverser le sens du tracé"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>Inverser</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isTrimOpen) {
                            onSetTrimPreview(null);
                          } else {
                            setSimplifyOpenId(null);
                            onSetTrimPreview({
                              segmentId: seg.id,
                              startIdx: 0,
                              endIdx: Math.max(0, seg.points.length - 1),
                            });
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium transition ${
                          isTrimOpen
                            ? 'bg-amber-100 text-amber-900'
                            : 'text-slate-600 hover:bg-amber-50 hover:text-amber-800'
                        }`}
                        title="Rogner le début ou la fin du segment"
                      >
                        <Scissors className="w-3 h-3" />
                        <span>Rogner</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSetTrimPreview(null);
                          setSimplifyOpenId(isSimplifyOpen ? null : seg.id);
                        }}
                        className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium transition ${
                          isSimplifyOpen
                            ? 'bg-indigo-100 text-indigo-900'
                            : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-800'
                        }`}
                        title="Simplifier / lisser les points GPS (Douglas-Peucker)"
                      >
                        <Sparkles className="w-3 h-3" />
                      </button>
                      {segments.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => onOpenLoopSplice(null, seg.id)}
                          className="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-medium text-purple-700 hover:bg-purple-50 hover:text-purple-900 transition"
                          title="Insérer ce segment en boucle / variante au milieu d'une autre trace et recalculer les km"
                        >
                          <GitBranch className="w-3 h-3" />
                          <span>Boucle</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onZoomSegment(seg.id)}
                        className="p-1 rounded text-slate-400 hover:text-teal-700 hover:bg-slate-200/60"
                        title="Centrer la carte sur ce segment"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateSegment(seg.id)}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                        title="Dupliquer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSegment(seg.id)}
                        className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                        title="Supprimer ce segment"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Trim Sliders */}
                  {isTrimOpen && trimPreview && seg.points.length >= 2 && (
                    <div
                      className="p-2.5 border-t border-amber-200 bg-amber-50/70 space-y-2 rounded-b-xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-[11px] font-semibold text-amber-900 flex justify-between">
                        <span>Rogner le chevauchement</span>
                        <span className="font-mono">
                          {trimPreview.endIdx - trimPreview.startIdx + 1} / {seg.points.length} pts
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] text-slate-700">
                          <span className="flex justify-between">
                            <span>Couper le début :</span>
                            <span className="font-mono">Point #{trimPreview.startIdx + 1}</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(0, trimPreview.endIdx - 1)}
                            value={trimPreview.startIdx}
                            onChange={(e) =>
                              onSetTrimPreview({
                                ...trimPreview,
                                startIdx: Number(e.target.value),
                              })
                            }
                            className="w-full accent-amber-600 mt-0.5"
                          />
                        </label>

                        <label className="block text-[11px] text-slate-700">
                          <span className="flex justify-between">
                            <span>Couper la fin :</span>
                            <span className="font-mono">Point #{trimPreview.endIdx + 1}</span>
                          </span>
                          <input
                            type="range"
                            min={Math.min(seg.points.length - 1, trimPreview.startIdx + 1)}
                            max={seg.points.length - 1}
                            value={trimPreview.endIdx}
                            onChange={(e) =>
                              onSetTrimPreview({
                                ...trimPreview,
                                endIdx: Number(e.target.value),
                              })
                            }
                            className="w-full accent-amber-600 mt-0.5"
                          />
                        </label>
                      </div>

                      <div className="flex justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onSetTrimPreview(null)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          Annuler
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onApplyTrim(seg.id, trimPreview.startIdx, trimPreview.endIdx)
                          }
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700"
                        >
                          Appliquer la coupe
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Douglas-Peucker Simplifier */}
                  {isSimplifyOpen && (
                    <div
                      className="p-2.5 border-t border-indigo-200 bg-indigo-50/60 space-y-2 rounded-b-xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-[11px] font-semibold text-indigo-900 flex justify-between">
                        <span>Simplification Douglas-Peucker</span>
                        <span className="font-mono">
                          {seg.points.length} → {simplifiedPreviewCount} pts
                        </span>
                      </div>
                      <label className="block text-[11px] text-slate-700">
                        <span className="flex justify-between">
                          <span>Tolérance d'écart max :</span>
                          <span className="font-mono font-semibold">{simplifyTolerance} m</span>
                        </span>
                        <input
                          type="range"
                          min={1}
                          max={30}
                          step={1}
                          value={simplifyTolerance}
                          onChange={(e) => setSimplifyTolerance(Number(e.target.value))}
                          className="w-full accent-indigo-600 mt-0.5"
                        />
                      </label>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSimplifyOpenId(null)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                        >
                          Fermer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSimplifySegment(seg.id, simplifyTolerance);
                            setSimplifyOpenId(null);
                          }}
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                        >
                          Simplifier
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Junction connector card between visible segment i and i+1 */}
                {junction &&
                  (junction.gapMeters >= 5 ||
                    junction.overlapSuggestion ||
                    junction.loopSpliceSuggestion) && (
                    <div
                      className={`mx-2 my-1 px-2.5 py-2 rounded-lg border border-dashed text-[11px] space-y-1.5 ${
                        junction.loopSpliceSuggestion
                          ? 'border-purple-300 bg-purple-50/80'
                          : 'border-amber-300 bg-amber-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold flex items-center gap-1.5 ${
                            junction.loopSpliceSuggestion
                              ? 'text-purple-900'
                              : 'text-amber-900'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              junction.loopSpliceSuggestion
                                ? 'bg-purple-600'
                                : 'bg-amber-500'
                            }`}
                          />
                          {junction.loopSpliceSuggestion
                            ? `Boucle / variante détectée (sortie PK ${(
                                junction.loopSpliceSuggestion.exitPkMeters / 1000
                              ).toFixed(1)} → retour PK ${(
                                junction.loopSpliceSuggestion.rejoinPkMeters / 1000
                              ).toFixed(1)})`
                            : junction.overlapSuggestion
                            ? `Chevauchement détecté (${formatDistance(junction.gapMeters)})`
                            : `Écart de jonction : ${formatDistance(junction.gapMeters)}`}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {junction.loopSpliceSuggestion && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenLoopSplice(
                                junction.loopSpliceSuggestion!.baseSegmentId,
                                junction.loopSpliceSuggestion!.loopSegmentId
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-700 text-white font-semibold hover:bg-purple-800 transition text-[11px]"
                            title="Insère la boucle à l'embranchement exact et recalcule tous les kilomètres sans fausse liaison"
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>Insérer la boucle & recalculer les km</span>
                          </button>
                        )}

                        {junction.overlapSuggestion && (
                          <button
                            type="button"
                            onClick={() => onApplyOverlapTrim(junction)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600 text-white font-semibold hover:bg-rose-700 transition text-[11px]"
                            title={`Coupe ${junction.overlapSuggestion.removedPointsA} pts à la fin et ${junction.overlapSuggestion.removedPointsB} pts au début (jointure à ${junction.overlapSuggestion.joinDistanceMeters} m)`}
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>Raccorder le chevauchement</span>
                          </button>
                        )}

                        {junction.gapMeters >= 15 && (
                          <button
                            type="button"
                            disabled={routingJunctionKey !== null}
                            onClick={() => onRouteJunction(junction, routeProfile)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-teal-700 text-white font-semibold hover:bg-teal-800 disabled:opacity-50 transition text-[11px]"
                          >
                            {routingJunctionKey === `${junction.fromSegmentId}_${junction.toSegmentId}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Route className="w-3 h-3" />
                            )}
                            <span>
                              Router ({routeProfile === 'trail' ? 'Trail' : 'Route'})
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Global Tools Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onStartManualSegment}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-medium transition"
          >
            <Plus className="w-3.5 h-3.5 text-teal-700" />
            <span>Nouveau tracé</span>
          </button>

          <button
            type="button"
            disabled={segments.filter((s) => s.visible).length < 2}
            onClick={onMergeAllSegments}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-teal-50 hover:border-teal-400 hover:text-teal-800 disabled:opacity-40 text-xs font-medium transition"
            title="Regrouper tous les segments visibles en un seul tracé éditable"
          >
            <GitMerge className="w-3.5 h-3.5 text-teal-700" />
            <span>Fusionner tout</span>
          </button>
        </div>

        <button
          type="button"
          disabled={isFetchingElevations || segments.length === 0}
          onClick={onEnrichElevations}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-white hover:bg-slate-900 disabled:opacity-40 text-xs font-medium transition"
          title="Récupère les altitudes réelles via l'API gratuite IGN Géoplateforme (France) / Open-Meteo"
        >
          {isFetchingElevations ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>
                Altitudes...{' '}
                {elevationProgress
                  ? `${elevationProgress.done}/${elevationProgress.total}`
                  : ''}
              </span>
            </>
          ) : (
            <>
              <Mountain className="w-3.5 h-3.5 text-teal-300" />
              <span>Actualiser les altitudes (IGN / Open-Meteo)</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
