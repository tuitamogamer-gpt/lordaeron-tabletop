import { useEffect, useState } from 'react';
import { BASE_PACK } from '../data/base';
import { importSession, MAX_SESSION_SIZE, type Session } from '../rules/session';
import { counterOf } from './scan-assets';

type Props = {
 current: { session: Session; turn: number; bots: string[] } | null;
 busy: boolean;
 loadDisabled?: boolean;
 onLoad: (next: ReturnType<typeof importSession>, bots: string[]) => void;
 onDownload: (raw: string, name: string) => void;
};
type Entry = { name: string; turn: number; savedAt: number; session: Session; bots: unknown };
type Edit = { index: number; action: 'save' | 'load' | 'delete'; name: string };
const keys = [1, 2, 3].map(slot => `lordaeron-checkpoint-v1-${slot}`);
const nameLimit = 48;

// Each slot is one atomic write. Keep the exact bytes for stale-tab checks.
// Only inspect the label and setup on opening Settings. Replay a session when it is loaded.
function slot(raw: string | null): { raw: string | null; entry?: Entry } {
 if (raw !== null) {
  try {
   const value = JSON.parse(raw);
   if (typeof value?.name === 'string' && value.name.trim() && value.name.length <= nameLimit
    && Number.isSafeInteger(value.turn) && Number.isFinite(value.savedAt)
    && Number.isFinite(new Date(value.savedAt).getTime()) && value.session && typeof value.session === 'object') {
    return { raw, entry: value };
   }
  } catch { /* A damaged slot remains available for download and deletion. */ }
 }
 return { raw };
}

function readSlots() {
 try { return keys.map(key => slot(localStorage.getItem(key))); }
 catch { return null; }
}

function savedBots(bots: unknown, roster: string[]) {
 return Array.isArray(bots) ? [...new Set(bots.filter((id): id is string =>
  typeof id === 'string' && roster.includes(id)))] : [];
}

/** This setup hasn't been verified. Only display known names and assets from the local pack. */
function CheckpointParty({ entry }: { entry: Entry }) {
 const setup = entry.session.setup;
 const roster = setup?.roster;
 if (!Array.isArray(roster) || ![4, 6].includes(roster.length) || new Set(roster).size !== roster.length) return null;
 const enemy = BASE_PACK.overlords.find(o => o.id === setup.overlord);
 const heroes = roster.flatMap(id => BASE_PACK.characters.filter(c => c.id === id));
 if (!enemy || heroes.length !== roster.length || heroes.filter(c => c.faction === 'horde').length !== roster.length / 2) return null;
 const bots = savedBots(entry.bots, roster);
 return <div className="checkpoint-party">
  <span className="checkpoint-faces">{heroes.map(hero => {
   const ai = bots.includes(hero.id);
   const label = `${hero.name} · ${ai ? 'AI' : 'Player'}`;
   return <img key={hero.id} src={counterOf(hero.id)} loading="lazy" width="24" height="24"
    className={ai ? 'ai' : undefined} alt={label} title={label}/>;
  })}</span>
  <span>{enemy.name} · {bots.length ? `${bots.length} AI` : 'No AI'}</span>
 </div>;
}

