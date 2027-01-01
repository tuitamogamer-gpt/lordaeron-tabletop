import { ROOM_CODE, type RoomView } from './online';

const KEY = 'lordaeron-online-v1';
interface Seat {
 token: string;
 at: number;
 // The first version kept only the key and date. Existing seats still work.
 name?: string;
 overlord?: string;
 started?: boolean;
}
interface Saved { current?: string; name?: string; rooms: Record<string, Seat>; }

function saved(): Saved {
 const result: Saved = { rooms: {} };
 try {
  const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
  if (typeof value?.name === 'string') result.name = value.name.slice(0, 24);
  for (const [code, seat] of Object.entries(value?.rooms ?? {})) {
   if (!ROOM_CODE.test(code) || typeof seat?.token !== 'string' || seat.token.length < 20 || seat.token.length > 128) continue;
   result.rooms[code] = {
    token: seat.token, at: Number.isFinite(seat.at) ? seat.at : 0,
    name: typeof seat.name === 'string' ? seat.name.slice(0, 24) : undefined,
    overlord: typeof seat.overlord === 'string' ? seat.overlord : undefined, started: seat.started === true,
   };
  }
  if (typeof value?.current === 'string' && ROOM_CODE.test(value.current) && result.rooms[value.current]) result.current = value.current;
 } catch { /* A blocked or malformed browser store must not prevent joining. */ }
 return result;
}
function save(change: (v: Saved) => void) {
 try {
  const value = saved();
  change(value);
  // A clock change or two welcomes in the same millisecond must not evict the current seat.
  value.rooms = Object.fromEntries(Object.entries(value.rooms)
   .sort(([idA, a], [idB, b]) => Number(idB === value.current) - Number(idA === value.current) || b.at - a.at)
   .slice(0, 20));
  localStorage.setItem(KEY, JSON.stringify(value));
  return true;
 } catch { return false; }
}

export const savedName = () => saved().name ?? '';
export const savedToken = (code: string) => ROOM_CODE.test(code) ? saved().rooms[code]?.token : undefined;
export function recentRooms() {
 const { current, rooms } = saved();
 return Object.entries(rooms)
  .map(([id, { at, name, overlord, started }]) => ({ id, at, name, overlord, started }))
  .sort((a, b) => Number(b.id === current) - Number(a.id === current) || b.at - a.at);
}
export function rememberSeat(room: RoomView, me: string, token: string) {
 return save(value => {
  const name = room.members.find(m => m.id === me)?.name;
  value.current = room.id;
  value.rooms[room.id] = { token, at: Date.now(), name, overlord: room.config.overlord, started: room.started };
  if (name) value.name = name;
 });
}
export function leaveSeat(code: string, forget = false) {
 save(value => {
  if (forget) delete value.rooms[code];
  if (value.current === code) delete value.current;
 });
}

/** Accept a bare code or copy just the code from an invitation. Never navigate to pasted text. */
function normalizeCode(text: string | null) {
 const code = text?.trim().toUpperCase();
 return code && ROOM_CODE.test(code) ? code : undefined;
}
export function invitedRoom(search = typeof location === 'undefined' ? '' : location.search) {
 return normalizeCode(new URLSearchParams(search).get('room'));
}
export function roomCode(text: string) {
 const value = text.trim();
 if (/^https?:\/\//i.test(value)) {
  try { return invitedRoom(new URL(value).search); } catch { return undefined; }
 }
 return normalizeCode(value.replace(/^([a-z0-9]{3})[ -]([a-z0-9]{3})$/i, '$1$2'));
}
export const inviteLink = (room: string) => `${location.origin}${location.pathname}?room=${room}`;
export function clearInvitation() {
 try {
  const url = new URL(location.href);
  if (!url.searchParams.has('room')) return;
  url.searchParams.delete('room');
  history.replaceState(history.state, '', url);
 } catch { /* The address bar is read only in some embedded browsers. */ }
}
export function resumeSeat() {
 const value = saved();
 const code = new URLSearchParams(location.search).has('room') ? invitedRoom() : value.current;
 const token = code && value.rooms[code]?.token;
 return code && token ? { t: 'resume' as const, room: code, token } : undefined;
}
