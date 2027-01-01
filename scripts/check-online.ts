/** Live check for the built game. By default both clients and the restarted server are local.
 * An explicit origin uses a new test room there. Never takes a room ID or prints a seat key. */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocket } from 'ws';
import { DEFAULT_SETUP } from '../src/data/base';
import { defaultRoster, type ClientMessage, type ServerMessage } from '../src/multiplayer/online';

type GameServer = ReturnType<typeof import('../server/main').createGameServer>;
type Message<K extends ServerMessage['t']> = Extract<ServerMessage, { t: K }>;
const clients = new Set<WebSocket>();
const limit = 15_000;

async function connect(origin: string) {
 const url = new URL('/api/ws', origin);
 url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
 const ws = new WebSocket(url, { origin, handshakeTimeout: limit });
 clients.add(ws);
 const messages: ServerMessage[] = [];
 let closed = false, wake: (() => void) | undefined;
 ws.on('message', raw => { messages.push(JSON.parse(raw.toString())); wake?.(); });
 ws.on('close', () => { closed = true; clients.delete(ws); wake?.(); });
 ws.on('error', () => { closed = true; wake?.(); });
 await once(ws, 'open');
 async function wait<K extends ServerMessage['t']>(kind: K, match: (m: Message<K>) => boolean = () => true) {
  const until = Date.now() + limit;
  for (;;) {
   const error = messages.find(m => m.t === 'error' || m.t === 'reject');
   if (error && 'message' in error) throw new Error(error.message);
   const index = messages.findIndex(m => m.t === kind && match(m as Message<K>));
   if (index >= 0) return messages.splice(index, 1)[0] as Message<K>;
   if (closed || Date.now() >= until) throw new Error(`${closed ? 'Connection closed' : 'Timed out'} waiting for ${kind}.`);
   await new Promise<void>(done => {
    const timer = setTimeout(done, until - Date.now());
    wake = () => { clearTimeout(timer); done(); };
   });
  }
 }
 return { wait, send: (m: ClientMessage) => ws.send(JSON.stringify(m)), close: () => ws.close() };
}

async function checkPage(origin: string) {
 const get = async (path: string) => {
  const response = await fetch(origin + path, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(limit) });
  assert.equal(response.status, 200, `GET ${path} failed`);
  return response;
 };
 const health = await (await get('/api/health')).json() as { ok: boolean; multiplayer: boolean; build?: string };
 assert(health.ok && health.multiplayer, 'Multiplayer is unavailable.');
 assert(health.build && /^index-[\w-]+\.js$/.test(health.build), 'Run npm run build first.');
 const page = await (await get('/')).text();
 assert(page.includes(`src="/assets/${health.build}"`), 'Health and the page disagree on the client build.');
 const bundle = await get('/assets/' + health.build);
 assert.match(bundle.headers.get('content-type') ?? '', /javascript/);
 assert((await bundle.text()).length > 0);
 return health.build;
}

async function checkRoom(origin: string, restart?: () => Promise<string>) {
 const build = await checkPage(origin);
 const roster = defaultRoster(DEFAULT_SETUP.roster, 4), [one, two] = roster;
 const host = await connect(origin);
 host.send({ t: 'create', name: 'Table check A', config: { mode: 'coop2', roster, overlord: DEFAULT_SETUP.overlord, side: 'horde' } });
 const a = await host.wait('welcome');
 assert.equal(a.build, build);
 const room = a.room.id, guest = await connect(origin);
 guest.send({ t: 'join', name: 'Table check B', room });
 const b = await guest.wait('welcome');
 assert(b.token && a.token && a.me !== b.me);
 assert.equal(b.build, build);
 host.send({ t: 'seats', seats: [one] });
 guest.send({ t: 'seats', seats: [two] });
 await host.wait('room', m => m.room.members.length === 2 && m.room.members.every(v => v.seats.length === 1 && v.online));
 host.send({ t: 'start' });
 const start = await host.wait('sync');
 assert.deepEqual(await guest.wait('sync'), start);
 const commands: Message<'command'>['command'][] = [];
 async function both(c: Message<'command'>['command']) {
  const index = commands.length;
  const replies = await Promise.all([host.wait('command'), guest.wait('command')]);
  for (const reply of replies) { assert.equal(reply.index, index); assert.deepEqual(reply.command, c); }
  commands.push(c);
 }
 for (const [player, hero] of [[host, one], [guest, two]] as const) {
  const command = { type: 'rest', hero, health: 0 } as const;
  player.send({ t: 'command', index: commands.length, command });
  await both(command);
 }
 const trade: Message<'command'>['command'] = { type: 'trade', hero: one, to: two, items: [], gold: 1, receiveItems: [], receiveGold: 0 };
 for (const accept of [false, true]) {
  host.send({ t: 'command', index: commands.length, command: trade });
  const offer = (await guest.wait('proposal', m => !!m.proposal)).proposal!;
  assert.deepEqual(offer.required, [b.me]);
  guest.send({ t: 'answer', id: offer.id, accept });
  if (accept) await both(trade);
  else await host.wait('proposal', m => m.declined?.by === b.me);
 }
 host.send({ t: 'command', index: commands.length, command: trade });
 await guest.wait('proposal', m => !!m.proposal);
 guest.close();
 await host.wait('proposal', m => m.cancelled?.away === b.me);
 await host.wait('room', m => m.room.members.some(v => v.id === b.me && !v.online));
 host.send({ t: 'standin', member: b.me, on: true });
 await host.wait('room', m => m.room.standins.includes(b.me));
 if (restart) origin = await restart();
 const back = await connect(origin);
 back.send({ t: 'resume', room, token: b.token });
 const seat = await back.wait('welcome');
 assert.equal(seat.me, b.me);
 assert.equal(seat.room.members.length, 2);
 assert.deepEqual(seat.room.members.find(v => v.id === b.me)?.seats, [two]);
 assert(!seat.room.bots.includes(two));
 assert.deepEqual(await back.wait('sync'), { ...start, commands });
 if (!restart) host.close();
 await back.wait('room', m => m.room.driver === b.me);
 back.close();
 console.log(`OK · ${origin} · ${build} · two seats, ordered moves, trade, consent on disconnect, AI handover, ${restart ? 'restart and ' : ''}resume`);
}

const target = process.argv[2];
let game: GameServer | undefined, directory: string | undefined;
try {
 if (target) {
  const url = new URL(target);
  assert(['http:', 'https:'].includes(url.protocol) && url.href === url.origin + '/', 'Pass the game origin only.');
  await checkRoom(url.origin);
 } else {
  const entry = pathToFileURL(resolve('dist-server/main.js'));
  const { createGameServer } = await import(entry.href) as typeof import('../server/main');
  directory = await mkdtemp(join(tmpdir(), 'lordaeron-check-'));
  const launch = async () => {
   await game?.close();
   game = createGameServer({ production: true, dataDir: directory });
   game.server.listen(0, '127.0.0.1');
   await once(game.server, 'listening');
   return `http://127.0.0.1:${(game.server.address() as AddressInfo).port}`;
  };
  await checkRoom(await launch(), launch);
 }
} finally {
 for (const ws of clients) ws.terminate();
 await game?.close();
 if (directory) await rm(directory, { recursive: true, force: true });
}
