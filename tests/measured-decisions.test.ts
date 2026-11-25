import { describe, expect, it } from 'vitest';
import { decide, QUEST_DECK_LEVEL } from '../src/ai/planner';
import { createStrategy, LATE_GUARD, WOUNDS_TAKEN } from '../src/ai/strategy';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { capacity, character, faction, hero } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, ContentPack, Enemy, Faction, State } from '../src/rules/model';
import { view } from '../src/rules/view';

/**
 * Decisions measured against the game they are made in (25 Nov 2026). The request: "go on with the improvements, measure the
 * strategy and the decisions; everything has to be as close to the real game as it can be."
 *
 * Twelve whole AI campaigns were audited (299 fights), and 805 fights taken from campaigns were each fought ten times over with
 * different dice, beside what the planner had forecast for them (docs/MEASURED-DECISIONS-2026-11-25.md).
 */
const ALL = [...DEFAULT_SETUP.roster], first = (id: string) => character(p, id).name.split(' ')[0];
const team = (s: State, f: Faction) => s.heroes.filter(h => faction(p, h.id) === f);
const grown = (s: State, id: string, level: number) => { const h = hero(s, id); h.level = level; Object.assign(h, capacity(p, h)); return h; };
const strategy = (s: State, pack: ContentPack = p) => createStrategy(pack, view(s, ALL), 1, [], {});
/** The same fight fought `times` over with different dice, by the tactics the bots use: the share won. */
function fought(s: State, command: Command, side: Faction, times: number) {
 let won = 0;
 for (let i = 0; i < times; i++) {
  let t = structuredClone(s); t.rng = 7919 * (i + 1) + 13;
  t = apply(p, t, command);
  for (let guard = 0; t.phase === 'combat' && guard < 600; guard++) {
   const d = decide(p, view(t, ALL), legalActions(p, t))!;
   if (d.command.type === 'closeBattle') { won += t.battle!.winner === side ? 1 : 0; break; }
   t = apply(p, t, d.command);
  }
 }
 return won / times;
}

describe('the forecast of a fight, beside the fight itself', () => {
 it('stays near what happens when the fight is fought: five fights of uncertain outcome, twelve times each', () => {
  const s = createGame(p, DEFAULT_SETUP), fights: { win: number; real: number }[] = [];
  for (const id of ALL) {
   if (fights.length >= 5) break;
   const side = faction(p, id), st = (grown(s, id, 2), strategy(s));
   for (const o of st.targets(side).filter(o => o.quest && o.enemies.length)) {
    const at = structuredClone(s); hero(at, id).location = o.region; at.faction = side; at.enemies = at.enemies.filter(e => !(e.region === o.region && e.color === 'blue'));
    for (const other of at.heroes) if (other.id !== id && other.location === o.region) other.location = p.regions.find(r => r.home === faction(p, other.id))!.id;
    const there = strategy(at), goal = there.targets(side).find(t => t.id === o.id)!, f = there.forecast(goal, [hero(at, id)]);
    // Only fights the forecast is unsure of say anything about it.
    if (f.win < .25 || f.win > .9) continue;
    fights.push({ win: f.win, real: fought(at, { type: 'challenge', hero: id, target: o.id, allies: [] }, side, 12) });
    break;
   }
  }
  expect(fights.length).toBeGreaterThanOrEqual(4);
  const error = fights.reduce((n, v) => n + Math.abs(v.win - v.real), 0) / fights.length, bias = fights.reduce((n, v) => n + v.win - v.real, 0) / fights.length;
  // Over 805 measured fights the forecast was 5 points too low on average, and within 10 in every band from 30% up.
  expect(error).toBeLessThan(.25);
  expect(Math.abs(bias)).toBeLessThan(.2);
 }, 120_000);

 it('counts four fifths of the wounds the average dice deal: what parties were measured to take', () => {
  expect(WOUNDS_TAKEN).toBe(.8);
  // The wounds it reports are the wounds it reckons the chance from.
  const s = createGame(p, DEFAULT_SETUP), id = ALL[0], side = faction(p, id); grown(s, id, 3);
  const st = strategy(s), sure = st.targets(side).filter(o => o.quest && o.enemies.length).map(o => ({ o, f: st.forecast(o, [hero(s, id)]) })).filter(v => v.f.win > .5 && v.f.win < .995);
  expect(sure.length).toBeGreaterThan(0);
  for (const { f } of sure) { const hp = hero(s, id).health; expect(f.win).toBeCloseTo(1 / (1 + Math.exp(-(hp - f.wounds) / Math.max(1.5, hp * .22))), 5); }
 });
});

