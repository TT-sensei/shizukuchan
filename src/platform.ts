import { STAGE_ORDER } from './ruby';
import type { GameProgress, QuizRecord, StageId, StageRecord } from './types';

const STORAGE_KEY = 'shizuku_water_plant_save_v2_9stages';
const memoryFallback = new Map<string, string>();

export interface SavedState {
  cleared: Record<StageId, boolean>;
  records: Record<StageId, StageRecord>;
  quizRecord: QuizRecord;
  shizukuLevel: 0 | 1 | 2 | 3 | 4;
}

function readLocalFallback(key: string): SavedState | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as SavedState;
  } catch {
    const mem = memoryFallback.get(key);
    if (mem) {
      try {
        return JSON.parse(mem) as SavedState;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function writeLocalFallback(key: string, value: SavedState): void {
  const serialized = JSON.stringify(value);
  memoryFallback.set(key, serialized);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    // Ignore SecurityError in sandboxed iframes
  }
}

export async function loadSavedState(): Promise<SavedState | null> {
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage) {
    try {
      const data = await Promise.race([
        pfStorage.get<SavedState>(STORAGE_KEY),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 900)),
      ]);
      if (data && typeof data === 'object') return data;
    } catch {
      // Fall back safely
    }
  }
  return readLocalFallback(STORAGE_KEY);
}

export function saveGameProgress(progress: GameProgress): void {
  const records = {} as Record<StageId, StageRecord>;
  for (const id of STAGE_ORDER) {
    records[id] = { ...progress.records[id] };
  }
  const payload: SavedState = {
    cleared: { ...progress.cleared },
    records,
    quizRecord: { ...progress.quizRecord },
    shizukuLevel: progress.shizukuLevel,
  };
  writeLocalFallback(STORAGE_KEY, payload);
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage) {
    void pfStorage.set(STORAGE_KEY, payload).catch(() => {});
  }
}
