import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { AddressInfo } from 'node:net';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { faction } from '../src/rules/common';
import { beginBattle } from '../src/rules/combat';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { decisionOwners } from '../src/multiplayer/ownership';
import { defaultRoster, type ServerMessage, type TableConfig } from '../src/multiplayer/online';
import type { Command, Setup, State } from '../src/rules/model';
import { Hub, type Peer } from '../server/hub';
import { MemoryStore, type StoredRoom } from '../server/store';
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
 it('lets only the escaped character close a solo fight ended by Ice Block', () => {
  const state = createGame(p, { ...DEFAULT_SETUP, roster: four });
  const mage = state.heroes.find(h => h.id === 'sofeea-icecall')!;
  mage.level = 2; mage.talents = ['mage-ice-block'];
  state.enemies = [{ id: 'enemy', creature: 'murloc', color: 'green', region: mage.location }];
  beginBattle(state, 'pve', [mage.id], ['enemy'], 'horde', mage.location);
  const rolled = apply(p, apply(p, state, { type: 'attacker', hero: mage.id }), { type: 'roll' });
  const escape = legalActions(p, rolled).find(c => c.type === 'ability' && c.card === 'mage-ice-block')!;
  const escaped = apply(p, rolled, escape);
  expect(escaped.battle?.participants).toEqual([]);
  const close = { type: 'closeBattle' } as const;
  expect(legalActions(p, escaped)).toContainEqual(close);
  expect(decisionOwners(p, escaped, close)).toEqual([mage.id]);
  expect(apply(p, escaped, close).phase).toBe('actions');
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
 it('asks the other player before a command deals with their character, and drops it when they decline', async () => {
  const { hub, host, guest } = await table(coop, [[horde[0]], [horde[1]]]);
  // Both begin in the same town, and trading opens after an action: the host rests, then offers the guest's character a gold piece.
  await hub.receive(host, { t: 'command', index: 0, command: { type: 'rest', hero: horde[0], health: 0 } });
  const gift: Command = { type: 'trade', hero: horde[0], to: horde[1], items: [], gold: 1, receiveItems: [], receiveGold: 0 }, played = () => host.got.filter(m => m.t === 'command').length;
  await hub.receive(host, { t: 'command', index: 1, command: gift });
  const asked = guest.last('proposal')!.proposal!;
  expect(asked).toMatchObject({ by: host.me, required: [guest.me], command: gift }); expect(played()).toBe(1);
  // Nothing else is played while the table waits for the answer.
  await hub.receive(guest, { t: 'command', index: 1, command: { type: 'rest', hero: horde[1], health: 0 } });
  expect(guest.last('reject')).toMatchObject({ stale: true }); expect(played()).toBe(1);
  await hub.receive(guest, { t: 'answer', id: asked.id, accept: false });
  expect(host.last('proposal')).toMatchObject({ declined: { by: guest.me } }); expect(played()).toBe(1);
  await hub.receive(host, { t: 'command', index: 1, command: gift });
  await hub.receive(guest, { t: 'answer', id: guest.last('proposal')!.proposal!.id, accept: true });
  expect(host.last('command')).toMatchObject({ index: 1, command: gift }); expect(guest.last('proposal')?.proposal).toBeUndefined();
  // The asker can take a request back, and one whose asker has gone is dropped.
  await hub.receive(host, { t: 'command', index: 2, command: gift });
  await hub.receive(host, { t: 'cancel', id: host.last('proposal')!.proposal!.id });
  expect(guest.last('proposal')).toEqual({ t: 'proposal' });
  await hub.receive(host, { t: 'command', index: 2, command: gift }); hub.leave(host);
  expect(guest.last('proposal')).toEqual({ t: 'proposal' }); expect(guest.got.filter(m => m.t === 'command')).toHaveLength(2);
 });
 it('lets a player hand out what is their own without asking anyone', async () => {
  const { hub, host, guest } = await table(pvp, [[...horde], [...alliance]]);
  // One player holds both Horde characters: a trade between them is his alone.
  await hub.receive(host, { t: 'command', index: 0, command: { type: 'rest', hero: horde[0], health: 0 } });
  await hub.receive(host, { t: 'command', index: 1, command: { type: 'trade', hero: horde[0], to: horde[1], items: [], gold: 1, receiveItems: [], receiveGold: 0 } });
  expect(guest.last('command')).toMatchObject({ index: 1 }); expect(guest.last('proposal')).toBeUndefined();
 });
 it('never turns a disconnect into consent and releases the table for other moves', async () => {
  const { hub, host, guest, room } = await table(coop, [[horde[0]], [horde[1]]]);
  const gift = { type: 'trade', hero: horde[0], to: horde[1], items: [], gold: 0, receiveItems: [], receiveGold: 1 };
  await hub.receive(host, { t: 'command', index: 0, command: { type: 'rest', hero: horde[0], health: 0 } });
  await hub.receive(host, { t: 'command', index: 1, command: gift });
  const offer = guest.last('proposal')!.proposal!;
  hub.leave(guest);
  expect(host.last('command')?.index).toBe(0);
  expect(host.last('proposal')).toMatchObject({ cancelled: { away: guest.me } });
  await hub.receive(host, { t: 'command', index: 1, command: gift });
  expect(host.last('reject')?.message).toMatch(/Boris.*away/);
  const back = client();
  await hub.receive(back, { t: 'resume', room, token: guest.token });
  await hub.receive(back, { t: 'answer', id: offer.id, accept: true });
  expect(back.last('sync')?.commands).toHaveLength(1);
  expect(host.last('command')?.index).toBe(0);
  await hub.receive(back, { t: 'command', index: 1, command: { type: 'rest', hero: horde[1], health: 0 } });
  expect(host.last('command')).toMatchObject({ index: 1, command: { type: 'rest' } });
 });
 it('waits for seated players before starting and lets a returning player take their seat', async () => {
  const hub = new Hub(new MemoryStore()), host = client(), guest = client();
  await hub.receive(host, { t: 'create', name: 'Ana', config: coop });
  const room = host.last('welcome')!.room.id;
  await hub.receive(guest, { t: 'join', room, name: 'Boris' });
  await hub.receive(host, { t: 'seats', seats: [horde[0]] });
  await hub.receive(guest, { t: 'seats', seats: [horde[1]] });
  hub.leave(guest);
  await hub.receive(host, { t: 'start' });
  expect(host.last('error')?.message).toMatch(/Boris.*away/);
  expect(host.last('sync')).toBeUndefined();
  await hub.receive(client(), { t: 'resume', room, token: guest.token });
  await hub.receive(host, { t: 'start' });
  expect(host.last('sync')?.commands).toEqual([]);
 });
 it('keeps spectators out of bot control, even if they joined before the other player', async () => {
  const hub = new Hub(new MemoryStore()), host = client(), watcher = client(), guest = client();
  await hub.receive(host, { t: 'create', name: 'Ana', config: coop });
  const room = host.last('welcome')!.room.id;
  await hub.receive(watcher, { t: 'join', room, name: 'Observer' });
  await hub.receive(guest, { t: 'join', room, name: 'Boris' });
  await hub.receive(host, { t: 'seats', seats: [horde[0]] });
  await hub.receive(guest, { t: 'seats', seats: [horde[1]] });
  await hub.receive(host, { t: 'start' });
  await hub.receive(watcher, { t: 'signal', kind: 'step', index: 0 });
  expect(host.last('signal')).toBeUndefined();
  hub.leave(host);
  expect(watcher.last('room')!.room.driver).toBe(guest.me);
  hub.leave(guest);
  expect(watcher.last('room')!.room.driver).toBeUndefined();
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
 it('shows every table what the driver’s shows: a bot thinking, and its reason with the move', async () => {
  const { hub, host, guest, state } = await table(pvp, [[horde[0]], [alliance[0]]]);
  // A bot of the Horde moves: the driver's table announces it thinking, then sends the move with the planner's reason.
  const move = legalActions(p, state).find(c => c.type === 'rest' && c.hero === horde[1])!;
  await hub.receive(host, { t: 'think', index: 0, command: move });
  expect(guest.last('think')).toEqual({ t: 'think', index: 0, command: move }); expect(host.last('think')).toBeUndefined();
  await hub.receive(host, { t: 'command', index: 0, command: move, note: 'Rests before the fight at Brightwater.' });
  expect(guest.last('command')).toMatchObject({ index: 0, note: 'Rests before the fight at Brightwater.' });
  // Only the browser that plays the bots announces their thinking, and only for the position the table is in.
  await hub.receive(guest, { t: 'think', index: 1, command: move }); await hub.receive(host, { t: 'think', index: 7, command: move });
  expect(host.last('think')).toBeUndefined(); expect(guest.got.filter(m => m.t === 'think')).toHaveLength(1);
 });
 it('passes a player’s request to the browser that plays the bots', async () => {
  const { hub, host, guest } = await table(pvp, [[horde[0]], [alliance[0]]]);
  for (const kind of ['ahead', 'step', 'pass'] as const) {
   await hub.receive(guest, { t: 'signal', kind, index: 0 });
   expect(host.last('signal')).toEqual({ t: 'signal', kind, index: 0, from: guest.me });
  }
  expect(guest.last('signal')).toBeUndefined();
 });
 it('shares the party plan with the whole table, in one order, and only for the bots beside the player who speaks', async () => {
  const { hub, host, guest, room } = await table(pvp, [[horde[0]], [alliance[0]]]);
  // The guest plays the Alliance: he agrees a plan with the Alliance's bot, and may not speak for the Horde's.
  await hub.receive(guest, { t: 'plan', plan: { heroes: [alliance[1], horde[1]], modes: { [alliance[1]]: 'follow', [horde[1]]: 'lead' }, tactics: { [alliance[1]]: { stance: 'bold' } }, targets: {} } });
  const shared = { t: 'plan', from: guest.me, plan: { heroes: [alliance[1]], modes: { [alliance[1]]: 'follow' }, tactics: { [alliance[1]]: { stance: 'bold' } }, targets: {} } };
  expect(host.last('plan')).toEqual(shared); expect(guest.last('plan')).toEqual(shared);
  // A player's own character is not a bot to give orders to.
  await hub.receive(host, { t: 'plan', plan: { heroes: [horde[0]], modes: { [horde[0]]: 'lead' }, tactics: {}, targets: {} } });
  expect(host.got.filter(m => m.t === 'plan')).toHaveLength(1);
  // An agreement taken back is taken back for everyone, and a player who comes back gets the plan as it stands.
  await hub.receive(host, { t: 'plan', plan: { heroes: [horde[1]], modes: { [horde[1]]: 'lead' }, tactics: {}, targets: {} } });
  await hub.receive(guest, { t: 'plan', plan: { heroes: [alliance[1]], modes: {}, tactics: {}, targets: {} } });
  expect(host.last('plan')!.plan).toEqual({ heroes: [alliance[1]], modes: {}, tactics: {}, targets: {} });
  hub.leave(guest); const back = client(); await hub.receive(back, { t: 'resume', room, token: guest.token });
  expect(back.last('plan')!.plan).toMatchObject({ modes: { [horde[1]]: 'lead' }, tactics: {}, targets: {} });
  expect(back.last('plan')!.plan.heroes.sort()).toEqual([alliance[1], horde[1]].sort());
 });
 it('tells every page that connects which build of the game it serves', async () => {
  // A page opened before an update runs another build: told so, it reloads itself (multiplayer/useOnline.ts).
  const hub = new Hub(new MemoryStore(), { build: () => 'index-AbC123.js' }), host = client(), guest = client();
  await hub.receive(host, { t: 'create', name: 'Ana', config: coop });
  expect(host.last('welcome')).toMatchObject({ build: 'index-AbC123.js' });
  await hub.receive(guest, { t: 'join', room: host.last('welcome')!.room.id, name: 'Boris' });
  expect(guest.last('welcome')).toMatchObject({ build: 'index-AbC123.js' });
 });
 it('never sends a token or its hash to anyone but its owner', async () => {
  const { host, guest } = await table(coop, [[horde[0]], [horde[1]]]);
  const seen = JSON.stringify(guest.got);
  expect(seen).not.toContain(host.token); expect(seen).not.toContain('tokenHash');
 });
});

describe('room durability and connection lifetime', () => {
 it('does not publish a move until saved and serializes simultaneous decisions at the table', async () => {
  const { hub, host, guest, store, room } = await table(coop, [[horde[0]], [horde[1]]]);
  const write = store.save.bind(store);
  let started!: () => void, resume!: () => void;
  const writing = new Promise<void>(resolve => { started = resolve; }), ready = new Promise<void>(resolve => { resume = resolve; });
  store.save = async value => { started(); await ready; await write(value); };
  const first = hub.receive(host, { t: 'command', index: 0, command: { type: 'rest', hero: horde[0], health: 0 } });
  await writing;
  const second = hub.receive(guest, { t: 'command', index: 0, command: { type: 'rest', hero: horde[1], health: 0 } });
  expect(guest.last('command')).toBeUndefined();
  expect((await store.load(room))!.commands).toEqual([]);
  resume();
  await Promise.all([first, second]);
  expect(guest.last('command')).toMatchObject({ index: 0, command: { hero: horde[0] } });
  expect(guest.last('reject')).toMatchObject({ stale: true });
  const back = client();
  await new Hub(store).receive(back, { t: 'resume', room, token: guest.token });
  expect(back.last('sync')?.commands).toEqual([guest.last('command')!.command]);
 });
 it('rolls back failed writes and accepts the same valid move after storage recovers', async () => {
  const { hub, host, guest, store, room } = await table(coop, [[horde[0]], [horde[1]]]);
  const move = { t: 'command', index: 0, command: { type: 'rest', hero: horde[0], health: 0 } };
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
   vi.spyOn(store, 'save').mockRejectedValueOnce(new Error('disk unavailable'));
   await hub.receive(host, move);
   expect(host.last('error')?.message).toMatch(/save/);
   expect(guest.last('command')).toBeUndefined();
   expect((await store.load(room))?.commands).toEqual([]);
   await hub.receive(host, move);
   expect(guest.last('command')).toMatchObject({ index: 0, command: move.command });
   expect((await store.load(room))?.commands).toEqual([move.command]);
  } finally { log.mockRestore(); }
 });
 it('retains party orders when a new process reopens a room', async () => {
  const { hub, host, store, room } = await table(pvp, [[horde[0]], [alliance[0]]]);
  const plan = { heroes: [horde[1]], modes: { [horde[1]]: 'lead' }, tactics: {}, targets: {} };
  await hub.receive(host, { t: 'plan', plan });
  const back = client();
  await new Hub(store).receive(back, { t: 'resume', room, token: host.token });
  expect(back.last('plan')?.plan).toEqual(plan);
 });
 it('does not count a disconnected creator as present when storage completes', async () => {
  class ClosingStore extends MemoryStore {
   async save(value: StoredRoom) { hub.leave(host); await super.save(value); }
  }
  const store = new ClosingStore(), host = client(), hub = new Hub(store);
  await hub.receive(host, { t: 'create', name: 'Ana', config: coop });
  expect(host.last('welcome')).toBeUndefined();
  const guest = client();
  await hub.receive(guest, { t: 'join', room: [...store.rooms.keys()][0], name: 'Boris' });
  expect(guest.last('room')?.room.members[0].online).toBe(false);
 });
 it('hands a seat to the newest connection without losing consent or running bots in two tabs', async () => {
  const { hub, host, guest, room } = await table(coop, [[horde[0]], [horde[1]]]);
  const back = client();
  await hub.receive(back, { t: 'resume', room, token: host.token });
  expect(host.last('error')).toMatchObject({ replaced: true });
  expect(back.last('room')?.room.driver).toBe(host.me);
  const move = { t: 'command', index: 0, command: { type: 'rest', hero: horde[0], health: 0 } };
  await hub.receive(host, move);
  expect(guest.last('command')).toBeUndefined();
  await hub.receive(back, move);
  expect(guest.last('command')).toMatchObject({ index: 0 });
 });
});

/** A whole stretch of a campaign through the server: whoever may give a command gives it, and the server takes every one. */
async function playThrough(config: TableConfig, seats: [string[], string[]], moves: number, seed: number) {
 const { hub, host, guest, state } = await table(config, seats);
 let s = state, index = 0, random = seed, asked = 0, refused = 0;
 const next = () => { random = (random * 1664525 + 1013904223) >>> 0; return random / 0x100000000; };
 const bots = host.last('room')!.room.bots, people: [Client, string[]][] = [[host, seats[0]], [guest, seats[1]]];
 for (let step = 0; step < moves && s.phase !== 'finished'; step++) {
  const legal = legalActions(p, s); expect(legal.length).toBeGreaterThan(0);
  // Keep the campaign moving: end a phase when it can be ended, otherwise anything the rules allow.
  const ending = legal.filter(c => c.type === 'endActions' || c.type === 'endManagement'), fights = legal.filter(c => c.type === 'challenge'), pick = <T,>(from: T[]) => from[Math.floor(next() * from.length)];
  // Trades can go back and forth for ever, so what spends an action or ends a phase is preferred to them.
  const acting = legal.filter(c => ['travel', 'rest', 'train', 'town'].includes(c.type));
  const c = fights.length && next() < .5 ? pick(fights) : ending.length && next() < .6 ? ending[0] : acting.length && next() < .7 ? pick(acting) : pick(legal);
  const owners = decisionOwners(p, s, c); expect(owners.length).toBeGreaterThan(0);
  // The bots' commands come from the driver; anyone else's from a player who owns the decision.
  const from = owners.every(id => bots.includes(id)) ? host : people.find(([, own]) => owners.some(id => own.includes(id)))![0];
  const before = host.got.length;
  await hub.receive(from, { t: 'command', index, command: c });
  const pending = host.last('proposal')?.proposal;
  if (pending && pending.index === index && !host.got.slice(before).some(m => m.t === 'command')) {
   // The other player is asked, and says yes most of the time.
   asked++; const other = people.find(([v]) => v.me === pending.required[0])![0], yes = next() < .8;
   await hub.receive(other, { t: 'answer', id: pending.id, accept: yes });
   if (!yes) { refused++; expect(host.last('proposal')).toMatchObject({ declined: { by: other.me } }); continue; }
  }
  const sent = host.got.slice(before).find(m => m.t === 'command');
  expect(sent, `${c.type} by ${owners.join()} was not accepted: ${JSON.stringify(from.got.at(-1))}`).toMatchObject({ index, command: c });
  s = apply(p, s, c); index++;
 }
 // Both players hold the same campaign, command for command.
 const log = (v: Client) => v.got.filter(m => m.t === 'command').map(m => JSON.stringify(m));
 expect(log(guest)).toEqual(log(host)); expect(log(host)).toHaveLength(index);
 // Faction turns played: after turn 30 the track begins another lap at 1 (the campaign goes on until the Overlord falls).
 return { index, asked, refused, turn: ((s.lap ?? 1) - 1) * 30 + s.turn };
}
describe('a campaign through the server', () => {
 it('takes every command of two allied players and the bots they face', async () => {
  const played = await playThrough(coop, [[horde[0]], [horde[1]]], 900, 7);
  expect(played.index).toBeGreaterThan(300); expect(played.turn).toBeGreaterThan(1);
 }, 120_000);
 it('takes every command of two rivals, each with a bot beside them', async () => {
  const played = await playThrough(pvp, [[horde[0]], [alliance[0]]], 900, 11);
  expect(played.index).toBeGreaterThan(300); expect(played.turn).toBeGreaterThan(1);
 }, 120_000);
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
