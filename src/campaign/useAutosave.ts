import { useEffect, useRef, useState } from 'react';
import { loadCampaign, matches, persist, readFiles, recoverySave, type Files } from './saves';

type Campaign = ReturnType<typeof loadCampaign>;
type Status = ReturnType<typeof persist>;

export function useAutosave(initial: Files | null, game: Campaign, bots: string[], online: boolean) {
 const expected = useRef(initial);
 const [status, setStatus] = useState<Status>(initial ? 'saved' : 'unavailable');
 const [recovered, setRecovered] = useState(() => game.unreadableSave ?? recoverySave());
 const [previous, setPrevious] = useState(() => ({
  session: initial?.previous ?? null, bots: initial?.previousBots ?? null,
 }));
 const conflict = status === 'conflict';

 // A storage event is a hint. Read the actual files as events can arrive late.
 // persist() also checks on every write, including when no event was delivered.
 useEffect(() => {
  if (online || conflict) return;
  function check() {
   const files = readFiles();
   if (!files) setStatus('unavailable');
   else if (expected.current && !matches(expected.current, files)) setStatus('conflict');
  }
  window.addEventListener('storage', check);
  window.addEventListener('focus', check);
  return () => {
   window.removeEventListener('storage', check);
   window.removeEventListener('focus', check);
  };
 }, [online, conflict]);

 useEffect(() => {
  if (online || conflict || !expected.current) return;
  const next = { ...expected.current, recovery: recovered };
  if (!game.needsSetup) {
   next.active = JSON.stringify(game.session);
   next.bots = JSON.stringify(bots);
   next.previous = previous.session;
   next.previousBots = previous.bots;
  }
  const result = persist(expected.current, next);
  if (result === 'saved') expected.current = next;
  setStatus(result);
 }, [game, bots, online, recovered, previous, conflict]);

 function remember(current: Campaign, seats: string[]) {
  if (!current.needsSetup) setPrevious({ session: JSON.stringify(current.session), bots: JSON.stringify(seats) });
 }

 // Called only after the player explicitly agrees to replace this tab's state.
 function reopen() {
  const files = readFiles();
  if (!files) throw new Error('Browser storage is unavailable. Export this game and try again.');
  const latest = loadCampaign(files);
  if (latest.unreadableSave) throw new Error('The other save could not be opened. This game has been kept.');
  expected.current = files;
  setPrevious({ session: files.previous, bots: files.previousBots });
  setRecovered(recoverySave());
  setStatus('saved');
  return { latest, bots: files.bots };
 }

 return { conflict, unavailable: status === 'unavailable', previous, recovered, remember, reopen };
}
