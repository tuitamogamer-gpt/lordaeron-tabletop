import { BASE_PACK as pack, DEFAULT_SETUP } from '../data/base';
import { createGame } from '../rules/game';
import { importSession, newSession } from '../rules/session';

export const SAVE_KEY = 'lordaeron-base-save-v7';
export const PREVIOUS_SAVE_KEY = `${SAVE_KEY}-before-new`;
export const RECOVERY_SAVE_KEY = `${SAVE_KEY}-recovery`;
export const BOTS_KEY = 'lordaeron-base-bots-v3';

export const PREVIOUS_BOTS_KEY = `${PREVIOUS_SAVE_KEY}-bots`;

// The active session is written last. A quota error must not turn a swap
// between two campaigns into two copies of the same campaign.
const keys = {
 recovery: RECOVERY_SAVE_KEY, previous: PREVIOUS_SAVE_KEY, previousBots: PREVIOUS_BOTS_KEY,
 bots: BOTS_KEY, active: SAVE_KEY,
};
type Field = keyof typeof keys;
const fields = Object.keys(keys) as Field[];
export type Files = Record<Field, string | null>;

export function readFiles(): Files | null {
 try {
  const files = {} as Files;
  for (const field of fields) files[field] = localStorage.getItem(keys[field]);
  return files;
 } catch { return null; }
}

export function matches(files: Files, current: Files) {
 return fields.every(field => current[field] === files[field]);
}

function write(field: Field, value: string | null) {
 if (value === null) localStorage.removeItem(keys[field]);
 else localStorage.setItem(keys[field], value);
}

export function persist(files: Files, next: Files) {
 const current = readFiles();
 if (!current) return 'unavailable';
 if (!matches(files, current)) return 'conflict';
 const changed: Field[] = [];
 try {
  for (const field of fields) {
   if (files[field] === next[field]) continue;
   write(field, next[field]);
   changed.push(field);
  }
  return 'saved';
 } catch {
  for (const field of changed.reverse()) {
   try {
    if (localStorage.getItem(keys[field]) === next[field]) write(field, files[field]);
   } catch { /* Storage remains unavailable. Do not overwrite any other tab's changes. */ }
  }
  return 'unavailable';
 }
}

export function recoverySave() {
 try {
  const current = localStorage.getItem(RECOVERY_SAVE_KEY);
  if (current) return current;
  // Older releases archived failed imports under timestamped keys.
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!)
   .filter(key => key.startsWith(`${RECOVERY_SAVE_KEY}-`)).sort().reverse();
  return keys.length ? localStorage.getItem(keys[0]) : null;
 } catch { return null; }
}

type LoadedCampaign = ReturnType<typeof importSession> & {
 needsSetup?: boolean;
 unreadableSave?: string;
 storageUnavailable?: boolean;
};

export function loadCampaign(files = readFiles()): LoadedCampaign {
 const raw = files?.active;
 if (raw) {
  try { return importSession(pack, raw); }
  catch { /* Keep the original file available for recovery. */ }
 }
 return {
  state: createGame(pack, DEFAULT_SETUP), session: newSession(pack, DEFAULT_SETUP),
  needsSetup: true, unreadableSave: raw || undefined, storageUnavailable: !files,
 };
}

export function loadBots(roster: string[], raw?: string | null) {
 try {
  const saved: unknown = JSON.parse((raw === undefined ? localStorage.getItem(BOTS_KEY) : raw) ?? 'null');
  if (Array.isArray(saved)) return [...new Set(saved.filter((id): id is string => typeof id === 'string' && roster.includes(id)))];
 } catch { /* Use the campaign's actual roster when the preference cannot be read. */ }
 return roster.slice(1);
}
