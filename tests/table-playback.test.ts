import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { BOARD_REGIONS } from '../src/data/board-2005';
import { createGame } from '../src/rules/game';
import { holdOf } from '../src/campaign/CampaignStage';
import { landscapeFor } from '../src/campaign/landscape';
import { setupBeats } from '../src/campaign/stage';
import { walkMs } from '../src/campaign/table-time';

describe('playing from the table', () => {
 it('opens on the actual first turn with all figures in place at normal and brisk speed', () => {
  const initial = createGame(p, DEFAULT_SETUP);
  const before = JSON.stringify(initial);
  for (const speed of ['normal', 'brisk'] as const) {
   const opening = setupBeats(p, initial, speed);
   expect(opening).toHaveLength(1);
   expect(opening[0]).toMatchObject({ kind: 'turn', scene: initial.faction });
   expect(holdOf(opening[0], speed)).toBeLessThan(2000);
  }
  expect(setupBeats(p, initial, 'off')).toEqual([]);
  for (const speed of ['step', 'relaxed'] as const) {
   expect(setupBeats(p, initial, speed).filter(b => b.quest)).toHaveLength(initial.quests.length);
  }
  expect(JSON.stringify(initial)).toBe(before);
 });
 it('keeps the board visible until the last step of a journey, even with short notices', () => {
  const turn = setupBeats(p, createGame(p, DEFAULT_SETUP), 'normal')[0];
  const path = ['brill', 'nightmare'];
  const trip = { ...turn, kind: 'travel' as const, hold: 1800, path };
  expect(holdOf(trip, 'normal')).toBeGreaterThan(walkMs(path.length));
  expect(holdOf(trip, 'brisk')).toBeGreaterThan(walkMs(path.length) * .6);
 });
 it('has local art for all seven zones and an offline fallback', () => {
  const paths = new Set(BOARD_REGIONS.map(r => landscapeFor(r.id)));
  expect(paths.size).toBe(7);
  const fallback = landscapeFor('unknown');
  expect(paths.has(fallback)).toBe(false);
  for (const url of [...paths, fallback]) expect(existsSync('public'+url), url).toBe(true);
 });
});
