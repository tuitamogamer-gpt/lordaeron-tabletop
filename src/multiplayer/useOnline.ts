import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Command, Setup } from '../rules/model';
import { announceUpdate, reloadForUpdate } from '../campaign/AppErrorBoundary';
import { ROOM_CODE, type Ask, type Proposal, type RoomView, type ServerMessage, type SharedPlan, type TableConfig } from './online';

/** What the table (Campaign.tsx) does when the server speaks about the campaign itself. */
export interface OnlineEvents {
 sync(setup: Setup, commands: Command[]): void;
 command(index: number, command: Command, note?: string): void;
 reject(index: number, stale: boolean, message: string): void;
 declined(by: string, command: Command): void;
 /** Another player's request to this browser while it plays the bots. */
 ask(kind: Ask, from: string, index: number): void;
 /** A bot is about to move on the driver's table. */
 think(index: number, command: Command): void;
 /** The party plan the table shares, as the server ordered it. */
 plan(plan: SharedPlan): void;
 /** The connection dropped or the room was left: nothing sent is still on its way. */
 lost(): void;
}
type Intent = { t: 'create'; name: string; config: TableConfig } | { t: 'join'; room: string; name: string } | { t: 'resume'; room: string; token: string };
interface Saved { current?: string; name?: string; rooms: Record<string, { token: string; at: number }>; }

const KEY = 'lordaeron-online-v1';
function saved(): Saved { try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null; if (v && typeof v === 'object' && v.rooms && typeof v.rooms === 'object') return v; } catch { /* start afresh */ } return { rooms: {} }; }
function save(change: (v: Saved) => void) { try { const v = saved(); change(v); const keep = Object.entries(v.rooms).sort((a, b) => b[1].at - a[1].at).slice(0, 20); v.rooms = Object.fromEntries(keep); localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* the room lasts until the tab closes */ } }
/** The room a link invites to: `?room=CODE`. */
export function invitedRoom(search = typeof location === 'undefined' ? '' : location.search): string | undefined { const code = new URLSearchParams(search).get('room')?.toUpperCase(); return code && ROOM_CODE.test(code) ? code : undefined; }
export const inviteLink = (room: string) => `${location.origin}${location.pathname}?room=${room}`;
/** The game server: the address this page came from, unless the build names another (VITE_SERVER_URL, e.g. wss://play.example.com). */
const BASE = (import.meta.env?.VITE_SERVER_URL as string | undefined)?.replace(/\/$/, '');
const socketUrl = () => BASE ? `${BASE.replace(/^http/, 'ws')}/api/ws` : `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/ws`;
const healthUrl = () => BASE ? `${BASE.replace(/^ws/, 'http')}/api/health` : '/api/health';
/** Whether this address has a game server behind it: a static copy of the game (no server) plays on one device only. */
export async function multiplayerAvailable(): Promise<boolean> { try { const r = await fetch(healthUrl(), { cache: 'no-store' }); return r.ok && (await r.json() as { multiplayer?: boolean }).multiplayer === true; } catch { return false; } }
export const savedName = () => saved().name ?? '';
export const savedToken = (room: string) => saved().rooms[room]?.token;

