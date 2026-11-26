import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { AddressInfo } from 'node:net';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { faction } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { decisionOwners } from '../src/multiplayer/ownership';
import { defaultRoster, type ServerMessage, type TableConfig } from '../src/multiplayer/online';
import type { Command, Setup, State } from '../src/rules/model';
import { Hub, type Peer } from '../server/hub';
import { MemoryStore } from '../server/store';
import { createGameServer } from '../server/main';

const four = defaultRoster(DEFAULT_SETUP.roster, 4), horde = four.filter(id => faction(p, id) === 'horde'), alliance = four.filter(id => faction(p, id) === 'alliance');
const coop: TableConfig = { mode: 'coop2', roster: four, overlord: 'kelthuzad', side: 'horde', variants: { overlordOnly: true } };
const pvp: TableConfig = { ...coop, mode: 'pvp' };
type Client = Peer & { got: ServerMessage[]; last<T extends ServerMessage['t']>(t: T): Extract<ServerMessage, { t: T }> | undefined; token: string; me: string };
function client(): Client {
 const got: ServerMessage[] = [];
 const c = { got, send: (m: ServerMessage) => { got.push(structuredClone(m)); if (m.t === 'welcome') { c.me = m.me; if (m.token) c.token = m.token; } }, last: (t: string) => got.filter(m => m.t === t).at(-1), token: '', me: '' };
 return c as unknown as Client;
}
/** A room with a host and a guest who have taken their seats, begun by the host. */
async function table(config: TableConfig, seats: [string[], string[]], store = new MemoryStore()) {
 const hub = new Hub(store), host = client(), guest = client();
 await hub.receive(host, { t: 'create', name: 'Ana', config });
 const room = host.last('welcome')!.room.id;
 await hub.receive(guest, { t: 'join', room, name: 'Boris' });
 await hub.receive(host, { t: 'seats', seats: seats[0] }); await hub.receive(guest, { t: 'seats', seats: seats[1] });
 await hub.receive(host, { t: 'start' });
 const setup = host.last('sync')!.setup;
 return { hub, store, host, guest, room, setup, state: createGame(p, setup) };
}
const owned = (s: State, seats: string[]) => legalActions(p, s).filter(c => decisionOwners(p, s, c).some(id => seats.includes(id)));

