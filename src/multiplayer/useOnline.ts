import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Command, Setup } from '../rules/model';
import { announceUpdate, reloadForUpdate } from '../campaign/AppErrorBoundary';
import type { Ask, Proposal, RoomView, ServerMessage, SharedPlan, TableConfig } from './online';
import { clearInvitation, leaveSeat, rememberSeat, resumeSeat, savedToken } from './rooms';
export { inviteLink, invitedRoom, savedName, savedToken } from './rooms';

/** What the table (Campaign.tsx) does when the server speaks about the campaign itself. */
export interface OnlineEvents {
 sync(setup: Setup, commands: Command[]): void | false;
 command(index: number, command: Command, note?: string): void;
 reject(index: number, stale: boolean, message: string): void;
 declined(by: string, command: Command, away?: boolean): void;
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
/** The game server: the address this page came from, unless the build names another (VITE_SERVER_URL, e.g. wss://play.example.com). */
const BASE = (import.meta.env?.VITE_SERVER_URL as string | undefined)?.replace(/\/$/, '');
const socketUrl = () => BASE ? `${BASE.replace(/^http/, 'ws')}/api/ws` : `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/ws`;
const healthUrl = () => BASE ? `${BASE.replace(/^ws/, 'http')}/api/health` : '/api/health';
export type Availability = 'checking' | 'ready' | 'static' | 'unavailable';
export async function serverAvailability(signal: AbortSignal): Promise<Availability> {
 try {
  const r = await fetch(healthUrl(), { cache: 'no-store', signal });
  if (r.status === 404 || r.ok && r.headers?.get('content-type')?.includes('text/html')) return 'static';
  if (!r.ok) return 'unavailable';
  const data = await r.json() as { ok?: boolean; multiplayer?: boolean };
  return data.ok && data.multiplayer ? 'ready' : 'unavailable';
 } catch { return 'unavailable'; }
}

/** A static Vercel build links to the full HTTPS game. A room key stays on the server's own origin. */
export function multiplayerPage(code?: string) {
 if (typeof location === 'undefined' || BASE || location.hostname !== 'lordaeron-tabletop.vercel.app') return;
 const url = new URL('https://lordaeron.srv2181042.hstgr.cloud/');
 if (code) url.searchParams.set('room', code);
 else url.searchParams.set('online', '1');
 return url.href;
}

/** Match the entry script read by server/main.ts. This module itself lives in a lazy campaign chunk. */
export function pageBuild(doc: Document) {
 const entry = doc.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]');
 return entry?.src.match(/\/assets\/(index-[\w-]+\.js)(?:[?#]|$)/)?.[1];
}
const BUILD = import.meta.env?.PROD && typeof document !== 'undefined' ? pageBuild(document) : undefined;
export type OnlineStatus = 'idle' | 'connecting' | 'open' | 'reconnecting';
const CONNECT_MS = 12_000;
export function useOnline(events: RefObject<OnlineEvents>) {
 const [status, setStatus] = useState<OnlineStatus>('idle'), [room, setRoom] = useState<RoomView>(), [me, setMe] = useState<string>();
 const [proposal, setProposal] = useState<Proposal>(), [error, setError] = useState('');
 const [returning, setReturning] = useState<string>(), [seatSaved, setSeatSaved] = useState(true);
 const intent = useRef<Intent | undefined>(undefined);
 const socket = useRef<WebSocket | undefined>(undefined);
 const ready = useRef(false), attempt = useRef(0);
 const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
 const deadline = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
 const disconnect = useCallback(() => {
  clearTimeout(retry.current); clearTimeout(deadline.current);
  const ws = socket.current;
  socket.current = undefined; ready.current = false;
  if (ws) {
   ws.onclose = ws.onmessage = ws.onerror = ws.onopen = null;
   ws.close();
  }
 }, []);
 const stop = useCallback(() => {
  disconnect();
  intent.current = undefined; attempt.current = 0;
  setReturning(undefined); setStatus('idle'); setRoom(undefined); setMe(undefined); setProposal(undefined); events.current.lost();
 }, [disconnect, events]);
 const connect = useCallback(function connect() {
  const wanted = intent.current;
  if (!wanted) return;
  const lost = () => {
   disconnect();
   if (intent.current?.t !== 'resume') {
    setError('The game server could not be reached. Try again.');
    stop(); return;
   }
   events.current.lost(); setProposal(undefined); setStatus('reconnecting');
   retry.current = setTimeout(connect, Math.min(10_000, 700 * 2 ** attempt.current++));
  };
  let ws: WebSocket;
  try { ws = new WebSocket(socketUrl()); } catch { lost(); return; }
  socket.current = ws;
  // A connection can silently stall before welcome, during replay or while the table is quiet.
  let heartbeat = 0, started = false, wsMember = '';
  const watch = (ms: number) => {
   clearTimeout(deadline.current);
   if (ms) deadline.current = setTimeout(() => { if (socket.current === ws) lost(); }, ms);
  };
  const online = () => {
   ready.current = true; attempt.current = 0;
   setStatus('open'); setReturning(undefined); setError(''); watch(heartbeat);
  };
  watch(CONNECT_MS);
  ws.onopen = () => { if (socket.current === ws) ws.send(JSON.stringify(wanted)); };
  ws.onmessage = e => {
   if (socket.current !== ws) return;
   let m: ServerMessage;
   try { m = JSON.parse(String(e.data)) as ServerMessage; } catch { return; }
   if (ready.current && heartbeat) watch(heartbeat);
   switch (m.t) {
    case 'pulse': return;
    case 'welcome': {
     const token = m.token ?? (wanted.t === 'resume' ? wanted.token : undefined);
     if (!token) { setError('The server could not restore your seat. Please try again.'); stop(); return; }
     intent.current = { t: 'resume', room: m.room.id, token };
     const saved = rememberSeat(m.room, m.me, token);
     setSeatSaved(saved);
     if (m.build && BUILD && m.build !== BUILD && !BASE) {
      stop();
      if (saved && reloadForUpdate()) announceUpdate();
      else setError('The game was updated. Reload this page to continue with the new version.');
      return;
     }
     wsMember = m.me; setMe(m.me); setRoom(m.room); setProposal(undefined);
     started = m.room.started;
     heartbeat = m.heartbeat ? Math.max(10_000, m.heartbeat * 2 + 5000) : 0;
     if (started) watch(CONNECT_MS);
     else online();
     return;
    }
    case 'room': {
     if (!started) setError('');
     if (!started && m.room.started) {
      started = true; ready.current = false; watch(CONNECT_MS);
      const seat = intent.current;
      if (seat?.t === 'resume') {
       setSeatSaved(rememberSeat(m.room, wsMember, seat.token));
      }
     }
     setRoom(m.room); return;
    }
    case 'sync': {
     if (events.current.sync(m.setup, m.commands) === false) {
      setError('The campaign could not be replayed. Reload the page to use the latest rules.');
      stop(); return;
     }
     online(); return;
    }
    case 'command': events.current.command(m.index, m.command, m.note); return;
    case 'reject': events.current.reject(m.index, m.stale, m.message); return;
    case 'proposal':
     setProposal(m.proposal);
     if (m.declined) events.current.declined(m.declined.by, m.declined.command);
     if (m.cancelled) events.current.declined(m.cancelled.away, m.cancelled.command, true);
     return;
    case 'signal': events.current.ask(m.kind, m.from, m.index); return;
    case 'think': events.current.think(m.index, m.command); return;
    case 'plan': events.current.plan(m.plan); return;
    case 'error': {
     setError(m.message);
     if (m.gone && wanted.t === 'resume') leaveSeat(wanted.room, true);
     if (m.gone || m.replaced || !ready.current) stop();
     return;
    }
   }
  };
  ws.onclose = () => { if (socket.current === ws) lost(); };
  ws.onerror = () => { /* onclose or the deadline handles it */ };
 }, [disconnect, events, stop]);
 const begin = useCallback((next: Intent) => {
  stop(); setError(''); intent.current = next;
  if (next.t === 'resume') setReturning(next.room);
  setStatus('connecting'); connect();
 }, [connect, stop]);
 useEffect(() => {
  const seat = resumeSeat();
  if (seat) begin(seat);
  return disconnect;
 }, [begin, disconnect]);
 const reconnect = useCallback(() => {
  if (intent.current?.t !== 'resume') return;
  disconnect(); events.current.lost(); setProposal(undefined);
  attempt.current = 0; setStatus('reconnecting'); connect();
 }, [connect, disconnect, events]);
 useEffect(() => {
  const wake = () => { if (document.visibilityState === 'visible' && !socket.current) reconnect(); };
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake);
  return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); };
 }, [reconnect]);
 const send = useCallback((message: object) => {
  const ws = socket.current;
  if (!ready.current || !ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(message)); return true;
 }, []);
 return {
  status, room, me, proposal, error, send, returning, seatSaved,
  clearError: () => setError(''),
  create: (name: string, config: TableConfig) => begin({ t: 'create', name, config }),
  join: (code: string, name: string) => { const token = savedToken(code); begin(token ? { t: 'resume', room: code, token } : { t: 'join', room: code, name }); },
  // Explicit exit keeps the seat in Recent rooms, but neither reload nor the invitation in the URL should take us straight back.
  leave: () => {
   const current = intent.current;
   if (current?.t === 'resume') leaveSeat(current.room);
   clearInvitation(); stop(); setError('');
  },
  resync: reconnect,
 };
}
export type Online = ReturnType<typeof useOnline>;
