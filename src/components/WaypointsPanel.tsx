import React, { useMemo, useState } from 'react';
import {
  Crosshair,
  FileSpreadsheet,
  Magnet,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { EditorMode, RaceWaypoint, WaypointCategory } from '../types/gpx';
import { formatPk } from '../utils/geometry';
import {
  LOGISTICS_CATEGORIES,
  SIGNAGE_CATEGORIES,
  WAYPOINT_META,
} from '../utils/waypointMeta';

interface WaypointsPanelProps {
  waypoints: RaceWaypoint[];
  selectedWaypointId: string | null;
  editorMode: EditorMode;
  activeWaypointCategory: WaypointCategory;
  snapWaypointsToTrack: boolean;
  hasTrack: boolean;

  onActivatePlacement: (category: WaypointCategory) => void;
  onCancelPlacement: () => void;
  onToggleSnap: (val: boolean) => void;
  onSelectWaypoint: (id: string | null) => void;
  onFocusWaypoint: (wp: RaceWaypoint) => void;
  onUpdateWaypoint: (id: string, patch: Partial<RaceWaypoint>) => void;
  onDeleteWaypoint: (id: string) => void;
  onAutoDetectSignage: (angleThreshold: number, minSpacing: number) => void;
  onClearSignage: () => void;
  onExportCsv: () => void;
}

export const WaypointsPanel: React.FC<WaypointsPanelProps> = ({
  waypoints,
  selectedWaypointId,
  editorMode,
  activeWaypointCategory,
  snapWaypointsToTrack,
  hasTrack,
  onActivatePlacement,
  onCancelPlacement,
  onToggleSnap,
  onSelectWaypoint,
  onFocusWaypoint,
  onUpdateWaypoint,
  onDeleteWaypoint,
  onAutoDetectSignage,
  onClearSignage,
  onExportCsv,
}) => {
  const [filter, setFilter] = useState<'all' | 'signage' | 'logistics'>('all');
  const [showAutoDetect, setShowAutoDetect] = useState(false);
  const [angleThreshold, setAngleThreshold] = useState(50);
  const [minSpacing, setMinSpacing] = useState(120);

  const sortedWaypoints = useMemo(() => {
    return [...waypoints]
      .filter((wp) => {
        if (filter === 'all') return true;
        return WAYPOINT_META[wp.category].group === filter;
      })
      .sort((a, b) => {
        const pkA = a.pkMeters ?? Number.POSITIVE_INFINITY;
        const pkB = b.pkMeters ?? Number.POSITIVE_INFINITY;
        return pkA - pkB;
      });
  }, [waypoints, filter]);

  const signageCount = waypoints.filter(
    (w) => WAYPOINT_META[w.category].group === 'signage'
  ).length;
  const logisticsCount = waypoints.length - signageCount;

  const selectedWp = waypoints.find((w) => w.id === selectedWaypointId) ?? null;

  const renderPaletteButton = (cat: WaypointCategory) => {
    const meta = WAYPOINT_META[cat];
    const isActive =
      editorMode === 'place_waypoint' && activeWaypointCategory === cat;

    return (
      <button
        key={cat}
        type="button"
        onClick={() =>
          isActive ? onCancelPlacement() : onActivatePlacement(cat)
        }
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left transition ${
          isActive
            ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/20 text-blue-900 shadow-xs'
            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-700'
        }`}
        title={`Cliquer puis poser "${meta.label}" sur la carte`}
      >
        <span
          className="w-5 h-5 flex items-center justify-center shrink-0"
          style={{
            background: meta.bgColor,
            color: meta.color,
            borderRadius: meta.shape === 'sign_square' ? '5px' : '9999px',
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            dangerouslySetInnerHTML={{ __html: meta.svgInner }}
          />
        </span>
        <span className="text-[11px] font-medium truncate">{meta.shortLabel}</span>
      </button>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Placement Palette */}
      <div className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
        {/* Signalétique embranchements */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-blue-900">
              Signalétique embranchements
            </span>
            <button
              type="button"
              onClick={() => setShowAutoDetect((v) => !v)}
              disabled={!hasTrack}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-40"
              title="Détecter automatiquement les virages marqués sur la trace"
            >
              <Sparkles className="w-3 h-3" />
              <span>Auto-virages</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SIGNAGE_CATEGORIES.map(renderPaletteButton)}
          </div>
        </div>

        {/* Auto-detect signage mini-box */}
        {showAutoDetect && (
          <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2 text-[11px]">
            <div className="font-semibold text-blue-950">
              Suggérer les flèches aux virages
            </div>
            <label className="block text-slate-700">
              <span className="flex justify-between">
                <span>Angle minimum du virage :</span>
                <span className="font-mono font-semibold">{angleThreshold}°</span>
              </span>
              <input
                type="range"
                min={30}
                max={110}
                step={5}
                value={angleThreshold}
                onChange={(e) => setAngleThreshold(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="block text-slate-700">
              <span className="flex justify-between">
                <span>Distance min. entre flèches :</span>
                <span className="font-mono font-semibold">{minSpacing} m</span>
              </span>
              <input
                type="range"
                min={50}
                max={300}
                step={10}
                value={minSpacing}
                onChange={(e) => setMinSpacing(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
            <div className="flex items-center justify-between gap-1.5 pt-1">
              {signageCount > 0 ? (
                <button
                  type="button"
                  onClick={onClearSignage}
                  className="text-rose-700 hover:underline font-medium"
                >
                  Effacer flèches ({signageCount})
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  onAutoDetectSignage(angleThreshold, minSpacing);
                  setShowAutoDetect(false);
                }}
                className="px-2.5 py-1 rounded-md bg-blue-700 text-white font-semibold hover:bg-blue-800"
              >
                Générer les flèches
              </button>
            </div>
          </div>
        )}

        {/* Logistique de course */}
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600 mb-1.5">
            Logistique & Points de course
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {LOGISTICS_CATEGORIES.map(renderPaletteButton)}
          </div>
        </div>

        {/* Snap toggle */}
        <label className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-700 cursor-pointer select-none">
          <span className="flex items-center gap-1.5 font-medium">
            <Magnet className="w-3.5 h-3.5 text-teal-700" />
            <span>Aimanter sur le tracé (calcul PK auto)</span>
          </span>
          <input
            type="checkbox"
            checked={snapWaypointsToTrack}
            onChange={(e) => onToggleSnap(e.target.checked)}
            className="accent-teal-700 w-3.5 h-3.5 rounded"
          />
        </label>
      </div>

      {/* Selected Waypoint Inspector */}
      {selectedWp && (
        <div className="p-3 border-b border-teal-200 bg-teal-50/50 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-teal-900 uppercase tracking-wide">
              Modifier le point sélectionné
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onFocusWaypoint(selectedWp)}
                className="p-1 rounded text-teal-700 hover:bg-teal-100"
                title="Centrer sur la carte"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteWaypoint(selectedWp.id)}
                className="p-1 rounded text-rose-600 hover:bg-rose-100"
                title="Supprimer ce waypoint"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <input
            type="text"
            value={selectedWp.name}
            onChange={(e) => onUpdateWaypoint(selectedWp.id, { name: e.target.value })}
            placeholder="Nom du point / balise"
            className="w-full px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:border-teal-500 outline-none"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={selectedWp.category}
              onChange={(e) =>
                onUpdateWaypoint(selectedWp.id, {
                  category: e.target.value as WaypointCategory,
                })
              }
              className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:border-teal-500 outline-none"
            >
              <optgroup label="Signalétique embranchements">
                {SIGNAGE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {WAYPOINT_META[c].label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Logistique course">
                {LOGISTICS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {WAYPOINT_META[c].label}
                  </option>
                ))}
              </optgroup>
            </select>

            <div className="flex items-center justify-end px-2 py-1 text-[11px] font-mono bg-white/80 border border-slate-200 rounded-lg text-slate-600">
              {formatPk(selectedWp.pkMeters)}
              {selectedWp.ele !== undefined ? ` • ${Math.round(selectedWp.ele)}m` : ''}
            </div>
          </div>

          <textarea
            rows={2}
            value={selectedWp.desc}
            onChange={(e) => onUpdateWaypoint(selectedWp.id, { desc: e.target.value })}
            placeholder="Consignes bénévoles / matériel (ex: 2 flèches + rubalise, horaire barrière...)"
            className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:border-teal-500 outline-none resize-none"
          />
        </div>
      )}

      {/* Filter Bar */}
      <div className="px-3 pt-2.5 pb-1.5 flex items-center gap-1 border-b border-slate-100">
        {(
          [
            { id: 'all', label: `Tous (${waypoints.length})` },
            { id: 'signage', label: `Signalétique (${signageCount})` },
            { id: 'logistics', label: `Logistique (${logisticsCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
              filter === tab.id
                ? 'bg-slate-800 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Waypoints List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {sortedWaypoints.length === 0 ? (
          <div className="text-center py-6 px-3 text-xs text-slate-500">
            Sélectionnez une icône de signalétique ou de logistique ci-dessus puis cliquez sur la carte pour poser un waypoint.
          </div>
        ) : (
          sortedWaypoints.map((wp) => {
            const meta = WAYPOINT_META[wp.category];
            const isSelected = wp.id === selectedWaypointId;
            return (
              <div
                key={wp.id}
                onClick={() => {
                  onSelectWaypoint(wp.id);
                  onFocusWaypoint(wp);
                }}
                className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition ${
                  isSelected
                    ? 'border-teal-500 bg-teal-50/40 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span
                  className="w-6 h-6 flex items-center justify-center shrink-0"
                  style={{
                    background: meta.bgColor,
                    color: meta.color,
                    borderRadius: meta.shape === 'sign_square' ? '6px' : '9999px',
                  }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    dangerouslySetInnerHTML={{ __html: meta.svgInner }}
                  />
                </span>

                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    {wp.name}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2">
                    <span className="font-mono font-semibold text-teal-700">
                      {formatPk(wp.pkMeters)}
                    </span>
                    <span className="truncate">{meta.shortLabel}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteWaypoint(wp.id);
                  }}
                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  title="Supprimer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Export Roadbook CSV */}
      <div className="p-3 border-t border-slate-200 bg-slate-50">
        <button
          type="button"
          disabled={waypoints.length === 0}
          onClick={onExportCsv}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700 transition"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
          <span>Exporter Roadbook / Balisage (.CSV)</span>
        </button>
      </div>
    </div>
  );
};