describe('online rooms', () => {
 it('creates a room with a shareable code, seats two players of one faction and begins with a seed the server chose', async () => {
  const { host, guest, setup, room } = await table(coop, [[horde[0]], [horde[1]]]);
  expect(room).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  const view = guest.last('room')!.room;
  expect(view.started).toBe(true); expect(view.members.map(m => m.name)).toEqual(['Ana', 'Boris']);
  expect(view.bots.sort()).toEqual([...alliance].sort()); expect(view.driver).toBe(host.me);
  expect(setup.roster).toEqual(four); expect(setup.seed).toBeGreaterThan(0);
  expect(guest.last('sync')).toEqual(host.last('sync'));
 });
 it('keeps the bots’ faction closed to players in a co-op mode and one faction per player', async () => {
  const hub = new Hub(new MemoryStore()), host = client();
  await hub.receive(host, { t: 'create', name: 'Ana', config: coop });
  await hub.receive(host, { t: 'seats', seats: [alliance[0]] });
  expect(host.last('error')?.message).toMatch(/not open/);
  await hub.receive(host, { t: 'configure', config: pvp }); await hub.receive(host, { t: 'seats', seats: [horde[0], alliance[0]] });
  expect(host.last('error')?.message).toMatch(/one faction/);
  await hub.receive(host, { t: 'seats', seats: [horde[0]] }); await hub.receive(host, { t: 'start' });
  expect(host.last('error')?.message).toMatch(/Nobody plays the Alliance/);
  expect(host.last('room')!.room.started).toBe(false);
 });
 it('will not begin a co-op table while a player seat is open', async () => {
  const hub = new Hub(new MemoryStore()), host = client();
  await hub.receive(host, { t: 'create', name: 'Ana', config: coop }); await hub.receive(host, { t: 'seats', seats: [horde[0]] }); await hub.receive(host, { t: 'start' });
  expect(host.last('error')?.message).toMatch(/still open/);
 });
 it('lets in a legal command from the player who owns it, in order, and sends it to everyone', async () => {
  const { hub, host, guest, state } = await table(coop, [[horde[0]], [horde[1]]]);
  const mine = owned(state, [horde[0]]).find(c => c.type === 'rest')!, theirs = owned(state, [horde[1]]).find(c => c.type === 'rest')!;
  await hub.receive(host, { t: 'command', index: 0, command: theirs });
  expect(host.last('reject')).toMatchObject({ stale: false, message: expect.stringMatching(/another player/) });
  await hub.receive(host, { t: 'command', index: 0, command: mine });
  expect(guest.last('command')).toEqual({ t: 'command', index: 0, command: mine }); expect(host.last('command')).toEqual(guest.last('command'));
  // A command sent for a position that has moved on is refused quietly.
  await hub.receive(guest, { t: 'command', index: 0, command: theirs });
  expect(guest.last('reject')).toMatchObject({ stale: true });
  await hub.receive(guest, { t: 'command', index: 1, command: theirs });
  expect(host.last('command')).toMatchObject({ index: 1 });
 });
 it('refuses a command the rules do not allow', async () => {
  const { hub, host } = await table(coop, [[horde[0]], [horde[1]]]);
  await hub.receive(host, { t: 'command', index: 0, command: { type: 'travel', hero: horde[0], path: ['nowhere'] } });
  expect(host.last('reject')?.stale).toBe(false); expect(host.last('command')).toBeUndefined();
 });
 it('takes the bots’ moves only from the driver', async () => {
  const { hub, host, guest, state } = await table(coop, [[horde[0]], [horde[1]]]);
  let s = state, index = 0;
  const play = async (from: Client, c: Command) => { await hub.receive(from, { t: 'command', index, command: c }); if (from.last('command')?.index === index) { s = apply(p, s, c); index++; return true; } return false; };
  // The players end their turn; the Alliance, all bots, is next.
  for (let guard = 0; s.faction === 'horde' && guard < 40; guard++) {
   const mine = owned(s, horde), c = mine.find(v => v.type === 'endActions' || v.type === 'endManagement') ?? mine.find(v => v.type === 'manage') ?? mine.find(v => v.type === 'travel' && !v.path.length && !v.power) ?? mine.find(v => v.type === 'rest') ?? mine[0];
   expect(await play(host.me && decisionOwners(p, s, c).includes(horde[0]) ? host : guest, c)).toBe(true);
  }
  expect(s.faction).toBe('alliance');
  const bot = legalActions(p, s).find(c => c.type === 'rest' && alliance.includes(c.hero))!;
  expect(await play(guest, bot)).toBe(false); expect(guest.last('reject')?.message).toMatch(/another player/);
  expect(await play(host, bot)).toBe(true);
  // With the host away, the next member present drives.
  hub.leave(host);
  expect(guest.last('room')!.room.driver).toBe(guest.me);
  expect(await play(guest, legalActions(p, s).find(c => c.type === 'rest' && alliance.includes(c.hero))!)).toBe(true);
 });
 it('asks the other player before a challenge takes their character along, and drops it when they decline', async () => {
  const { hub, host, guest, state } = await table(coop, [[horde[0]], [horde[1]]]);
  const joint = legalActions(p, state).find((c): c is Extract<Command, { type: 'challenge' }> => c.type === 'challenge' && c.hero === horde[0] && c.allies.includes(horde[1]));
  if (!joint) return; // the shuffle put no shared fight within reach at the start
  await hub.receive(host, { t: 'command', index: 0, command: joint });
  const asked = guest.last('proposal')!.proposal!;
  expect(asked.required).toEqual([guest.me]); expect(host.last('command')).toBeUndefined();
  await hub.receive(guest, { t: 'answer', id: asked.id, accept: false });
  expect(host.last('proposal')).toMatchObject({ declined: { by: guest.me } }); expect(host.last('command')).toBeUndefined();
  await hub.receive(host, { t: 'command', index: 0, command: joint });
  await hub.receive(guest, { t: 'answer', id: guest.last('proposal')!.proposal!.id, accept: true });
  expect(host.last('command')).toMatchObject({ index: 0, command: joint });
 });
 it('brings a player back to their seat with the whole campaign, and the room back after a restart', async () => {
  const { hub, store, host, guest, room, state } = await table(pvp, [[...horde], [...alliance]]);
  const first = owned(state, horde).find(c => c.type === 'rest')!;
  await hub.receive(host, { t: 'command', index: 0, command: first });
  hub.leave(guest);
  expect(host.last('room')!.room.members.find(m => m.id === guest.me)?.online).toBe(false);
  // The host hands the absent player's characters to the AI; they return to the player with him.
  await hub.receive(host, { t: 'standin', member: guest.me, on: true });
  expect(host.last('room')!.room.bots.sort()).toEqual([...alliance].sort());
  await hub.flush();
  const restarted = new Hub(store), back = client();
  await restarted.receive(back, { t: 'resume', room, token: guest.token });
  expect(back.me).toBe(guest.me); expect(back.last('sync')!.commands).toEqual([first]);
  expect(back.last('room')!.room.bots).toEqual([]);
  const stranger = client(); await restarted.receive(stranger, { t: 'resume', room, token: 'x'.repeat(43) });
  expect(stranger.last('error')).toMatchObject({ gone: true });
 });
 it('never sends a token or its hash to anyone but its owner', async () => {
  const { host, guest } = await table(coop, [[horde[0]], [horde[1]]]);
  const seen = JSON.stringify(guest.got);
  expect(seen).not.toContain(host.token); expect(seen).not.toContain('tokenHash');
 });
});