describe('the forecast of an Event boss counts the rule its card gives it', () => {
 /** The same boss with a rule the forecast does not reckon with, to compare against. */
 const plain = (combat: string) => { const pack = structuredClone(p); pack.events.find(e => e.boss?.combat === combat)!.boss!.combat = 'cauldrons'; return pack; };
 function before(combat: string, level: number) {
  const s = createGame(p, DEFAULT_SETUP), event = p.events.find(e => e.boss?.combat === combat)!, party = team(s, 'horde');
  s.world = [{ id: event.id, tokens: [], attempts: [], gold: 0, items: [], trophies: { horde: [], alliance: [] } }];
  for (const h of party) { grown(s, h.id, level); h.location = event.boss!.region; }
  return { s, event, party };
 }
 const against = (s: State, id: string, pack: ContentPack = p, size = 3) => { const st = strategy(s, pack); return st.forecast(st.targets('horde').find(o => o.boss === id)!, team(s, 'horde').slice(0, size)); };

 it('Spilskin: attrition is removed before it strikes, so it is no hit against him', () => {
  // Parties the forecast gave 31% and 71% against him were measured to win 21% and 58%.
  const { s, event, party } = before('spilskin', 3);
  // What the party's cards give it in attrition is what the forecast used to count and no longer does.
  const with_ = against(s, event.id, plain('spilskin')), without = against(s, event.id);
  expect(without.damage).toBeLessThanOrEqual(with_.damage);
  expect(without.win).toBeLessThanOrEqual(with_.win);
  void party;
 });

 it('Borelgore: two ranged hits carried over are lost every round', () => {
  // A party that needs more than one round against him: what it carries over is cut, and the fight is longer or lost.
  let harder = 0;
  for (const level of [1, 2, 3, 4, 5]) for (const size of [1, 2, 3]) {
   const { s, event } = before('boregore', level), ruled = against(s, event.id, p, size), free = against(s, event.id, plain('boregore'), size);
   expect(ruled.win).toBeLessThanOrEqual(free.win + .001);
   expect(ruled.rounds).toBeGreaterThanOrEqual(free.rounds);
   if (ruled.win < free.win - .001 || ruled.rounds > free.rounds || ruled.wounds > free.wounds + .001) harder++;
  }
  expect(harder).toBeGreaterThan(0);
 });
});

describe('a long fight with a boss', () => {
 it('is forecast with the guard the party still has: all of it in the first round, half of it after', () => {
  // Measured against Nefarian: a party of three at level 4 blocked 9.2, 6.3 and 4.8 of his 18 in rounds one to three. The
  // forecast counted the same guard every round, gave such a party 63–92%, and it won 3 of 100 fights.
  expect(LATE_GUARD).toBe(.5);
  // A boss that cannot be brought down, with every attack from 0 to 40: the wounds forecast over seven rounds rise by one for
  // every round in which the attack is more than the guard. So they do not rise below half the guard, rise by six a point
  // between half the guard and all of it (the six later rounds), and by seven above it.
  const s = createGame(p, DEFAULT_SETUP), event = p.events.find(e => e.boss?.combat === 'cauldrons')!, party = team(s, 'horde');
  s.world = [{ id: event.id, tokens: [], attempts: [], gold: 0, items: [], trophies: { horde: [], alliance: [] } }];
  for (const h of party) { grown(s, h.id, 3); h.location = event.boss!.region; }
  const wounds = (attack: number) => { const pack = structuredClone(p); pack.events.find(e => e.id === event.id)!.boss!.stats = { threat: 5, attack, health: 999 }; const st = strategy(s, pack), f = st.forecast(st.targets('horde').find(o => o.boss === event.id)!, team(s, 'horde')); expect(f.rounds).toBe(7); return f.wounds; };
  const rise = Array.from({ length: 40 }, (_, i) => wounds(i + 1) - wounds(i));
  const later = rise.findIndex(v => v > 5.5) + 1, every = rise.findIndex(v => v > 6.5) + 1;
  expect(later).toBeGreaterThan(0); expect(every).toBeGreaterThan(later);
  expect(rise.slice(every).every(v => Math.abs(v - 7) < 1e-6)).toBe(true);
  // The attack at which the later rounds begin to wound is half the attack at which the first one does, to the whole point.
  expect(Math.abs(later - every * LATE_GUARD)).toBeLessThanOrEqual(1);
 });
});

