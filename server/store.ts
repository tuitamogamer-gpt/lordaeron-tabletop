import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ROOM_CODE, type SharedPlan, type TableConfig } from '../src/multiplayer/online.js';
import type { Command, Setup } from '../src/rules/model.js';

export interface StoredMember { id: string; name: string; tokenHash: string; seats: string[]; }
/** A room as it is kept: the table, who sits where, and the campaign as its setup and commands. The state is replayed from them. */
export interface StoredRoom { version: 1; id: string; config: TableConfig; host: string; members: StoredMember[]; started: boolean; setup?: Setup; commands: Command[]; standins: string[]; plan?: SharedPlan; createdAt: number; updatedAt: number; }
export interface RoomStore { load(id: string): Promise<StoredRoom | undefined>; save(room: StoredRoom): Promise<void>; has(id: string): Promise<boolean>; count(): Promise<number>; prune(before: number): Promise<number>; }

export class MemoryStore implements RoomStore {
 rooms = new Map<string, string>();
 async load(id: string) { const raw = this.rooms.get(id); return raw ? JSON.parse(raw) as StoredRoom : undefined; }
 async save(room: StoredRoom) { this.rooms.set(room.id, JSON.stringify(room)); }
 async has(id: string) { return this.rooms.has(id); }
 async count() { return this.rooms.size; }
 async prune(before: number) { let n = 0; for (const [id, raw] of this.rooms) if ((JSON.parse(raw) as StoredRoom).updatedAt < before) { this.rooms.delete(id); n++; } return n; }
}

/** One JSON file per room, written whole and renamed into place: one server process owns the directory. */
export class FileStore implements RoomStore {
 private ready?: Promise<unknown>;
 constructor(private directory: string) {}
 private path(id: string) { if (!ROOM_CODE.test(id)) throw new Error('Invalid room code.'); return join(this.directory, `${id}.json`); }
 private prepare() {
  return this.ready ??= mkdir(this.directory, { recursive: true, mode: 0o700 }).catch(error => {
   this.ready = undefined; throw error;
  });
 }
 async load(id: string) {
  try { return JSON.parse(await readFile(this.path(id), 'utf8')) as StoredRoom; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw e; }
 }
 async save(room: StoredRoom) {
  const destination = this.path(room.id);
  await this.prepare();
  const tmp = join(this.directory, `${room.id}-${randomUUID()}.tmp`);
  try {
   await writeFile(tmp, JSON.stringify(room), { encoding: 'utf8', mode: 0o600, flag: 'wx', flush: true });
   await rename(tmp, destination);
  } catch (error) {
   await rm(tmp, { force: true }).catch(() => {});
   throw error;
  }
 }
 async has(id: string) { try { await stat(this.path(id)); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; } }
 private async files() { await this.prepare(); return (await readdir(this.directory)).filter(f => f.endsWith('.json') && ROOM_CODE.test(f.slice(0, -5))); }
 async count() { return (await this.files()).length; }
 async prune(before: number) {
  let n = 0;
  for (const f of await this.files()) { const path = join(this.directory, f); try { if ((await stat(path)).mtimeMs < before) { await rm(path); n++; } } catch { /* another sweep took it */ } }
  return n;
 }
}
