/**
 * The rooms of the online table. The server keeps one list of commands per room, lets a command in only when it is legal now
 * and comes from the player who may give it (or, for the bots, from the member whose browser plays them), and sends it on to
 * everyone in order. See src/multiplayer/online.ts for the reasoning and the messages.
 */
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { BASE_PACK as pack } from '../src/data/base/index.js';
import { faction, RuleError } from '../src/rules/common.js';
import { apply, createGame } from '../src/rules/game.js';
import { decisionOwners } from '../src/multiplayer/ownership.js';
import { clientMessage, configErrors, drafted, MAX_MEMBERS, ROOM_CODE, seatErrors, setupOf, startErrors, type ClientMessage, type Proposal, type RoomView, type ServerMessage, type SharedPlan } from '../src/multiplayer/online.js';
import type { Command, State } from '../src/rules/model.js';
import type { RoomStore, StoredMember, StoredRoom } from './store.js';

/** One connection. `room` and `member` are set once it has created, joined or resumed a room. */
export interface Peer { send(message: ServerMessage): void; close?(): void; room?: string; member?: string; }
interface Live { room: StoredRoom; state?: State; peers: Set<Peer>; proposal?: Proposal; proposed?: State; proposals: number; dirty: boolean; idleSince: number; /** The party plan the table shares: kept while the room is in memory, so that a player who comes back gets it. */ plan?: SharedPlan; }
class Refusal extends Error { constructor(message: string, public gone = false) { super(message); } }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX_COMMANDS = 20000;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const code = () => Array.from(randomBytes(6), b => ALPHABET[b % ALPHABET.length]).join('');
const tidy = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 24) || 'Player';

export class Hub {
 private live = new Map<string, Live>();
 private opening = new Map<string, Promise<Live | undefined>>();
 constructor(private store: RoomStore, private options: { maxRooms?: number; idleMs?: number; now?: () => number; /** The game this server serves, told to every page that connects. */ build?: () => string | undefined } = {}) {}
 private now() { return this.options.now?.() ?? Date.now(); }
 get rooms() { return this.live.size; }

 /** A stored room back in play: its state is its commands replayed. */
 private open(id: string): Promise<Live | undefined> {
  const live = this.live.get(id); if (live) return Promise.resolve(live);
  let pending = this.opening.get(id);
  if (!pending) {
   pending = this.store.load(id).then(room => {
    if (!room || room.version !== 1) return undefined;
    const existing = this.live.get(id); if (existing) return existing;
    let state: State | undefined;
    if (room.started && room.setup) { state = createGame(pack, room.setup); for (const c of room.commands) state = apply(pack, state, c); }
    const opened: Live = { room, state, peers: new Set(), proposals: 0, dirty: false, idleSince: this.now() };
    this.live.set(id, opened); return opened;
   }).finally(() => this.opening.delete(id));
   this.opening.set(id, pending);
  }
  return pending;
 }
 view(live: Live): RoomView {
  const { room } = live, present = new Set([...live.peers].map(p => p.member));
  const held = (seat: string) => room.members.some(m => m.seats.includes(seat) && !room.standins.includes(m.id));
  return {
   id: room.id, config: room.config, host: room.host, started: room.started, count: room.commands.length, standins: room.standins,
   members: room.members.map(m => ({ id: m.id, name: m.name, seats: m.seats, online: present.has(m.id) })),
   bots: room.config.roster.filter(seat => !held(seat)),
   driver: present.has(room.host) ? room.host : room.members.find(m => present.has(m.id))?.id,
  };
 }
 private broadcast(live: Live, message: ServerMessage) { for (const peer of live.peers) peer.send(message); }
 private announce(live: Live) { this.broadcast(live, { t: 'room', room: this.view(live) }); }
 private touch(live: Live) { live.room.updatedAt = this.now(); live.dirty = true; }
 private attach(peer: Peer, live: Live, member: StoredMember, token?: string) {
  peer.room = live.room.id; peer.member = member.id; live.peers.add(peer);
  // A player who comes back plays his own characters again.
  if (live.room.standins.includes(member.id)) { live.room.standins = live.room.standins.filter(id => id !== member.id); this.touch(live); }
  const build = this.options.build?.();
  peer.send({ t: 'welcome', me: member.id, ...(token ? { token } : {}), room: this.view(live), ...(build ? { build } : {}) });
  if (live.room.started && live.room.setup) peer.send({ t: 'sync', setup: live.room.setup, commands: live.room.commands });
  if (live.proposal) peer.send({ t: 'proposal', proposal: live.proposal });
  if (live.plan?.heroes.length) peer.send({ t: 'plan', from: '', plan: live.plan });
  this.announce(live);
 }
 private commit(live: Live, command: Command, next: State, note?: string) {
  const index = live.room.commands.length;
  live.room.commands.push(command); live.state = next; this.touch(live);
  this.broadcast(live, { t: 'command', index, command, ...(note ? { note } : {}) });
 }
 /** A request nobody is left to answer goes ahead; one whose asker has gone is dropped. */
 private settle(live: Live) {
  const proposal = live.proposal; if (!proposal) return;
  const present = new Set([...live.peers].map(p => p.member));
  if (!present.has(proposal.by)) { live.proposal = live.proposed = undefined; this.broadcast(live, { t: 'proposal' }); return; }
  proposal.required = proposal.required.filter(id => present.has(id));
  if (proposal.required.every(id => proposal.approvals.includes(id)) && live.proposed) {
   const next = live.proposed; live.proposal = live.proposed = undefined;
   this.broadcast(live, { t: 'proposal' }); this.commit(live, proposal.command, next, proposal.note);
  }
 }

