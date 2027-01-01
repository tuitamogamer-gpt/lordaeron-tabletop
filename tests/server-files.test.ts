import { once } from 'node:events';
import { mkdtemp, mkdir, readdir, readFile, rm, rmdir, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clientAddress, createGameServer } from '../server/main';
import { FileStore, type StoredRoom } from '../server/store';
import { DEFAULT_SETUP } from '../src/data/base';

describe('the game server on a direct port and behind the shared proxy', () => {
 it('counts by actual peer on the direct port and by the last address supplied by the named proxy', () => {
  const peer = '192.0.2.1', proxy = '192.0.2.2';
  expect(clientAddress(peer, '192.0.2.3', proxy)).toBe(peer);
  expect(clientAddress(proxy, '192.0.2.3, 192.0.2.1', proxy)).toBe(peer);
  expect(clientAddress(proxy, 'invalid', proxy)).toBe(proxy);
  expect(clientAddress(proxy, '2001:db8::42', proxy)).toBe('2001:db8::42');
  expect(clientAddress(proxy, peer, false)).toBe(proxy);
 });
 it('revalidates the app shell, caches only fingerprinted bundles indefinitely and exposes no room data', async () => {
  const root = await mkdtemp(join(tmpdir(), 'lordaeron-static-'));
  const game = createGameServer({ staticDir: root, dataDir: root, production: true });
  try {
   await mkdir(join(root, 'assets'));
   const entry = 'index-AbC1_2-3.js';
   await writeFile(join(root, 'index.html'), `<script type="module" src="/assets/${entry}"></script>`);
   await writeFile(join(root, 'assets', entry), 'sample app');
   await writeFile(join(root, 'assets', 'board.webp'), 'board');
   game.server.listen(0, '127.0.0.1');
   await once(game.server, 'listening');
   const address = game.server.address();
   if (!address || typeof address === 'string') throw Error('Expected a local port.');
   const get = (path: string, options?: RequestInit) => fetch(`http://127.0.0.1:${address.port}/${path}`, options);
   const health = await get('api/health');
   expect(health.headers.get('cache-control')).toBe('no-store');
   expect(await health.json()).toEqual({ ok: true, multiplayer: true, rooms: 0, activeRooms: 0, build: entry });
   const shell = await get('?room=ABC234');
   expect(shell.headers.get('cache-control')).toBe('no-cache');
   expect(shell.headers.get('referrer-policy')).toBe('same-origin');
   expect(await shell.text()).toContain(entry);
   const js = await get('assets/' + entry);
   expect(js.headers.get('cache-control')).toContain('immutable');
   expect(await js.text()).toBe('sample app');
   const picture = await get('assets/board.webp');
   expect(picture.headers.get('cache-control')).not.toContain('immutable');
   expect(await picture.text()).toBe('board');
   expect((await get('assets/board.webp', { headers: { 'If-None-Match': picture.headers.get('etag')! } })).status).toBe(304);
   expect((await get('assets/missing.js')).status).toBe(404);
   expect((await get('api/missing')).status).toBe(404);
  } finally {
   await Promise.all([game.close(), game.close()]);
   await rm(root, { recursive: true, force: true });
  }
 });
});

describe('room snapshots on disk', () => {
 let directory: string, store: FileStore, room: StoredRoom;
 beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'lordaeron-snapshot-'));
  store = new FileStore(directory);
  room = { version: 1, id: 'ABC234', host: 'member', members: [], started: false, commands: [], standins: [],
   config: { mode: 'pvp', roster: DEFAULT_SETUP.roster, overlord: DEFAULT_SETUP.overlord, side: 'horde' }, createdAt: 0, updatedAt: 0 };
 });
 afterEach(async () => { await rm(directory, { recursive: true, force: true }); });
 it('cleans up temporary files after a failed replacement and accepts the next save', async () => {
  const destination = join(directory, room.id + '.json');
  await mkdir(destination);
  await expect(store.save(room)).rejects.toThrow();
  expect(await readdir(directory)).toEqual([room.id + '.json']);
  await rmdir(destination);
  await store.save(room);
  expect(await new FileStore(directory).load(room.id)).toEqual(room);
 });
 it('keeps unrelated backups and the newest room when pruning old files', async () => {
  await store.save(room);
  await store.save({ ...room, id: 'XYZ987' });
  const backup = join(directory, 'backup.json');
  await writeFile(backup, 'keep');
  for (const path of [backup, join(directory, room.id + '.json')]) await utimes(path, 1, 1);
  expect(await store.count()).toBe(2);
  expect(await store.prune(Date.now() - 60_000)).toBe(1);
  expect(await store.has(room.id)).toBe(false);
  expect(await store.has('XYZ987')).toBe(true);
  expect(await readFile(backup, 'utf8')).toBe('keep');
 });
});
