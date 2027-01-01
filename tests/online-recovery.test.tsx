// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { DEFAULT_SETUP } from '../src/data/base';
import type { RoomView, ServerMessage } from '../src/multiplayer/online';
import { clearInvitation, invitedRoom, leaveSeat, recentRooms, rememberSeat, resumeSeat, roomCode, savedToken } from '../src/multiplayer/rooms';
import { multiplayerPage, serverAvailability, useOnline, type OnlineEvents } from '../src/multiplayer/useOnline';

const key = 'lordaeron-online-v1', token = 'test-only-seat-credential', code = 'ABC234';
const room: RoomView = {
 id: code, config: { mode: 'pvp', roster: DEFAULT_SETUP.roster, side: 'horde', overlord: DEFAULT_SETUP.overlord },
 host: 'anna', started: false, members: [{ id: 'anna', name: 'Anna', seats: [], online: true }], bots: [], standins: [], count: 0,
};
const welcome: ServerMessage = { t: 'welcome', me: 'anna', token, room, heartbeat: 25_000 };

class Socket {
 static instances: Socket[] = [];
 static OPEN = 1;
 readyState = 0;
 sent: object[] = [];
 onmessage?: (e: { data: string }) => void;
 onopen?: () => void;
 onclose?: () => void;
 constructor() { Socket.instances.push(this); }
 open() { this.readyState = 1; this.onopen?.(); }
 send(raw: string) { this.sent.push(JSON.parse(raw)); }
 receive(m: ServerMessage) { this.onmessage?.({ data: JSON.stringify(m) }); }
 close() { this.readyState = 3; this.onclose?.(); }
}
function player() {
 const events: OnlineEvents = { sync: vi.fn(), command: vi.fn(), reject: vi.fn(), declined: vi.fn(), ask: vi.fn(), think: vi.fn(), plan: vi.fn(), lost: vi.fn() };
 const ref = { current: events };
 const hook = renderHook(() => useOnline(ref));
 return { ...hook, events, last: () => Socket.instances.at(-1)! };
}
beforeEach(() => {
 vi.useFakeTimers(); localStorage.clear(); history.replaceState(null, '', '/');
 Socket.instances = []; vi.stubGlobal('WebSocket', Socket);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('invitations and saved seats', () => {
 it('accepts copied codes and links without ever using a pasted server URL', () => {
  for (const value of [' abc234 ', 'abc-234', 'ABC 234', 'https://example.org/game?more=1&room=abc234#x']) expect(roomCode(value)).toBe(code);
  for (const value of ['abc', '123456', 'OOOOOO', 'ABC234XYZ', 'file:///tmp?room=ABC234', 'https://example.org/?room=ABC']) expect(roomCode(value)).toBeUndefined();
  expect(invitedRoom('?room=%20abc234%20')).toBe(code);
 });
 it('keeps old seat keys usable, ignores broken records and never exposes credentials in the recent list', () => {
  localStorage.setItem(key, JSON.stringify({ current: code, rooms: { [code]: { token, at: 1 }, XYZ987: null, FFF888: { token: 4 }, wrong: { token } } }));
  expect(resumeSeat()).toEqual({ t: 'resume', room: code, token });
  expect(recentRooms().map(r => r.id)).toEqual([code]);
  expect(JSON.stringify(recentRooms())).not.toContain(token);
  history.replaceState(null, '', '/?room=XYZ987');
  expect(resumeSeat()).toBeUndefined();
  history.replaceState(null, '', '/?room=broken-link');
  expect(resumeSeat()).toBeUndefined();
 });
 it('removes just the invitation on exit, keeping other URL parameters, the hash and seats in other tabs', () => {
  rememberSeat(room, 'anna', token);
  rememberSeat({ ...room, id: 'DEF567' }, 'anna', token);
  history.replaceState({ n: 1 }, '', '/?room=ABC234&view=2#part');
  clearInvitation(); leaveSeat(code);
  expect(location.search + location.hash).toBe('?view=2#part');
  expect(history.state).toEqual({ n: 1 });
  expect(resumeSeat()?.room).toBe('DEF567');
  expect(savedToken(code)).toBe(token);
  leaveSeat(code, true);
  expect(savedToken(code)).toBeUndefined();
 });
 it('retains the newest 20 seats under the original storage key', () => {
  for (const c of 'ABCDEFGHJKLMNPQRSTUVWXYZ') {
   vi.advanceTimersByTime(5); rememberSeat({ ...room, id: c.repeat(6) }, 'anna', token);
  }
  expect(recentRooms()).toHaveLength(20);
  expect(recentRooms()[0].id).toBe('ZZZZZZ');
  expect(savedToken('AAAAAA')).toBeUndefined();
 });
 it('retains the current seat when the device clock moves backwards', () => {
  for (const c of 'ABCDEFGHJKLMNPQRSTUV') rememberSeat({ ...room, id: c.repeat(6) }, 'anna', token);
  vi.setSystemTime(Date.now() - 100_000);
  rememberSeat(room, 'anna', token);
  expect(resumeSeat()?.room).toBe(code);
  expect(recentRooms()).toHaveLength(20);
 });
 it('opens HTTPS multiplayer from the public static site without redirecting older rooms', () => {
  const server = 'https://lordaeron.srv2181042.hstgr.cloud/';
  vi.stubGlobal('location', new URL('https://lordaeron-tabletop.vercel.app/?other=private'));
  expect(multiplayerPage()).toBe(server + '?online=1');
  expect(multiplayerPage(code)).toBe(server + '?room=' + code);
  for (const origin of ['http://srv2181042.hstgr.cloud:3005', server, 'https://my-table.example']) {
   vi.stubGlobal('location', new URL(origin));
   expect(multiplayerPage(code)).toBeUndefined();
  }
 });
 it('distinguishes a static copy, an outage and a ready server', async () => {
  const signal = new AbortController().signal;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
   .mockResolvedValueOnce(new Response('<html/>', { headers: { 'Content-Type': 'text/html' } }))
   .mockResolvedValueOnce(new Response('<html/>', { status: 503, headers: { 'Content-Type': 'text/html' } }))
   .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json({ ok: true, multiplayer: true })));
  for (const result of ['static', 'static', 'unavailable', 'unavailable', 'ready']) expect(await serverAvailability(signal)).toBe(result);
 });
});