export default function Checkpoints({current, busy, loadDisabled = false, onLoad, onDownload}: Props) {
 const [slots, setSlots] = useState(readSlots);
 const [edit, setEdit] = useState<Edit>();
 const [notice, setNotice] = useState<{message: string; error?: boolean}>();
 const [writing, setWriting] = useState(false);
 const disabled = busy || writing;
 const warn = (message: string) => setNotice({message, error: true});

 function refresh() {
  setSlots(readSlots());
  setEdit(undefined);
  setNotice({message: 'Checkpoints changed in another tab. Review the updated slots before continuing.'});
 }

 useEffect(() => {
  function changed(event: StorageEvent) {
   if (event.key === null || keys.includes(event.key)) refresh();
  }
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
 }, []);

 function begin(index: number, action: Edit['action']) {
  setNotice(undefined);
  setEdit({index, action, name: slots?.[index].entry?.name ?? ''});
 }

 function unchanged(index: number) {
  if (localStorage.getItem(keys[index]) === slots?.[index].raw) return true;
  refresh();
  return false;
 }

 function load(index: number, entry: Entry) {
  if (!unchanged(index)) return;
  let next: ReturnType<typeof importSession>;
  try { next = importSession(BASE_PACK, JSON.stringify(entry.session)); }
  catch {
   setEdit(undefined);
   warn('This checkpoint could not be verified. Your game is unchanged. Download the file for recovery.');
   return;
  }
  const bots = savedBots(entry.bots, next.session.setup.roster);
  setEdit(undefined);
  onLoad(next, bots);
 }

 async function confirm(edit: Edit) {
  if (!slots || disabled) return;
  const {index, action} = edit;
  const key = keys[index];
  const {entry} = slots[index];
  try {
   if (action === 'load') {
    if (entry && !loadDisabled) load(index, entry);
    return;
   }
   let raw: string | null = null;
   if (action === 'save') {
    if (!current) return;
    if (JSON.stringify(current.session).length > MAX_SESSION_SIZE || current.session.commands.length > 20000) {
     warn('This campaign is too large for a checkpoint. Export your game instead.');
     return;
    }
    raw = JSON.stringify({...current, name: edit.name.trim() || `Turn ${current.turn}`, savedAt: Date.now()});
   }
   const write = () => {
    // A storage event may not have arrived yet. Never act on an outdated confirmation.
    if (!unchanged(index)) return;
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    setSlots(values => values?.map((value, i) => i === index ? slot(raw) : value) ?? null);
    setEdit(undefined);
    setNotice({message: `Checkpoint ${index + 1} ${raw === null ? 'deleted' : 'saved'}.`});
   };
   if (navigator.locks) {
    setWriting(true);
    await navigator.locks.request(key, {ifAvailable: true}, lock => {
     if (lock) write();
     else warn('Another tab is saving this checkpoint. Try again in a moment.');
    });
   } else write();
  } catch {
   warn('Could not access this checkpoint. Check browser storage or export your game before closing this tab.');
  } finally { setWriting(false); }
 }

 return <details className="campaign-checkpoints" onToggle={e => {
  if (!e.currentTarget.open) { setEdit(undefined); setNotice(undefined); }
 }}>
  <summary>Checkpoints <span>{slots ? `${slots.filter(s => s.raw !== null).length} of 3` : 'Unavailable'}</span></summary>
  {slots ? <>
   <p>Keep up to three named saves in this browser. Loading one also restores its AI seats.</p>
   {slots.map(({raw, entry}, index) => {
    const occupied = raw !== null;
    const pending = edit?.index === index ? edit : undefined;
    const name = entry?.name ?? (occupied ? 'Unreadable checkpoint' : 'Empty slot');
    return <div key={keys[index]} className="checkpoint-slot" role="group" aria-label={`Checkpoint ${index + 1}`}>
     <div className="checkpoint-label">
      <span aria-hidden="true">{index + 1}</span>
      <div><strong>{name}</strong>
       {entry && <small>Turn {entry.turn} · <time dateTime={new Date(entry.savedAt).toISOString()}>
        {new Date(entry.savedAt).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})}
       </time></small>}
       {entry && <CheckpointParty entry={entry}/>}
      </div>
     </div>
     {pending ? <div className="checkpoint-editor" onKeyDown={e => {
      if (e.key === 'Escape' && !writing) { e.preventDefault(); e.stopPropagation(); setEdit(undefined); }
     }}>
      {pending.action === 'save' ? <>
       {occupied && <p>Replace this checkpoint with turn {current?.turn}? The old copy will be lost.</p>}
       <label>Checkpoint name<input autoFocus maxLength={nameLimit} placeholder={`Turn ${current?.turn}`}
        disabled={disabled} value={pending.name} onChange={e => setEdit({...pending, name: e.target.value})}/></label>
      </> : <p>{pending.action === 'delete' ? 'Delete this checkpoint permanently?'
       : current ? 'Load this checkpoint and replace the current game?' : 'Load this checkpoint?'}</p>}
      <div className="checkpoint-buttons">
       <button type="button" className="quiet-button" autoFocus={pending.action !== 'save'} disabled={writing}
        onClick={() => setEdit(undefined)}>Cancel</button>
       <button type="button" className="quiet-button" disabled={disabled || (pending.action === 'save' && !current) || (pending.action === 'load' && loadDisabled)}
        onClick={() => void confirm(pending)}>{pending.action === 'save' ? occupied ? 'Confirm replace' : 'Save checkpoint'
        : pending.action === 'delete' ? 'Confirm delete' : 'Confirm load'}</button>
      </div>
     </div> : <div className="checkpoint-buttons">
      {entry && <button type="button" className="quiet-button checkpoint-load" disabled={disabled || loadDisabled} onClick={() => begin(index, 'load')}>Load</button>}
      <button type="button" className="quiet-button" disabled={disabled || !current}
       onClick={() => begin(index, 'save')}>{occupied ? 'Replace' : 'Save here'}</button>
      {raw !== null && <>
       <button type="button" className="quiet-button" disabled={disabled} onClick={() => {
        try {
         if (unchanged(index)) onDownload(entry ? JSON.stringify(entry.session) : raw,
          `lordaeron-checkpoint-${index + 1}-${entry ? 'turn-' + entry.turn : 'recovery'}.json`);
        } catch { warn('The checkpoint could not be downloaded. Please try again.'); }
       }}>Download</button>
       <button type="button" className="quiet-button checkpoint-remove" disabled={disabled}
        onClick={() => begin(index, 'delete')}>Delete</button>
      </>}
     </div>}
    </div>;
   })}
   {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
  </> : <p role="alert">Checkpoints are unavailable. Allow browser storage to use them.</p>}
 </details>;
}
