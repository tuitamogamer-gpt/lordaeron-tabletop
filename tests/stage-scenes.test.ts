import { describe, expect, it } from 'vitest';
import { actionBeat, beats, setupBeats } from '../src/campaign/stage';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { card, faction, hero } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import type { Command, State } from '../src/rules/model';
import { spawnQuest } from '../src/rules/rewards';
import { view } from '../src/rules/view';

const [warrior, mage, , paladin] = DEFAULT_SETUP.roster;
const fresh = () => createGame(p, DEFAULT_SETUP);
function equip(state: State, id: string, power: string) {
 const h = hero(state, id);
 h.level = card(p, power).level;
 h.learned.push(power);
 h.slots[1].card = power;
}

describe('campaign scenes follow committed outcomes', () => {
 it('reports a rest that only cleared Curse, with the same feedback for a player and an observer', () => {
  const s = fresh(), c: Command = { type: 'rest', hero: warrior, health: 0 };
  hero(s, warrior).curse = 2;
  const next = apply(p, s, c), rest = actionBeat(p, s, next, c)!;
  expect(rest).toMatchObject({ scene: 'camp', lines: ['−2 Curse'] });
  expect(beats(p, s, next, c, true)[0]).toMatchObject(rest);
  expect(beats(p, s, next, c, false)).toEqual([]);
 });
 it('distinguishes the same lesson learned at the trainer or on a town visit', () => {
  const s = fresh(), power = 'warrior-heroic-strike';
  const train: Command = { type: 'train', hero: warrior, cards: [power] };
  const town: Command = { type: 'town', hero: warrior, health: 0, operations: [{ op: 'train', card: power }] };
  expect(actionBeat(p, s, apply(p, s, train), train)).toMatchObject({ scene: 'study', art: { id: power } });
  expect(actionBeat(p, s, apply(p, s, town), town)).toMatchObject({ scene: 'town', lines: ['learns Heroic Strike · −3 gold'] });
 });
 it('does not show a loot scene for a trade or a pass', () => {
  const s = fresh(), pass: Command = { type: 'travel', hero: warrior, path: [] };
  const after = apply(p, s, pass);
  const trade: Command = { type: 'trade', hero: warrior, to: mage, gold: 1, items: [], receiveGold: 0, receiveItems: [] };
  const passed = actionBeat(p, s, after, pass)!;
  expect(passed.lines).toEqual(['1 action remaining.']);
  expect(passed.scene).toBeUndefined();
  const deal = actionBeat(p, after, apply(p, after, trade), trade)!;
  expect(deal.kind).toBe('loot');
  expect(deal.scene).toBeUndefined();
 });
 it('centres a portal on the travellers even when the caster is left behind', () => {
  const s = fresh(), c: Command = { type: 'portal', hero: mage, allies: [warrior], self: false };
  equip(s, mage, 'mage-portal');
  hero(s, mage).location = hero(s, warrior).location = 'andorhal';
  expect(actionBeat(p, s, apply(p, s, c), c)).toMatchObject({ from: 'andorhal', region: 'brill', lines: ['Grumbaz returns to Brill.'] });
 });
 it('only warns a traveller about a forced Challenge when they cannot leave the blue creature', () => {
  const s = fresh(), c: Command = { type: 'travel', hero: paladin, path: ['fields'] };
  s.faction = 'alliance';
  s.enemies = [{ id: 'blue', color: 'blue', region: 'fields', creature: 'murloc' }];
  expect(actionBeat(p, s, apply(p, s, c), c)!.lines.join(' ')).toContain('Challenge');
  equip(s, paladin, 'paladin-blessing-of-freedom');
  expect(actionBeat(p, s, apply(p, s, c), c)!.lines.join(' ')).not.toContain('Challenge');
 });
 it('highlights the place an Intercept actually begins combat', () => {
  const s = fresh(), c: Command = { type: 'challenge', hero: warrior, region: 'brightwater', allies: [], target: 'enemy' };
  equip(s, warrior, 'warrior-intercept');
  s.enemies = [{ id: c.target, color: 'green', region: c.region!, creature: 'murloc' }];
  const next = apply(p, s, c);
  expect(actionBeat(p, s, next, c)).toMatchObject({ region: next.battle!.region, lines: ['In Brightwater Lake.'] });
 });
 it('reports a discarded decoy to both sides without revealing it on a private look', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'kazzak' });
  const region = s.kazzak!.find(t => !t.real)!.region;
  hero(s, warrior).location = region;
  s.enemies = [];
  const peek: Command = { type: 'peek', hero: warrior, region };
  expect(beats(p, view(s), view(apply(p, s, peek)), peek, true)).toEqual([]);
  const c: Command = { type: 'challenge', hero: warrior, target: 'kazzak', allies: [] }, next = apply(p, s, c);
  for (const watching of [false, true]) {
   const [result] = beats(p, view(s), view(next), c, watching);
   expect(result.title).toContain('false clue');
   expect(result.scene).toBeUndefined();
  }
 });
 it('shows the actual quest figures when there is no supply of blue creatures', () => {
  const s = fresh(), quest = p.quests.find(q => !s.quests.includes(q.id) && q.spawns.some(r => r.color === 'blue'))!;
  const blue = quest.spawns.find(r => r.color === 'blue')!, count = p.creatures.find(c => c.id === blue.creature)!.stock.blue;
  s.enemies = Array.from({ length: count }, (_, i) => ({ id: 'other-' + i, color: 'blue', creature: blue.creature, region: 'fields' }));
  const next = structuredClone(s);
  expect(spawnQuest(p, next, quest)).toBe(true);
  next.revision++;
  const [draw] = beats(p, s, next, undefined, false);
  expect(draw.lines[0]).toContain(`(blue) · ${blue.count} unavailable`);
  expect(draw.region).toBe(quest.spawns.find(r => r.color !== 'blue')!.region);
  expect(draw.scene).toBeUndefined();
 });
 it('uses faction scenes only on actual handovers and victories, with the War before the XP it awarded', () => {
  const s = fresh(), opening = setupBeats(p, s);
  expect(opening.filter(b => b.scene).map(b => b.scene)).toEqual(['horde']);
  s.phase = 'management';
  s.turn = 3;
  s.managed = s.heroes.filter(h => faction(p, h.id) === 'horde').map(h => h.id);
  s.eventDeck = ['event-24'];
  const [a, b] = s.heroes.filter(h => faction(p, h.id) === 'alliance');
  a.location = 'andorhal'; b.location = 'hearthglen'; a.xp = 3;
  const c: Command = { type: 'endManagement' }, next = apply(p, s, c);
  const list = beats(p, s, next, c, false);
  expect(list.map(step => step.kind)).toEqual(['event', 'war', 'level']);
  expect(list[1]).toMatchObject({ scene: 'alliance', region: 'andorhal', art: { kind: 'event', id: 'event-24' } });
  expect(list[2]).toMatchObject({ scene: 'level', art: { id: a.id } });
  const final = { ...s, revision: s.revision + 1, phase: 'final-management' as const };
  expect(beats(p, s, final, c, false)[0].scene).toBeUndefined();
 });
});