describe('losing the connection to the table', () => {
 it('times out an unanswered create without duplicating the room', () => {
  const { result, last } = player();
  act(() => result.current.create('Anna', room.config));
  act(() => { last().open(); vi.advanceTimersByTime(60_000); });
  expect(result.current.status).toBe('idle');
  expect(result.current.error).toMatch(/could not be reached/);
  expect(Socket.instances).toHaveLength(1);
  expect(last().readyState).toBe(3);
 });
 it('retries a quiet dropped socket, waits for sync and ignores events from a replaced connection', () => {
  const { result, last, events } = player();
  act(() => result.current.create('Anna', room.config));
  const first = last();
  act(() => { first.open(); first.receive(welcome); });
  const stale = first.onmessage!;
  act(() => { vi.advanceTimersByTime(50_000); first.receive({ t: 'pulse' }); vi.advanceTimersByTime(50_000); });
  expect(result.current.status).toBe('open');
  act(() => vi.advanceTimersByTime(5100));
  expect(result.current.status).toBe('reconnecting');
  act(() => vi.advanceTimersByTime(700));
  const back = last();
  expect(back).not.toBe(first);
  act(() => { back.open(); back.receive({ ...welcome, token: undefined, room: { ...room, started: true } }); });
  expect(back.sent).toEqual([{ t: 'resume', room: code, token }]);
  expect(result.current.send({ t: 'start' })).toBe(false);
  act(() => {
   stale({ data: JSON.stringify({ t: 'error', gone: true, message: 'Stale' }) });
   back.receive({ t: 'sync', commands: [], setup: DEFAULT_SETUP });
  });
  expect(events.sync).toHaveBeenCalledOnce();
  expect(result.current.send({ t: 'start' })).toBe(true);
  expect(savedToken(code)).toBe(token);
  expect(result.current.status).toBe('open');
 });
 it('stops a failed automatic return and preserves the seat for a later manual attempt', () => {
  rememberSeat(room, 'anna', token);
  history.replaceState(null, '', '/?room=ABC234');
  const { result, last } = player();
  act(() => last().close());
  expect(result.current.returning).toBe(code);
  act(() => result.current.resync());
  expect(Socket.instances).toHaveLength(2);
  act(() => { last().close(); result.current.leave(); vi.advanceTimersByTime(120_000); });
  expect(Socket.instances).toHaveLength(2);
  expect(result.current.status).toBe('idle');
  expect(location.search).toBe('');
  expect(resumeSeat()).toBeUndefined();
  expect(savedToken(code)).toBe(token);
 });
 it('forgets a revoked seat but a second tab does not revoke it', () => {
  rememberSeat(room, 'anna', token);
  const { result, last } = player();
  act(() => { last().open(); last().receive(welcome); last().receive({ t: 'error', message: 'Another tab', replaced: true }); });
  expect(result.current.status).toBe('idle');
  expect(savedToken(code)).toBe(token);
  act(() => result.current.join(code, 'Anna'));
  act(() => { last().open(); last().receive({ t: 'error', gone: true, message: 'Removed' }); });
  expect(result.current.error).toBe('Removed');
  expect(savedToken(code)).toBeUndefined();
 });
 it('can reconnect in memory when browser storage is full, but warns the player', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota exceeded'); });
  const { result, last } = player();
  act(() => result.current.join(code, 'Anna'));
  act(() => { last().open(); last().receive(welcome); });
  expect(result.current.seatSaved).toBe(false);
  act(() => { last().close(); vi.advanceTimersByTime(1000); last().open(); });
  expect(last().sent[0]).toEqual({ t: 'resume', room: code, token });
 });
});
