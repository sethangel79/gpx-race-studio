import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Save,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  MapLayerId,
  SavedProjectRecord,
} from '../types/gpx';
import { MAP_LAYERS } from '../utils/waypointMeta';

interface ProjectsSettingsModalProps {
  isOpen: boolean;
  initialTab?: 'projects' | 'settings';
  currentCourseName: string;
  lastAutoSaveAt: string | null;
  savedProjects: SavedProjectRecord[];
  settings: AppSettings;

  onClose: () => void;
  onSaveProjectToBrowser: () => void;
  onLoadProjectFromBrowser: (record: SavedProjectRecord) => void;
  onDeleteProjectFromBrowser: (id: string) => void;
  onExportJsonFile: () => void;
  onImportJsonFileClick: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => void;
}

export const ProjectsSettingsModal: React.FC<ProjectsSettingsModalProps> = ({
  isOpen,
  initialTab = 'projects',
  currentCourseName,
  lastAutoSaveAt,
  savedProjects,
  settings,
  onClose,
  onSaveProjectToBrowser,
  onLoadProjectFromBrowser,
  onDeleteProjectFromBrowser,
  onExportJsonFile,
  onImportJsonFileClick,
  onUpdateSettings,
  onResetSettings,
}) => {
  const [tab, setTab] = useState<'projects' | 'settings'>(initialTab);

  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[1050] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTab('projects')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'projects'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Projets &amp; État ({savedProjects.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === 'settings'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Paramètres &amp; PC Course</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'projects' ? (
            <div className="space-y-4">
              {/* Auto-save Banner */}
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    <strong>Sauvegarde automatique active</strong> : votre état complet (calques, traces, signaleurs, paramètres) est restauré automatiquement à la réouverture.
                    {lastAutoSaveAt && (
                      <span className="text-emerald-700 font-mono ml-1">
                        ({lastAutoSaveAt})
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {/* Save current workspace / Export / Import */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Projet en cours : {currentCourseName}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Enregistrez une copie nommée dans votre navigateur ou exportez un fichier .json
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={onSaveProjectToBrowser}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Enregistrer ici</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportJsonFile}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Fichier .JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onImportJsonFileClick();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Ouvrir .JSON</span>
                  </button>
                </div>
              </div>

              {/* Saved Local Projects List */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Projets enregistrés dans ce navigateur
                </div>
                {savedProjects.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    Aucun projet archivé pour le moment. Cliquez sur <strong>Enregistrer ici</strong> pour conserver un instantané de votre course.
                  </div>
                ) : (
                  savedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white hover:border-teal-300 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 truncate">
                          {proj.name}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>
                            {new Date(proj.updatedAt).toLocaleString('fr-FR', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </span>
                          <span>•</span>
                          <span>{proj.courseCount} parcours</span>
                          <span>•</span>
                          <span>{proj.marshalCount} signaleur(s)</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadProjectFromBrowser(proj);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 text-teal-800 hover:bg-teal-100 text-xs font-bold transition"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Ouvrir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProjectFromBrowser(proj.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Supprimer ce projet local"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Contacts PC Course &amp; Fiches Signaleurs
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Nom de l'organisateur / Club
                    </span>
                    <input
                      type="text"
                      value={settings.organizerName}
                      onChange={(e) =>
                        onUpdateSettings({ organizerName: e.target.value })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none focus:border-teal-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Date de l'épreuve
                    </span>
                    <input
                      type="text"
                      value={settings.eventDate}
                      onChange={(e) =>
                        onUpdateSettings({ eventDate: e.target.value })
                      }
                      placeholder="Ex. Dimanche 14 juin 2026"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none focus:border-teal-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Téléphone PC Course
                    </span>
                    <input
                      type="text"
                      value={settings.pcCoursePhone}
                      onChange={(e) =>
                        onUpdateSettings({ pcCoursePhone: e.target.value })
                      }
                      placeholder="Ex. 06 12 34 56 78"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none focus:border-teal-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Téléphone Secours / Urgences
                    </span>
                    <input
                      type="text"
                      value={settings.emergencyPhone}
                      onChange={(e) =>
                        onUpdateSettings({ emergencyPhone: e.target.value })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none focus:border-teal-500"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Consigne de débalisage par défaut
                  </span>
                  <textarea
                    rows={2}
                    value={settings.defaultDebalisageNote}
                    onChange={(e) =>
                      onUpdateSettings({ defaultDebalisageNote: e.target.value })
                    }
                    className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none focus:border-teal-500 resize-none"
                  />
                </label>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-900">
                  Préférences carte &amp; édition (enregistrées automatiquement)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Fond de carte par défaut
                    </span>
                    <select
                      value={settings.activeLayer}
                      onChange={(e) =>
                        onUpdateSettings({
                          activeLayer: e.target.value as MapLayerId,
                        })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {(Object.keys(MAP_LAYERS) as MapLayerId[]).map((id) => (
                        <option key={id} value={id}>
                          {MAP_LAYERS[id].name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Routage par défaut
                    </span>
                    <select
                      value={settings.routeProfile}
                      onChange={(e) =>
                        onUpdateSettings({
                          routeProfile: e.target.value as 'trail' | 'road',
                        })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="trail">Trail / Sentier (BRouter)</option>
                      <option value="road">Route / Bitume (OSRM)</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Intervalle PK
                    </span>
                    <select
                      value={settings.kmInterval}
                      onChange={(e) =>
                        onUpdateSettings({ kmInterval: Number(e.target.value) })
                      }
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      {[1, 2, 5, 10].map((km) => (
                        <option key={km} value={km}>
                          Tous les {km} km
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={onResetSettings}
                    className="text-[11px] font-semibold text-rose-700 hover:underline"
                  >
                    Réinitialiser les paramètres par défaut
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