describe('game server', () => {
 let stop: (() => Promise<void>) | undefined;
 afterEach(async () => { await stop?.(); stop = undefined; });
 it('answers the health check and carries a room over real sockets', async () => {
  const game = createGameServer({ store: new MemoryStore(), staticDir: 'tests' }); stop = game.close;
  await new Promise<void>(done => game.server.listen(0, '127.0.0.1', done));
  const port = (game.server.address() as AddressInfo).port;
  expect(await (await fetch(`http://127.0.0.1:${port}/api/health`)).json()).toMatchObject({ ok: true, multiplayer: true });
  const open = async () => { const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`), got: ServerMessage[] = [], waiting: (() => void)[] = []; ws.on('message', raw => { got.push(JSON.parse(raw.toString())); waiting.splice(0).forEach(f => f()); }); await new Promise(done => ws.once('open', done));
   const until = async <T extends ServerMessage['t']>(t: T) => { for (;;) { const m = got.find(v => v.t === t); if (m) { got.splice(got.indexOf(m), 1); return m as Extract<ServerMessage, { t: T }>; } await new Promise<void>(done => waiting.push(done)); } };
   return { ws, until, say: (m: object) => ws.send(JSON.stringify(m)) }; };
  const host = await open(); host.say({ t: 'create', name: 'Ana', config: pvp });
  const welcome = await host.until('welcome'), guest = await open(); guest.say({ t: 'join', room: welcome.room.id, name: 'Boris' });
  await guest.until('welcome'); host.say({ t: 'seats', seats: horde }); guest.say({ t: 'seats', seats: alliance });
  for (;;) { const r = await host.until('room'); if (r.room.members.every(m => m.seats.length)) break; }
  host.say({ t: 'start' });
  const sync = await guest.until('sync'), setup: Setup = sync.setup, first = owned(createGame(p, setup), horde).find(c => c.type === 'rest')!;
  host.say({ t: 'command', index: 0, command: first });
  expect(await guest.until('command')).toMatchObject({ index: 0, command: first });
  host.ws.close(); guest.ws.close();
 });
});
