import {
  AppSettings,
  ProjectStateSnapshot,
  SavedProjectRecord,
} from '../types/gpx';
import { uid } from './geometry';

const SETTINGS_KEY = 'tracecourse_studio_settings_v2';
const AUTO_STATE_FALLBACK_KEY = 'tracecourse_studio_autostate_v2';
const PROJECTS_FALLBACK_KEY = 'tracecourse_studio_projects_v2';

const IDB_NAME = 'TraceCourseStudioDB';
const IDB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_PROJECTS = 'projects';
const AUTO_STATE_KEY = 'autosave_workspace';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  activeLayer: 'ign_plan',
  routeProfile: 'trail',
  unifiedColorView: false,
  highlightOverlaps: false,
  showKmMarkers: true,
  kmInterval: 1,
  showDirectionArrows: true,
  showJunctions: true,
  showSignage: true,
  showLogistics: true,
  autoFetchPointElevation: true,
  snapWaypointsToTrack: true,
  organizerName: 'Organisation Course',
  pcCoursePhone: '',
  emergencyPhone: '112 / 15',
  eventDate: '',
  defaultDebalisageNote:
    'Retirer les flèches, panneaux et rubalises du carrefour après le passage du serre-file, puis ramener le matériel au PC Course.',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_APP_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota issues
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur IndexedDB'));
  });
}

export async function saveAutoWorkspace(
  snapshot: ProjectStateSnapshot
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(snapshot, AUTO_STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      localStorage.setItem(AUTO_STATE_FALLBACK_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore if too big for localStorage
    }
  }
}

export async function loadAutoWorkspace(): Promise<ProjectStateSnapshot | null> {
  try {
    const db = await openDb();
    const res = await new Promise<ProjectStateSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(AUTO_STATE_KEY);
      req.onsuccess = () => resolve((req.result as ProjectStateSnapshot) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res) return res;
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(AUTO_STATE_FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as ProjectStateSnapshot) : null;
  } catch {
    return null;
  }
}

export async function listSavedProjects(): Promise<SavedProjectRecord[]> {
  try {
    const db = await openDb();
    const items = await new Promise<SavedProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as SavedProjectRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch {
    try {
      const raw = localStorage.getItem(PROJECTS_FALLBACK_KEY);
      const items: SavedProjectRecord[] = raw ? JSON.parse(raw) : [];
      return items.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    } catch {
      return [];
    }
  }
}

export async function saveNamedProject(
  snapshot: ProjectStateSnapshot,
  existingId?: string
): Promise<SavedProjectRecord> {
  const record: SavedProjectRecord = {
    id: existingId ?? uid('proj'),
    name: snapshot.courseName.trim() || 'Projet sans nom',
    updatedAt: new Date().toISOString(),
    courseCount: snapshot.courses.length,
    marshalCount: snapshot.waypoints.filter((w) => w.category === 'marshal').length,
    snapshot,
  };

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return record;
  } catch {
    const all = await listSavedProjects();
    const filtered = all.filter((p) => p.id !== record.id);
    filtered.unshift(record);
    try {
      localStorage.setItem(PROJECTS_FALLBACK_KEY, JSON.stringify(filtered));
    } catch {
      // ignore
    }
    return record;
  }
}

export async function deleteSavedProject(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    const all = await listSavedProjects();
    const next = all.filter((p) => p.id !== id);
    try {
      localStorage.setItem(PROJECTS_FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
}
