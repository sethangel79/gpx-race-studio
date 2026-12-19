import React, { useEffect, useRef } from 'react';
import {
  ArrowLeftFromLine,
  ArrowLeftRight,
  ArrowRightFromLine,
  Copy,
  GitBranch,
  Maximize2,
  Pencil,
  PlusCircle,
  Route,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  MapContextMenuState,
  RaceWaypoint,
  RouteProfile,
  TrackSegment,
  WaypointCategory,
} from '../types/gpx';
import { formatPk } from '../utils/geometry';
import {
  SIGNAGE_CATEGORIES,
  WAYPOINT_META,
} from '../utils/waypointMeta';

interface MapContextMenuProps {
  menu: MapContextMenuState | null;
  segments: TrackSegment[];
  waypoints: RaceWaypoint[];
  onClose: () => void;

  onEditSegmentPoints: (segmentId: string) => void;
  onSplitSegmentAt: (segmentId: string, pointIndex: number) => void;
  onTrimSegmentBefore: (segmentId: string, pointIndex: number) => void;
  onTrimSegmentAfter: (segmentId: string, pointIndex: number) => void;
  onDeleteTrackPoint: (segmentId: string, pointIndex: number) => void;
  onReverseSegment: (segmentId: string) => void;
  onDeleteSegment: (segmentId: string) => void;
  onOpenLoopSplice: (segmentId: string) => void;

  onPlaceWaypointQuick: (category: WaypointCategory, lat: number, lon: number) => void;
  onAppendPoint: (lat: number, lon: number) => void;
  onRouteExtendTo: (lat: number, lon: number, profile: RouteProfile) => void;
  onFitBounds: () => void;

  onEditWaypoint: (waypointId: string) => void;
  onChangeWaypointCategory: (waypointId: string, category: WaypointCategory) => void;
  onDuplicateWaypoint: (waypointId: string) => void;
  onDeleteWaypoint: (waypointId: string) => void;
}

const QUICK_LOGISTICS: WaypointCategory[] = [
  'aid_water',
  'aid_food',
  'marshal',
  'cutoff',
  'danger',
  'checkpoint',
];

