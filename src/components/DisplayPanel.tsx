import React from 'react';
import { Compass, Layers, MapPin, Milestone, Mountain, Navigation, Palette } from 'lucide-react';
import { MapLayerId } from '../types/gpx';
import { MAP_LAYERS } from '../utils/waypointMeta';

interface DisplayPanelProps {
  activeLayer: MapLayerId;
  unifiedColorView: boolean;
  showKmMarkers: boolean;
  kmInterval: number;
  showDirectionArrows: boolean;
  showJunctions: boolean;
  showSignage: boolean;
  showLogistics: boolean;
  autoFetchPointElevation: boolean;

  onSelectLayer: (layer: MapLayerId) => void;
  onToggleUnifiedColor: (v: boolean) => void;
  onToggleKmMarkers: (v: boolean) => void;
  onChangeKmInterval: (km: number) => void;
  onToggleDirectionArrows: (v: boolean) => void;
  onToggleJunctions: (v: boolean) => void;
  onToggleSignage: (v: boolean) => void;
  onToggleLogistics: (v: boolean) => void;
  onToggleAutoElevation: (v: boolean) => void;
}

const LAYER_ORDER: MapLayerId[] = [
  'ign_plan',
  'opentopomap',
  'osm',
  'cyclosm',
  'ign_ortho',
  'esri_sat',
];

export const DisplayPanel: React.FC<DisplayPanelProps> = ({
  activeLayer,
  unifiedColorView,
  showKmMarkers,
  kmInterval,
  showDirectionArrows,
  showJunctions,
  showSignage,
  showLogistics,
  autoFetchPointElevation,
  onSelectLayer,
  onToggleUnifiedColor,
  onToggleKmMarkers,
  onChangeKmInterval,
  onToggleDirectionArrows,
  onToggleJunctions,
  onToggleSignage,
  onToggleLogistics,
  onToggleAutoElevation,
}) => {
  return (
    <div className="p-3 space-y-5 overflow-y-auto h-full">
      {/* Base Maps */}
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 mb-2">
          <Layers className="w-3.5 h-3.5 text-teal-700" />
          <span>Fonds de carte gratuits (Route & Trail)</span>
        </div>
        <div className="space-y-1.5">
          {LAYER_ORDER.map((id) => {
            const cfg = MAP_LAYERS[id];
            const active = activeLayer === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectLayer(id)}
                className={`w-full text-left px-3 py-2 rounded-xl border transition ${
                  active
                    ? 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">{cfg.name}</span>
                  {active && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-700 text-white">
                      Actif
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{cfg.subtitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Overlays & Track visual options */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
          <Compass className="w-3.5 h-3.5 text-teal-700" />
          <span>Repères & Affichage du tracé</span>
        </div>

        {/* KM Markers */}
        <div className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-2">
          <label className="flex items-center justify-between cursor-pointer text-xs font-medium text-slate-800">
            <span className="flex items-center gap-2">
              <Milestone className="w-4 h-4 text-teal-700" />
              <span>Repères kilométriques (PK)</span>
            </span>
            <input
              type="checkbox"
              checked={showKmMarkers}
              onChange={(e) => onToggleKmMarkers(e.target.checked)}
              className="accent-teal-700 w-4 h-4"
            />
          </label>
          {showKmMarkers && (
            <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-100">
              <span>Intervalle :</span>
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                {[1, 2, 5, 10].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => onChangeKmInterval(km)}
                    className={`px-2 py-0.5 rounded-md font-semibold transition ${
                      kmInterval === km
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-medium text-slate-800">
          <span className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-teal-700" />
            <span>Flèches de sens du parcours</span>
          </span>
          <input
            type="checkbox"
            checked={showDirectionArrows}
            onChange={(e) => onToggleDirectionArrows(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-medium text-slate-800">
          <span className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-teal-700" />
            <span>Couleur unifiée (vue trace fusionnée)</span>
          </span>
          <input
            type="checkbox"
            checked={unifiedColorView}
            onChange={(e) => onToggleUnifiedColor(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-medium text-slate-800">
          <span>Afficher les alertes de jonction / écarts</span>
          <input
            type="checkbox"
            checked={showJunctions}
            onChange={(e) => onToggleJunctions(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-medium text-slate-800">
          <span className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-700" />
            <span>Afficher la signalétique (flèches)</span>
          </span>
          <input
            type="checkbox"
            checked={showSignage}
            onChange={(e) => onToggleSignage(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-medium text-slate-800">
          <span className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-orange-600" />
            <span>Afficher la logistique (ravitos, signaleurs)</span>
          </span>
          <input
            type="checkbox"
            checked={showLogistics}
            onChange={(e) => onToggleLogistics(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-medium text-slate-800">
          <span className="flex items-center gap-2">
            <Mountain className="w-4 h-4 text-emerald-700" />
            <span>Altitude auto sur points créés/déplacés</span>
          </span>
          <input
            type="checkbox"
            checked={autoFetchPointElevation}
            onChange={(e) => onToggleAutoElevation(e.target.checked)}
            className="accent-teal-700 w-4 h-4"
          />
        </label>
      </div>

      <div className="text-[11px] text-slate-500 bg-slate-100 rounded-xl p-3 leading-relaxed">
        <strong>100 % gratuit & sans clé API :</strong> les cartes utilisent IGN Géoplateforme (Licence Ouverte), OpenStreetMap, OpenTopoMap, CyclOSM et Esri. Le routage utilise BRouter / OSRM et l'altimétrie IGN / Open-Meteo. Tout traitement GPX reste dans votre navigateur.
      </div>
    </div>
  );
};