describe('blue creatures, and the character held to fight them', () => {
 /**
  * A blue creature the weak character loses to alone and wins against beside the strong one; it stands one region from town.
  * Nothing else is on the board for the Horde, so that what its characters do is about this fight.
  */
 function held() {
  for (const creature of p.creatures) {
   const s = createGame(p, DEFAULT_SETUP), [weak, strong] = team(s, 'horde'), start = weak.location;
   s.enemies = s.enemies.filter(e => e.faction !== 'horde' && e.color !== 'blue');
   const at = p.regions.find(r => r.neighbors.includes(start) && !r.home && !r.town && !s.enemies.some(e => e.region === r.id))!;
   grown(s, strong.id, 4);
   s.enemies.push({ id: 'blue-1', creature: creature.id, color: 'blue', region: at.id } as Enemy);
   weak.location = at.id;
   const st = strategy(s), o = st.targets('horde').find(t => t.id === 'blue-1')!, alone = st.forecast(o, [weak]).win, together = st.forecast(o, [weak, strong]).win;
   if (alone < .3 && together > .85) return { s, weak, strong, at: at.id, o, alone, together };
  }
  throw new Error('no such creature');
 }

 it('an ally who can still reach it this turn with an action to spare goes to its side', () => {
  const { s, weak, strong, at, alone } = held(), st = strategy(s), plan = st.plan(strong)!;
  // Thirteen such fights in twelve measured campaigns were fought by characters given less than an even chance; four were won.
  expect(plan.objective).toMatchObject({ id: 'blue-1', region: at });
  expect(plan.party.slice().sort()).toEqual([weak.id, strong.id].sort());
  // What it is worth: the defeat it spares, the chance of losing alone times what a lost fight costs.
  const o = st.targets('horde').find(t => t.id === 'blue-1')!;
  expect(st.rewardValue(o, [strong, weak]) - st.rewardValue(o, [weak])).toBeCloseTo((1 - alone) * 23, 5);
  const d = decide(p, view(s, ALL), legalActions(p, s).filter(c => 'hero' in c && c.hero === strong.id))!;
  // It walks there first: a lesson or a purchase in town would leave it no action to fight with.
  expect(d.command).toMatchObject({ type: 'travel', hero: strong.id }); expect((d.command as Extract<Command, { type: 'travel' }>).path.at(-1)).toBe(at);
  expect(d.reason).toBe(`Going to ${first(weak.id)}’s side in ${p.regions.find(r => r.id === at)!.name}: ${first(weak.id)} has to fight the blue creatures there this turn, and alone would likely lose.`);
  // There, the fight is fought together.
  const there = apply(p, s, d.command), fight = decide(p, view(there, ALL), legalActions(p, there).filter(c => c.type === 'challenge'))!;
  expect(fight.command).toMatchObject({ type: 'challenge', target: 'blue-1' });
  expect([fight.command.type === 'challenge' && fight.command.hero, ...(fight.command.type === 'challenge' ? fight.command.allies : [])].sort()).toEqual([weak.id, strong.id].sort());
 });

 it('an ally that could not join the fight in time has other things to do', () => {
  const { s, strong } = held();
  // One action left: it could walk there, and would have none to fight with.
  strong.actions = 1;
  expect(strategy(s).plan(strong)?.objective.id).not.toBe('blue-1');
 });

 it('are not worth more to anyone when nobody is held by them', () => {
  const { s, weak, strong, o } = held(); weak.location = strong.location;
  const st = strategy(s);
  expect(st.rewardValue(st.targets('horde').find(t => t.id === o.id)!, [strong, weak])).toBe(3);
 });

 it('are not walked into by a character that counts on an ally who has no action left this turn', () => {
  // The quest creature stands with them: both characters plan that fight, and the way to it is the blue creatures.
  const { s, weak, strong, at } = held(), quest = createGame(p, DEFAULT_SETUP).enemies.find(e => e.faction === 'horde' && e.color !== 'blue')!;
  s.enemies = [...s.enemies, { ...quest, region: at }];
  weak.location = strong.location; weak.actions = 1;
  // The third character of the faction has acted and is out of this.
  team(s, 'horde')[2].actions = 0;
  const walk = legalActions(p, s).filter(c => c.type === 'travel' && c.hero === weak.id && c.path.at(-1) === at), ask = () => decide(p, view(s, ALL), walk)!;
  expect(walk.length).toBeGreaterThan(0);
  // The ally still has an action: it follows this turn, and the two are held there together.
  strong.actions = 1;
  expect(ask().reason).not.toMatch(/^Not walking into the blue creatures/);
  // The ally has none: by its next turn its plan can be another, and the weak one would stand there alone.
  strong.actions = 0;
  expect(ask().reason).toBe(`Not walking into the blue creatures in ${p.regions.find(r => r.id === at)!.name}: whoever stops there must fight them at once, and ${first(weak.id)} alone would likely lose.`);
 });
});

describe('the deck the next quest is drawn from', () => {
 /** The Horde has finished a quest and chooses the next one's deck, with its three characters at these levels. */
 function choosing(levels: number[]) {
  const s = createGame(p, DEFAULT_SETUP);
  team(s, 'horde').forEach((h, i) => grown(s, h.id, levels[i]));
  s.phase = 'reward'; s.reward = { faction: 'horde' } as State['reward'];
  return (decide(p, view(s, ALL), (['green', 'yellow', 'red'] as const).map(tier => ({ type: 'quest', tier })))!.command as Extract<Command, { type: 'quest' }>).tier;
 }

 it('is the one whose quests the faction can finish: red from an average level of 4', () => {
  expect(QUEST_DECK_LEVEL).toMatchObject({ green: 2, yellow: 3, red: 4.6 });
  expect(choosing([2, 2, 2])).toBe('green'); expect(choosing([3, 2, 2])).toBe('green');
  expect(choosing([3, 3, 2])).toBe('yellow'); expect(choosing([3, 3, 3])).toBe('yellow'); expect(choosing([4, 3, 3])).toBe('yellow');
  // Two characters of level 4 and one of 3 used to draw red. Of fifteen red quests drawn in four measured campaigns three were
  // finished; the others held a place among the faction's five quests to the end.
  expect(choosing([4, 4, 3])).toBe('yellow');
  expect(choosing([4, 4, 4])).toBe('red'); expect(choosing([5, 4, 3])).toBe('red'); expect(choosing([5, 5, 5])).toBe('red');
 });
});