export const MapContextMenu: React.FC<MapContextMenuProps> = ({
  menu,
  segments,
  waypoints,
  onClose,
  onEditSegmentPoints,
  onSplitSegmentAt,
  onTrimSegmentBefore,
  onTrimSegmentAfter,
  onDeleteTrackPoint,
  onReverseSegment,
  onDeleteSegment,
  onOpenLoopSplice,
  onPlaceWaypointQuick,
  onAppendPoint,
  onRouteExtendTo,
  onFitBounds,
  onEditWaypoint,
  onChangeWaypointCategory,
  onDuplicateWaypoint,
  onDeleteWaypoint,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const MENU_W = 264;
  const MENU_H = 360;
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - MENU_W - 8));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - MENU_H - 8));

  const renderCategoryStrip = (
    title: string,
    categories: WaypointCategory[],
    onPick: (cat: WaypointCategory) => void
  ) => (
    <div className="px-2.5 py-1.5 border-t border-slate-100">
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1.5">
        {title}
      </div>
      <div className="flex items-center gap-1 flex-wrap">
        {categories.map((cat) => {
          const meta = WAYPOINT_META[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                onPick(cat);
                onClose();
              }}
              className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 hover:scale-110 transition shadow-2xs"
              style={{
                background: meta.bgColor,
                color: meta.color,
                borderRadius: meta.shape === 'sign_square' ? '7px' : '9999px',
              }}
              title={meta.label}
            >
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                dangerouslySetInnerHTML={{ __html: meta.svgInner }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );

  const itemCls =
    'w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 rounded-lg transition text-left disabled:opacity-40 disabled:pointer-events-none';
  const dangerItemCls =
    'w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition text-left disabled:opacity-40 disabled:pointer-events-none';

  return (
    <div
      ref={menuRef}
      style={{ left, top, width: MENU_W }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[1150] bg-white/98 backdrop-blur rounded-xl shadow-2xl border border-slate-200 overflow-hidden select-none"
    >
      {/* === 1. RIGHT-CLICK ON TRACK SEGMENT === */}
      {menu.kind === 'segment' && (() => {
        const seg = segments.find((s) => s.id === menu.segmentId);
        if (!seg) return null;
        const canSplit = menu.pointIndex > 0 && menu.pointIndex < seg.points.length - 1;
        const canTrimBefore = menu.pointIndex > 0 && menu.pointIndex < seg.points.length - 1;
        const canTrimAfter = menu.pointIndex > 0 && menu.pointIndex < seg.points.length - 1;

        return (
          <>
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: seg.color }}
                />
                <span className="text-xs font-bold text-slate-900 truncate">
                  {seg.name}
                </span>
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {formatPk(menu.pkMeters)} • Pt #{menu.pointIndex + 1}/{seg.points.length}
                {menu.ele !== undefined ? ` • ${Math.round(menu.ele)} m` : ''}
              </div>
            </div>

            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                className={itemCls}
                onClick={() => {
                  onEditSegmentPoints(seg.id);
                  onClose();
                }}
              >
                <Pencil className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span>Éditer les points de ce segment</span>
              </button>

              <button
                type="button"
                disabled={!canSplit}
                className={itemCls}
                onClick={() => {
                  onSplitSegmentAt(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <Scissors className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Couper le segment ici</span>
              </button>

              <button
                type="button"
                disabled={!canTrimBefore}
                className={itemCls}
                onClick={() => {
                  onTrimSegmentBefore(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <ArrowLeftFromLine className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Supprimer tout avant ce point</span>
              </button>

              <button
                type="button"
                disabled={!canTrimAfter}
                className={itemCls}
                onClick={() => {
                  onTrimSegmentAfter(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <ArrowRightFromLine className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Supprimer tout après ce point</span>
              </button>

              {segments.length >= 2 && (
                <button
                  type="button"
                  className={itemCls}
                  onClick={() => {
                    onOpenLoopSplice(seg.id);
                    onClose();
                  }}
                >
                  <GitBranch className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                  <span>Insérer en boucle / variante…</span>
                </button>
              )}

              <button
                type="button"
                className={itemCls}
                onClick={() => {
                  onReverseSegment(seg.id);
                  onClose();
                }}
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Inverser le sens du segment</span>
              </button>
            </div>

            {renderCategoryStrip('Poser signalétique ici', SIGNAGE_CATEGORIES, (cat) =>
              onPlaceWaypointQuick(cat, menu.lat, menu.lon)
            )}
            {renderCategoryStrip('Poser logistique ici', QUICK_LOGISTICS, (cat) =>
              onPlaceWaypointQuick(cat, menu.lat, menu.lon)
            )}

            <div className="p-1.5 border-t border-slate-100">
              <button
                type="button"
                className={dangerItemCls}
                onClick={() => {
                  onDeleteSegment(seg.id);
                  onClose();
                }}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Supprimer ce segment</span>
              </button>
            </div>
          </>
        );
      })()}

      {/* === 2. RIGHT-CLICK ON TRACK VERTEX === */}
      {menu.kind === 'vertex' && (() => {
        const seg = segments.find((s) => s.id === menu.segmentId);
        if (!seg) return null;
        const canSplit = menu.pointIndex > 0 && menu.pointIndex < seg.points.length - 1;
        return (
          <>
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100">
              <div className="text-xs font-bold text-slate-900">
                Point #{menu.pointIndex + 1} / {seg.points.length}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {menu.lat.toFixed(5)}, {menu.lon.toFixed(5)}
                {menu.ele !== undefined ? ` • ${Math.round(menu.ele)} m` : ''}
              </div>
            </div>

            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                disabled={seg.points.length <= 2}
                className={dangerItemCls}
                onClick={() => {
                  onDeleteTrackPoint(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Supprimer ce point</span>
              </button>
              <button
                type="button"
                disabled={!canSplit}
                className={itemCls}
                onClick={() => {
                  onSplitSegmentAt(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <Scissors className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Couper le segment ici</span>
              </button>
              <button
                type="button"
                disabled={!canSplit}
                className={itemCls}
                onClick={() => {
                  onTrimSegmentBefore(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <ArrowLeftFromLine className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Supprimer tout avant</span>
              </button>
              <button
                type="button"
                disabled={!canSplit}
                className={itemCls}
                onClick={() => {
                  onTrimSegmentAfter(seg.id, menu.pointIndex);
                  onClose();
                }}
              >
                <ArrowRightFromLine className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Supprimer tout après</span>
              </button>
            </div>

            {renderCategoryStrip('Poser signalétique sur ce point', SIGNAGE_CATEGORIES, (cat) =>
              onPlaceWaypointQuick(cat, menu.lat, menu.lon)
            )}
          </>
        );
      })()}

      {/* === 3. RIGHT-CLICK ON WAYPOINT === */}
      {menu.kind === 'waypoint' && (() => {
        const wp = waypoints.find((w) => w.id === menu.waypointId);
        if (!wp) return null;
        const meta = WAYPOINT_META[wp.category];
        return (
          <>
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100">
              <div className="text-xs font-bold text-slate-900 truncate">{wp.name}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                {meta.label} • <span className="font-mono">{formatPk(wp.pkMeters)}</span>
              </div>
            </div>

            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                className={itemCls}
                onClick={() => {
                  onEditWaypoint(wp.id);
                  onClose();
                }}
              >
                <Pencil className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span>Modifier ce waypoint</span>
              </button>
              <button
                type="button"
                className={itemCls}
                onClick={() => {
                  onDuplicateWaypoint(wp.id);
                  onClose();
                }}
              >
                <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Dupliquer ici</span>
              </button>
            </div>

            {renderCategoryStrip('Changer en signalétique', SIGNAGE_CATEGORIES, (cat) =>
              onChangeWaypointCategory(wp.id, cat)
            )}

            <div className="p-1.5 border-t border-slate-100">
              <button
                type="button"
                className={dangerItemCls}
                onClick={() => {
                  onDeleteWaypoint(wp.id);
                  onClose();
                }}
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Supprimer ce waypoint</span>
              </button>
            </div>
          </>
        );
      })()}

      {/* === 4. RIGHT-CLICK ON OPEN MAP === */}
      {menu.kind === 'map' && (
        <>
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-100">
            <div className="text-xs font-bold text-slate-900">Actions carte</div>
            <div className="text-[10px] font-mono text-slate-500 mt-0.5">
              {menu.lat.toFixed(5)}, {menu.lon.toFixed(5)}
            </div>
          </div>

          {renderCategoryStrip('Poser une signalétique ici', SIGNAGE_CATEGORIES, (cat) =>
            onPlaceWaypointQuick(cat, menu.lat, menu.lon)
          )}
          {renderCategoryStrip('Poser un point logistique ici', QUICK_LOGISTICS, (cat) =>
            onPlaceWaypointQuick(cat, menu.lat, menu.lon)
          )}

          <div className="p-1.5 border-t border-slate-100 space-y-0.5">
            <button
              type="button"
              className={itemCls}
              onClick={() => {
                onAppendPoint(menu.lat, menu.lon);
                onClose();
              }}
            >
              <PlusCircle className="w-3.5 h-3.5 text-teal-700 shrink-0" />
              <span>Ajouter un point ici (ligne droite)</span>
            </button>

            {segments.some((s) => s.visible && s.points.length > 0) && (
              <>
                <button
                  type="button"
                  className={itemCls}
                  onClick={() => {
                    onRouteExtendTo(menu.lat, menu.lon, 'trail');
                    onClose();
                  }}
                >
                  <Route className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Router jusqu'ici (Trail / Sentier)</span>
                </button>
                <button
                  type="button"
                  className={itemCls}
                  onClick={() => {
                    onRouteExtendTo(menu.lat, menu.lon, 'road');
                    onClose();
                  }}
                >
                  <Route className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>Router jusqu'ici (Route / Bitume)</span>
                </button>
              </>
            )}

            <button
              type="button"
              className={itemCls}
              onClick={() => {
                onFitBounds();
                onClose();
              }}
            >
              <Maximize2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Centrer sur tout le parcours</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