/** Match the entry script read by server/main.ts. This module itself lives in a lazy campaign chunk. */
export function pageBuild(doc: Document) {
 const entry = doc.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
 return entry?.src.match(/\/assets\/(index-[\w-]+\.js)(?:[?#]|$)/)?.[1];
}
const BUILD = import.meta.env?.PROD && typeof document !== 'undefined' ? pageBuild(document) : undefined;
export type OnlineStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';
export function useOnline(events: RefObject<OnlineEvents>) {
 const [status, setStatus] = useState<OnlineStatus>('idle'), [room, setRoom] = useState<RoomView>(), [me, setMe] = useState<string>(), [proposal, setProposal] = useState<Proposal>(), [error, setError] = useState('');
 const socket = useRef<WebSocket | undefined>(undefined), intent = useRef<Intent | undefined>(undefined), retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), attempt = useRef(0), entered = useRef(false);
 const stop = useCallback(() => {
  intent.current = undefined; entered.current = false; if (retry.current) clearTimeout(retry.current); retry.current = undefined;
  const ws = socket.current; socket.current = undefined; if (ws) { ws.onclose = ws.onmessage = ws.onerror = ws.onopen = null; ws.close(); }
  setStatus('idle'); setRoom(undefined); setMe(undefined); setProposal(undefined); events.current.lost();
 }, [events]);
 const connect = useCallback(() => {
  const wanted = intent.current; if (!wanted) return;
  let ws: WebSocket;
  try { ws = new WebSocket(socketUrl()); } catch { setError('The game server could not be reached.'); setStatus('idle'); intent.current = undefined; return; }
  socket.current = ws;
  ws.onopen = () => { if (socket.current === ws && intent.current) ws.send(JSON.stringify(intent.current)); };
  ws.onmessage = e => {
   if (socket.current !== ws) return;
   let m: ServerMessage; try { m = JSON.parse(String(e.data)) as ServerMessage; } catch { return; }
   switch (m.t) {
    case 'welcome': {
     attempt.current = 0; entered.current = true; setStatus('open'); setMe(m.me); setRoom(m.room); setProposal(undefined); setError('');
     const token = m.token ?? (intent.current?.t === 'resume' ? intent.current.token : undefined), name = intent.current && 'name' in intent.current ? intent.current.name : undefined;
     if (token) { intent.current = { t: 'resume', room: m.room.id, token }; save(v => { v.current = m.room.id; v.rooms[m.room.id] = { token, at: Date.now() }; if (name) v.name = name; }); }
     // The server was updated while this page was open: its code is of another build, with other rules perhaps and with parts
     // the server no longer has. The page reloads once and comes back to the same seat; if that did not help, it says so.
     if (m.build && BUILD && m.build !== BUILD) { if (reloadForUpdate()) announceUpdate(); else setError('The game was updated. Reload this page to continue with the new version.'); }
     return;
    }
    case 'room': setRoom(m.room); return;
    case 'sync': events.current.sync(m.setup, m.commands); return;
    case 'command': events.current.command(m.index, m.command, m.note); return;
    case 'reject': events.current.reject(m.index, m.stale, m.message); return;
    case 'proposal': setProposal(m.proposal); if (m.declined) events.current.declined(m.declined.by, m.declined.command); return;
    case 'signal': events.current.ask(m.kind, m.from, m.index); return;
    case 'think': events.current.think(m.index, m.command); return;
    case 'plan': events.current.plan(m.plan); return;
    case 'error': {
     setError(m.message);
     // The room is gone, or this browser has no place in it: forget it instead of knocking again.
     if (m.gone) { const gone = intent.current && 'room' in intent.current ? intent.current.room : undefined; save(v => { if (gone && intent.current?.t === 'resume') delete v.rooms[gone]; if (!gone || v.current === gone) delete v.current; }); stop(); }
     else if (!entered.current) { save(v => { delete v.current; }); stop(); }
     return;
    }
   }
  };
  ws.onclose = () => {
   if (socket.current !== ws) return;
   socket.current = undefined; events.current.lost();
   // Before a room was entered there is nothing to come back to.
   if (!intent.current || intent.current.t !== 'resume') { if (intent.current) setError('The game server could not be reached. Try again.'); intent.current = undefined; setStatus('idle'); setRoom(undefined); setMe(undefined); return; }
   setStatus('reconnecting'); retry.current = setTimeout(connect, Math.min(10_000, 700 * 2 ** attempt.current++));
  };
  ws.onerror = () => { /* the close that follows is handled above */ };
 }, [events, stop]);
 const begin = useCallback((next: Intent) => { stop(); setError(''); intent.current = next; setStatus('connecting'); connect(); }, [connect, stop]);
 // A browser that was at a table comes back to it: after a reload, or by opening the room's link again.
 useEffect(() => {
  const v = saved(), link = invitedRoom(), code = link && v.rooms[link] ? link : link ? undefined : v.current, token = code ? v.rooms[code]?.token : undefined;
  if (code && token) begin({ t: 'resume', room: code, token });
  return () => { const ws = socket.current; socket.current = undefined; if (retry.current) clearTimeout(retry.current); if (ws) { ws.onclose = ws.onmessage = null; ws.close(); } };
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);
 // A tab that was asleep reconnects at once instead of waiting out its retry.
 useEffect(() => { const wake = () => { if (document.visibilityState === 'visible' && intent.current?.t === 'resume' && !socket.current) { if (retry.current) clearTimeout(retry.current); attempt.current = 0; connect(); } }; document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake); return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); }; }, [connect]);
 const send = useCallback((message: object) => { const ws = socket.current; if (!ws || ws.readyState !== WebSocket.OPEN) return false; ws.send(JSON.stringify(message)); return true; }, []);
 return {
  status, room, me, proposal, error, send,
  clearError: () => setError(''),
  create: (name: string, config: TableConfig) => begin({ t: 'create', name, config }),
  join: (code: string, name: string) => { const token = savedToken(code); begin(token ? { t: 'resume', room: code, token } : { t: 'join', room: code, name }); },
  /** Leave the table on this device. The place is kept: the room's link brings the player back to the same seat. */
  leave: () => { save(v => { delete v.current; }); stop(); },
  /** Ask the server for the whole campaign again: used when this browser finds itself out of step. */
  resync: () => { const ws = socket.current; if (ws) ws.close(); },
 };
}
export type Online = ReturnType<typeof useOnline>;