 async receive(peer: Peer, raw: unknown) {
  try {
   const parsed = clientMessage.safeParse(raw);
   if (!parsed.success) throw new Refusal('The server did not understand that request.');
   await this.handle(peer, parsed.data);
  } catch (e) {
   if (!(e instanceof Refusal)) console.error('room error', e);
   peer.send({ t: 'error', message: e instanceof Refusal ? e.message : 'The server could not do that. Try again.', ...(e instanceof Refusal && e.gone ? { gone: true } : {}) });
  }
 }
 private async handle(peer: Peer, m: ClientMessage) {
  if (m.t === 'create' || m.t === 'join' || m.t === 'resume') {
   if (peer.room) throw new Refusal('This connection is already at a table.');
   if (m.t === 'create') {
    const config = m.config, errors = configErrors(pack, config); if (errors.length) throw new Refusal(errors[0]);
    if (await this.store.count() >= (this.options.maxRooms ?? 5000)) throw new Refusal('The server is full. Try again later.');
    let id = code(); while (this.live.has(id) || await this.store.has(id)) id = code();
    const token = randomBytes(32).toString('base64url'), member: StoredMember = { id: randomUUID(), name: tidy(m.name), tokenHash: hash(token), seats: [] };
    const room: StoredRoom = { version: 1, id, config, host: member.id, members: [member], started: false, commands: [], standins: [], createdAt: this.now(), updatedAt: this.now() };
    const live: Live = { room, peers: new Set(), proposals: 0, dirty: true, idleSince: this.now() };
    this.live.set(id, live); await this.store.save(room); this.attach(peer, live, member, token); return;
   }
   if (!ROOM_CODE.test(m.room)) throw new Refusal('That room code is not valid.', true);
   const live = await this.open(m.room); if (!live) throw new Refusal('This room no longer exists. Ask the host for a new link.', true);
   if (m.t === 'join') {
    if (live.room.members.length >= MAX_MEMBERS) throw new Refusal('This room is full.', true);
    const token = randomBytes(32).toString('base64url'), member: StoredMember = { id: randomUUID(), name: tidy(m.name), tokenHash: hash(token), seats: [] };
    live.room.members.push(member); this.touch(live); this.attach(peer, live, member, token); return;
   }
   const digest = Buffer.from(hash(m.token), 'hex'), member = live.room.members.find(v => timingSafeEqual(Buffer.from(v.tokenHash, 'hex'), digest));
   if (!member) throw new Refusal('Your place in this room was not found. Join again with the link.', true);
   this.attach(peer, live, member); return;
  }
  const live = peer.room ? this.live.get(peer.room) : undefined, member = live?.room.members.find(v => v.id === peer.member);
  if (!live || !member) throw new Refusal('Join a room first.', true);
  const { room } = live, host = member.id === room.host;
  switch (m.t) {
   case 'seats': {
    if (room.started) throw new Refusal('The game has begun; seats are settled.');
    const error = seatErrors(pack, room.config, m.seats, room.members.filter(v => v !== member)); if (error) throw new Refusal(error);
    member.seats = m.seats; this.touch(live); this.announce(live); return;
   }
   case 'configure': {
    if (!host || room.started) throw new Refusal('Only the host can change the table, and only before the game begins.');
    const config = m.config, errors = configErrors(pack, config); if (errors.length) throw new Refusal(errors[0]);
    room.config = config;
    // Seats that no longer exist, or no longer belong to players, are given up; the rest stay taken.
    const kept: StoredMember[] = [];
    for (const v of room.members) { if (seatErrors(pack, config, v.seats, kept)) v.seats = []; kept.push(v); }
    this.touch(live); this.announce(live); return;
   }
   case 'kick': {
    if (!host || room.started || m.member === room.host) throw new Refusal('Only the host can remove a player, and only before the game begins.');
    room.members = room.members.filter(v => v.id !== m.member); this.touch(live);
    for (const other of [...live.peers]) if (other.member === m.member) { live.peers.delete(other); other.room = other.member = undefined; other.send({ t: 'error', message: 'The host removed you from the room.', gone: true }); }
    this.announce(live); return;
   }
   case 'start': {
    if (!host || room.started) throw new Refusal('Only the host can begin the game.');
    const errors = startErrors(pack, room.config, room.members); if (errors.length) throw new Refusal(errors[0]);
    // The server shuffles: no browser chooses the seed.
    room.setup = setupOf(room.config, randomInt(1, 0xffffffff)); live.state = createGame(pack, room.setup); room.started = true; room.commands = [];
    this.touch(live); this.announce(live); this.broadcast(live, { t: 'sync', setup: room.setup, commands: [] }); return;
   }
   case 'standin': {
    if (!host || !room.started) throw new Refusal('Only the host can hand an absent player’s characters to the AI.');
    const target = room.members.find(v => v.id === m.member); if (!target) throw new Refusal('That player is not in this room.');
    if (m.on && [...live.peers].some(p => p.member === target.id)) throw new Refusal(`${target.name} is here and plays their own characters.`);
    room.standins = m.on ? [...new Set([...room.standins, target.id])] : room.standins.filter(id => id !== target.id);
    this.touch(live); this.announce(live); return;
   }
   case 'command': {
    const reject = (message: string, stale = false) => peer.send({ t: 'reject', index: m.index, stale, message });
    if (!room.started || !live.state) return reject('The game has not begun.');
    if (m.index !== room.commands.length) return reject('Another move came first.', true);
    if (live.proposal) return reject('The table is waiting for an answer.', true);
    if (room.commands.length >= MAX_COMMANDS) return reject('This campaign has reached its move limit.');
    const command = m.command, seen = this.view(live), owners = decisionOwners(pack, live.state, command);
    const own = !room.standins.includes(member.id) && owners.some(id => member.seats.includes(id));
    const forBots = seen.driver === member.id && owners.length > 0 && owners.every(id => seen.bots.includes(id));
    if (!own && !forBots) return reject('That decision belongs to another player.');
    let next: State;
    try { next = apply(pack, live.state, command); }
    catch (e) { if (!(e instanceof RuleError)) console.error('rules error', e); return reject(e instanceof RuleError ? e.message : 'That move is not possible now.'); }
    // Another player's character is not taken along, traded with or moved without that player's answer.
    const asked = drafted(command).filter(id => !seen.bots.includes(id));
    const required = seen.members.filter(v => v.online && v.id !== member.id && v.seats.some(id => asked.includes(id))).map(v => v.id);
    if (required.length) {
     live.proposal = { id: ++live.proposals, index: m.index, command, by: member.id, required, approvals: [], ...(m.note ? { note: m.note } : {}) }; live.proposed = next;
     this.broadcast(live, { t: 'proposal', proposal: live.proposal }); return;
    }
    this.commit(live, command, next, m.note); return;
   }
   case 'answer': {
    const proposal = live.proposal; if (!proposal || proposal.id !== m.id || !proposal.required.includes(member.id)) return;
    if (!m.accept) { live.proposal = live.proposed = undefined; this.broadcast(live, { t: 'proposal', declined: { by: member.id, command: proposal.command } }); return; }
    if (!proposal.approvals.includes(member.id)) proposal.approvals.push(member.id);
    if (proposal.required.every(id => proposal.approvals.includes(id))) this.settle(live); else this.broadcast(live, { t: 'proposal', proposal });
    return;
   }
   case 'cancel': {
    const proposal = live.proposal; if (!proposal || proposal.id !== m.id || (proposal.by !== member.id && !host)) return;
    live.proposal = live.proposed = undefined; this.broadcast(live, { t: 'proposal' }); return;
   }
   case 'signal': {
    // One player's request to the browser that plays the bots.
    const driver = this.view(live).driver;
    for (const other of live.peers) if (other.member === driver && other !== peer) other.send({ t: 'signal', kind: m.kind, index: m.index, from: member.id });
    return;
   }
   case 'think': {
    // The driver's bot is about to move: the other tables show it thinking too.
    if (this.view(live).driver !== member.id || m.index !== room.commands.length) return;
    for (const other of live.peers) if (other !== peer) other.send({ t: 'think', index: m.index, command: m.command });
    return;
   }
   case 'plan': {
    // A player speaks for the bots of the faction he plays, and for no others.
    const seen = this.view(live), sides = room.standins.includes(member.id) ? [] : member.seats.map(id => faction(pack, id));
    const heroes = m.plan.heroes.filter(id => seen.bots.includes(id) && sides.includes(faction(pack, id))); if (!heroes.length) return;
    const own = <T,>(from: Record<string, T>) => Object.fromEntries(Object.entries(from).filter(([id]) => heroes.includes(id)));
    const said: SharedPlan = { heroes, modes: own(m.plan.modes), tactics: own(m.plan.tactics), targets: own(m.plan.targets) };
    const kept = live.plan ?? { heroes: [], modes: {}, tactics: {}, targets: {} }, others = <T,>(from: Record<string, T>) => Object.fromEntries(Object.entries(from).filter(([id]) => !heroes.includes(id)));
    live.plan = { heroes: [...new Set([...kept.heroes, ...heroes])], modes: { ...others(kept.modes), ...said.modes }, tactics: { ...others(kept.tactics), ...said.tactics }, targets: { ...others(kept.targets), ...said.targets } };
    // Everyone gets it, the one who said it too: the order the server gives is the order every table applies.
    this.broadcast(live, { t: 'plan', from: member.id, plan: said }); return;
   }
  }
 }
 /** A connection closed. */
 leave(peer: Peer) {
  const live = peer.room ? this.live.get(peer.room) : undefined; if (!live) return;
  live.peers.delete(peer); peer.room = peer.member = undefined;
  if (!live.peers.size) live.idleSince = this.now();
  this.settle(live); this.announce(live);
 }
 /** Write what changed. */
 async flush() {
  for (const live of this.live.values()) if (live.dirty) { live.dirty = false; try { await this.store.save(live.room); } catch (e) { live.dirty = true; console.error('room save failed', live.room.id, e); } }
 }
 /** Rooms nobody is in leave memory after a while; they are opened again from the store when someone returns. */
 async sweep() {
  await this.flush();
  for (const [id, live] of this.live) if (!live.peers.size && !live.dirty && this.now() - live.idleSince > (this.options.idleMs ?? 30 * 60_000)) this.live.delete(id);
 }
}
