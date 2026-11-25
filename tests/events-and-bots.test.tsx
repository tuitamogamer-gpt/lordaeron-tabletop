// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { usableItem } from '../src/ai/loadout';
import { partyOrders, targetKey, type Orders, type Tactics } from '../src/ai/orders';
import { decide, PURSE } from '../src/ai/planner';
import { createStrategy } from '../src/ai/strategy';
import { bossToken, bountyMarks } from '../src/campaign/event-tokens';
import CampaignMap from '../src/campaign/Map';
import { mapDecision } from '../src/campaign/map-decision';
import { MapDecisionBar } from '../src/campaign/MapDecision';
import WorldDecision from '../src/campaign/WorldDecision';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { botOwns, decisionOwners } from '../src/multiplayer/ownership';
import { capacity, card, character, faction, hero } from '../src/rules/common';
import { addWorld } from '../src/rules/events';
import { createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, EventStep, Faction, State } from '../src/rules/model';
import { view } from '../src/rules/view';

/**
 * Events, and what bots make of them (24 Nov 2026). The report: "When you agree a quest with an ally, some boss… an Event comes
 * up that lets a character teleport to a flight path of its own, and the bot goes off to some other one though both of us spent
 * two Travel actions each to come and do the quest. They do not think: instead of getting ready for the Lich and taking spells,
 * they beat quests. Fix the Events and how bots take them into account; tidy the Events up, so that bosses are seen better, make
 * tokens for them. When the Event is the pushing of the blue creatures, the player always chooses, not the bot."
 */
beforeEach(() => {
 vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
 Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 900 });
 Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 });
 HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 900, bottom: 600, width: 900, height: 600, toJSON: () => ({}) });
 vi.stubGlobal('PointerEvent', MouseEvent);
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

type Choice = Extract<Command, { type: 'event-choice' }>;
const [WARRIOR, MAGE, SHAMAN] = DEFAULT_SETUP.roster, BOTS = DEFAULT_SETUP.roster.filter(id => id !== WARRIOR), ALL = [...DEFAULT_SETUP.roster];
const eventId = (script: string) => p.events.find(e => e.script === script)!.id;
const first = (id: string) => character(p, id).name.split(' ')[0];
const team = (s: State, f: Faction) => s.heroes.filter(h => faction(p, h.id) === f);
/** The character the rules point at for a faction's Event: the one with the most experience. */
function leads(s: State, id: string) { hero(s, id).xp = 9; return s; }
/** The start of a campaign with the two allies at level 3, so that each has fights it can take. */
function table() {
 const s = createGame(p, DEFAULT_SETUP);
 for (const id of [MAGE, SHAMAN]) { const h = hero(s, id); h.level = 3; Object.assign(h, capacity(p, h)); h.gold = 0; }
 return s;
}
/** An Event is being resolved and asks `who`. */
function asked(s: State, script: string, kind: EventStep['kind'], who: string, f?: Faction) {
 s.phase = 'event'; s.eventFlow = { event: eventId(script), started: true, moved: [], steps: [{ kind, hero: who, ...(f ? { faction: f } : {}) }] };
 return s;
}
const orders = (s: State, tactics: Partial<Record<string, Tactics>> = {}) => partyOrders(p, s.heroes, BOTS, {}, tactics);
const strategy = (s: State, o: Orders = orders(s)) => createStrategy(p, view(s, BOTS), 1, [WARRIOR], o);
const choices = (s: State) => legalActions(p, s).filter((c): c is Choice => c.type === 'event-choice');
/** What the mage's bot answers, playing beside the player's warrior. */
const answer = (s: State, o: Orders = orders(s)) => decide(p, view(s, BOTS), choices(s), 'balanced', { independent: [WARRIOR], orders: o })!;
/** What a faction of bots alone answers. */
const alone = (s: State) => decide(p, view(s, ALL), choices(s))!;

describe('the Goblin Zeppelin, offered to a bot', () => {
 /** The mage has walked to the fight it is going for. */
 function arrived(o?: (s: State) => Orders) {
  const s = table(), plan = strategy(s, o?.(s)).plan(hero(s, MAGE))!;
  hero(s, MAGE).location = plan.objective.region;
  return { s: asked(s, 'zeppelin', 'zeppelin', MAGE), plan };
 }

 it('is declined by one that already stands where its fight is', () => {
  const { s, plan } = arrived(), d = answer(s);
  expect(choices(s).filter(c => c.choice.region).length).toBeGreaterThan(2);
  // It used to fly to whichever flight point lay nearest any quest creature of its faction.
  expect((d.command as Choice).choice).toEqual({ mode: 'skip' });
  expect(d.reason).toBe(`Staying: ${first(MAGE)} already stands where the quest “${plan.objective.label}” is.`);
  for (const c of choices(s).filter(c => c.choice.region)) expect(decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: orders(s) })!.score).toBeLessThan(0);
 });

 it('is declined by one that stands at the objective the party agreed on', () => {
  // The report: both had spent two Travel actions to come to the quest, and the bot flew off to another.
  const s = table(), named = strategy(s).targets('horde').filter(t => t.quest && t.region !== hero(s, MAGE).location).at(-1)!;
  const agreed = (v: State) => orders(v, { [MAGE]: { target: targetKey(named) } });
  hero(s, MAGE).location = named.region; hero(s, WARRIOR).location = named.region;
  asked(s, 'zeppelin', 'zeppelin', MAGE);
  expect(strategy(s, agreed(s)).plan(hero(s, MAGE))!.objective.id).toBe(named.id);
  const d = answer(s, agreed(s));
  expect((d.command as Choice).choice).toEqual({ mode: 'skip' });
  expect(d.reason).toMatch(/^Staying: .+ already stands where /);
 });

 it('is taken where it saves a Travel action on the way to that fight, and only there', () => {
  let flown = 0, stayed = 0;
  for (const r of p.regions.filter(r => !r.home)) {
   const s = table(); hero(s, MAGE).location = r.id; asked(s, 'zeppelin', 'zeppelin', MAGE);
   const st = strategy(s), plan = st.plan(hero(s, MAGE)), d = answer(s), to = (d.command as Choice).choice.region;
   if (!to) { stayed++; continue; }
   flown++;
   // Two regions are one Travel action: nothing nearer than that is worth leaving the road for.
   expect(st.distance(r.id, plan!.objective.region, 'horde') - st.distance(to, plan!.objective.region, 'horde')).toBeGreaterThanOrEqual(2);
   expect(d.reason).toMatch(/^Flying to .+: \d+ Travel actions? nearer to /);
  }
  expect(flown).toBeGreaterThan(5); expect(stayed).toBeGreaterThan(5);
 });
});

describe('an Event that asks a faction, not a character', () => {
 const FACTION_STEPS: [string, EventStep['kind']][] = [['beasts', 'beasts'], ['horizons', 'horizons']];
 /** The Horde is asked through the mage, a bot, while the warrior is the player's. */
 function pushing() {
  const s = leads(createGame(p, DEFAULT_SETUP), MAGE);
  s.enemies = [{ id: 'g1', creature: p.creatures[0].id, color: 'blue', region: 'balnir' }, { id: 'o1', creature: p.creatures[1].id, color: 'blue', region: 'venomweb' }];
  return asked(s, 'beasts', 'beasts', MAGE, 'horde');
 }

 it.each(FACTION_STEPS)('%s: is answered by the whole faction, so a bot does not answer it while a player sits there', (script, kind) => {
  const s = asked(leads(createGame(p, DEFAULT_SETUP), MAGE), script, kind, MAGE, 'horde');
  if (kind === 'beasts') s.enemies = [{ id: 'g1', creature: p.creatures[0].id, color: 'blue', region: 'balnir' }];
  const all = choices(s);
  expect(all.length).toBeGreaterThan(1);
  for (const c of all) {
   expect(c.hero).toBe(MAGE);
   expect(decisionOwners(p, s, c).sort()).toEqual(team(s, 'horde').map(h => h.id).sort());
   // The rules name the character with the most experience; where that was a bot, the bot used to answer.
   expect(botOwns(p, s, c, BOTS)).toBe(false);
   // A faction with no player in it still answers for itself, and the other faction has no say.
   expect(botOwns(p, s, c, ALL)).toBe(true);
   expect(botOwns(p, s, c, team(s, 'horde').map(h => h.id))).toBe(true);
   expect(botOwns(p, s, c, team(s, 'alliance').map(h => h.id))).toBe(false);
  }
 });

 it('Nefarian’s move is the faction’s as well', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'nefarian' }); leads(s, MAGE);
  asked(s, 'hatreds', 'nefarian', MAGE, 'horde');
  const all = choices(s);
  expect(all.length).toBeGreaterThan(0);
  for (const c of all) { expect(decisionOwners(p, s, c).sort()).toEqual(team(s, 'horde').map(h => h.id).sort()); expect(botOwns(p, s, c, BOTS)).toBe(false); }
 });

 it('leaves an Event that asks one character with that character', () => {
  const s = asked(createGame(p, DEFAULT_SETUP), 'zeppelin', 'zeppelin', MAGE);
  for (const c of choices(s)) { expect(decisionOwners(p, s, c)).toEqual([MAGE]); expect(botOwns(p, s, c, BOTS)).toBe(true); }
 });

 it('is laid on the map for the player, under the faction’s name rather than the bot’s', () => {
  const s = pushing(), legal = legalActions(p, s), mine = legal.filter(c => decisionOwners(p, s, c).includes(WARRIOR));
  // Campaign.tsx offers the player every command one of his characters owns.
  expect(mine.filter(c => c.type === 'event-choice').length).toBe(choices(s).length);
  const d = mapDecision(view(s, [WARRIOR]), mine)!;
  expect(d.kind).toBe('beasts'); expect(d.faction).toBe('horde');
  const ui = render(<MapDecisionBar decision={d} arrival={[]} overlord={s.overlord.id} onSource={() => {}} onClear={() => {}} onSend={() => {}} />);
  // One push of the Horde's two is still to be made here.
  expect(ui.container.querySelector('.eyebrow')?.textContent).toBe('Horde · group 2 of 2 · the faction decides');
  expect(ui.container.textContent).not.toContain(character(p, MAGE).name);
 });

 it('a choice among cards says the same in its dialog', () => {
  const s = asked(leads(createGame(p, DEFAULT_SETUP), MAGE), 'horizons', 'horizons', MAGE, 'horde');
  const ui = render(<WorldDecision state={view(s, [WARRIOR])} legal={legalActions(p, s)} send={vi.fn()} inspect={vi.fn()} botStep={() => {}} botReady={false} auto={false} toggleBots={() => {}} />);
  expect(ui.container.querySelector('.world-decision .eyebrow')?.textContent).toBe('Horde · the faction decides');
 });
});

describe('an Event asked of a character that has nothing yet', () => {
 const dialog = (s: State, send = vi.fn()) => render(<WorldDecision state={view(s, [WARRIOR])} legal={legalActions(p, s)} send={send} inspect={vi.fn()} botStep={() => {}} botReady={false} auto={false} toggleBots={() => {}} />);

 it('Another Path to Power: a character without a talent is offered its gold, and the table is drawn', () => {
  // Reported with a picture: "The table could not be drawn · Unknown card: undefined", and reloading led back to the same
  // Event. The talent editor read the level of the character's first talent; a character below level 2 has none.
  const s = asked(createGame(p, DEFAULT_SETUP), 'retrain', 'retrain', WARRIOR), send = vi.fn();
  expect(hero(s, WARRIOR).talents).toEqual([]);
  expect(choices(s).map(c => c.choice.mode).sort()).toEqual(['gold', 'skip']);
  const ui = dialog(s, send);
  expect(ui.container.querySelector('.retrain-none-note')?.textContent).toBe(`${first(WARRIOR)} has no talent yet, so there is none to replace.`);
  expect(ui.container.querySelector('.retrain-slots')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Take 2 gold' }));
  expect(send).toHaveBeenLastCalledWith({ type: 'event-choice', hero: WARRIOR, choice: { mode: 'gold' } });
  fireEvent.click(screen.getByRole('button', { name: 'Take nothing' }));
  expect(send).toHaveBeenLastCalledWith({ type: 'event-choice', hero: WARRIOR, choice: { mode: 'skip' } });
 });

 it('Another Path to Power: a character with talents still gets the editor', () => {
  const s = createGame(p, DEFAULT_SETUP), h = hero(s, WARRIOR), talents = p.cards.filter(c => c.kind === 'talent' && c.classId === character(p, WARRIOR).classId && c.level <= 2);
  h.level = 2; h.talents = [talents[0].id];
  const ui = dialog(asked(s, 'retrain', 'retrain', WARRIOR));
  expect(ui.container.querySelectorAll('.retrain-slot')).toHaveLength(1);
  expect(ui.container.querySelector('.retrain-none-note')).toBeNull();
  expect(ui.container.querySelectorAll('.retrain-option').length).toBeGreaterThan(1);
 });

 const STEPS: [string, EventStep['kind'], Faction?][] = [['professions', 'professions'], ['zeppelin', 'zeppelin'], ['merchants', 'merchants'], ['retrain', 'retrain'], ['sell', 'sell'], ['horizons', 'horizons', 'horde'], ['beasts', 'beasts', 'horde']];
 it.each(STEPS)('%s: the choice is drawn at the first turn, when the character has no talent, an empty bag and five gold', (script, kind, f) => {
  const s = asked(createGame(p, DEFAULT_SETUP), script, kind, WARRIOR, f);
  expect(hero(s, WARRIOR)).toMatchObject({ level: 1, talents: [], bag: [] });
  expect(() => dialog(s)).not.toThrow();
  // And when it has nothing to pay with either.
  cleanup(); hero(s, WARRIOR).gold = 0;
  expect(() => dialog(s)).not.toThrow();
 });

 it('a Boss’s tribute and Nefarian’s move are drawn for it too', () => {
  const tribute = createGame(p, DEFAULT_SETUP), boss = p.events.find(e => e.boss?.tribute)!;
  addWorld(tribute, boss.id); tribute.phase = 'event'; tribute.eventFlow = { event: boss.id, started: true, moved: [], steps: [{ kind: 'tribute', hero: WARRIOR }] };
  expect(() => dialog(tribute)).not.toThrow(); cleanup();
  const nefarian = asked(createGame(p, { ...DEFAULT_SETUP, overlord: 'nefarian' }), 'hatreds', 'nefarian', WARRIOR, 'horde');
  expect(() => dialog(nefarian)).not.toThrow();
 });
});

describe('what a faction of bots makes of an Event', () => {
 it('New Horizons: the quest a character is going for is not the one given up', () => {
  const s = asked(createGame(p, DEFAULT_SETUP), 'horizons', 'horizons', MAGE, 'horde'), st = createStrategy(p, view(s, ALL), 1, [], {});
  const pursued = new Set(team(s, 'horde').map(h => st.plan(h)?.objective.quest).filter(Boolean));
  expect(pursued.size).toBeGreaterThan(0);
  const d = alone(s);
  expect(pursued.has((d.command as Choice).choice.quest)).toBe(false);
  for (const c of choices(s).filter(c => pursued.has(c.choice.quest))) {
   const kept = decide(p, view(s, ALL), [c])!;
   expect(kept.score).toBeLessThan(0);
   expect(kept.reason).toBe(`Keeping “${p.quests.find(q => q.id === c.choice.quest)!.name}”: the faction is going for it.`);
  }
 });

 it('New Horizons: nor is the quest the party named for an ally', () => {
  const s = table(), named = strategy(s).targets('horde').filter(t => t.quest).at(-1)!, o = orders(s, { [SHAMAN]: { target: targetKey(named) } });
  asked(s, 'horizons', 'horizons', MAGE, 'horde');
  for (const c of choices(s).filter(c => c.choice.quest === named.quest)) expect(decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: o })!.score).toBeLessThan(0);
 });

 it('Travelling Merchants: buys at half price what the character can use and is better off with, and nothing else', () => {
  const items = p.cards.filter(c => c.kind === 'item' && !c.printed && c.price > 1);
  let bought = 0, left = 0;
  for (const item of items) {
   const s = table(); hero(s, MAGE).gold = 40; s.merchant = [item.id]; asked(s, 'merchants', 'merchants', MAGE);
   const d = answer(s), took = (d.command as Choice).choice.card;
   if (!took) { left++; continue; }
   bought++;
   expect(item.level).toBeLessThanOrEqual(hero(s, MAGE).level);
   expect(usableItem(p, hero(s, MAGE), card(p, took))).toBe(true);
  }
  // A staff a mage cannot yet carry, or armour it cannot wear, used to be bought for its price alone.
  expect(bought).toBeGreaterThan(3); expect(left).toBeGreaterThan(bought);
 });

 /** Two blue groups; the Horde is asked, and no player sits in it. */
 function beasts(at: string) {
  const s = createGame(p, DEFAULT_SETUP);
  s.enemies = [...s.enemies.filter(e => e.faction), { id: 'blue-1', creature: p.creatures[0].id, color: 'blue', region: at }];
  return asked(s, 'beasts', 'beasts', team(s, 'horde')[0].id, 'horde');
 }

 it('The Beasts of Lordaeron: a group standing where the faction is headed is pushed out of there', () => {
  const start = createGame(p, DEFAULT_SETUP), st = createStrategy(p, view(start, ALL), 1, [], {});
  const goal = st.plan(team(start, 'horde')[0])!.objective.region;
  const s = beasts(goal), d = alone(s), c = (d.command as Choice).choice;
  expect(c.enemy).toBe('blue-1');
  expect(c.region).not.toBe(goal);
  expect(s.enemies.some(e => e.region === c.region && e.faction === 'horde')).toBe(false);
  expect(d.reason).toBe(`Pushing the blue creatures out of ${p.regions.find(r => r.id === goal)!.name}, where the faction is headed.`);
 });

 it('The Beasts of Lordaeron: no group is pushed onto the faction’s own quest or road', () => {
  const start = createGame(p, DEFAULT_SETUP), st = createStrategy(p, view(start, ALL), 1, [], {});
  const own = new Set([...team(start, 'horde').map(h => st.plan(h)?.objective.region), ...start.enemies.filter(e => e.faction === 'horde').map(e => e.region)]);
  for (const at of ['balnir', 'corrahn', 'andorhal']) {
   const s = beasts(at), d = alone(s), c = (d.command as Choice).choice;
   if (c.region) expect(own.has(c.region)).toBe(false);
   // A push that gains nothing is not made: the group stays.
   else expect(c).toEqual({ mode: 'skip' });
  }
 });

 it('Nefarian is moved nearer to the faction’s own characters than to the other’s', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'nefarian' });
  asked(s, 'hatreds', 'nefarian', team(s, 'horde')[0].id, 'horde');
  const all = choices(s), st = createStrategy(p, view(s, ALL), 1, [], {});
  const lead = (r: string) => Math.min(...team(s, 'alliance').map(h => st.distance(r, h.location, 'alliance'))) - Math.min(...team(s, 'horde').map(h => st.distance(r, h.location, 'horde')));
  const d = alone(s), to = (d.command as Choice).choice.region!;
  expect(lead(to)).toBe(Math.max(...all.map(c => lead(c.choice.region!))));
  expect(d.reason).toBe(`Moving Nefarian to ${p.regions.find(r => r.id === to)!.name}: nearer to the faction’s characters than to the other’s.`);
 });
});

describe('a lesson, as a bot weighs it', () => {
 const own = (s: State, who = MAGE) => legalActions(p, s).filter(c => 'hero' in c && c.hero === who);
 const turn = (s: State, who = MAGE) => decide(p, view(s, BOTS), own(s, who), 'balanced', { independent: [WARRIOR], orders: orders(s) })!;
 /** The mage, with gold, stands with the shaman at the quest it is going for. */
 function atTheFight(actions: number) {
  const s = table(), plan = strategy(s).plan(hero(s, MAGE))!;
  for (const id of [MAGE, SHAMAN]) hero(s, id).location = plan.objective.region;
  hero(s, MAGE).gold = 12; hero(s, MAGE).actions = actions;
  return s;
 }
 const lessons = (s: State) => own(s).filter(c => c.type === 'train');

 /** The mage on the road, out of town, where a lesson is a Training action and nothing else. */
 function onTheRoad(gold: number, at = 1) {
  const s = table(), h = hero(s, MAGE), plan = strategy(s).plan(h)!;
  h.location = p.regions.find(r => !r.town && !r.home && r.id !== plan.objective.region && !s.enemies.some(e => e.region === r.id) && r.neighbors.includes('brill'))!.id; h.gold = gold; s.turn = at;
  return s;
 }

 it('is learned first by a character on the road with a full purse and both actions; the walk goes on with the second', () => {
  const s = onTheRoad(12);
  expect(lessons(s).length).toBeGreaterThan(0);
  const d = turn(s);
  // It used to walk on, turn after turn, and learn only when it had nothing else to do: a hunter with 33 gold knew 3 of his 11 powers.
  expect(d.command.type).toBe('train');
  expect(d.reason).toBe('These powers improve the strongest loadout this character can equip.');
  const walk = own(s).filter(c => c.type === 'travel' && c.path.length);
  expect(d.score).toBeGreaterThan(Math.max(...walk.map(c => decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: orders(s) })!.score)));
 });

 /** What the best lesson the mage can pay for is worth to it, and what its best step on the road is. */
 const weighed = (s: State) => { const score = (c: Command) => decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: orders(s) })!.score; return { lesson: Math.max(...lessons(s).map(score)), walk: Math.max(...own(s).filter(c => c.type === 'travel' && c.path.length).map(score)) }; };

 it('is not due from the first turn: with the gold it starts with, a character walks to its first quests', () => {
  // Sixteen campaigns were played with every lesson learned at once: the factions were a quarter of a level behind at turn 12.
  const s = onTheRoad(5);
  expect(lessons(s).length).toBeGreaterThan(0);
  expect(turn(s).command).toMatchObject({ type: 'travel' });
  expect(weighed(s).lesson).toBeLessThan(weighed(s).walk);
 });

 it('is due with a full purse: eight gold is not carried past a lesson', () => {
 // The same lesson at seven gold and at eight: the eighth coin makes it worth half as much again. (It was the tenth until
 // 25. 11. 2026: tests/gold-and-auctions.test.ts.)
 expect(PURSE).toBe(8);
 const under = onTheRoad(PURSE - 1), full = onTheRoad(PURSE), score = (s: State, c: Command) => decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: orders(s) })!.score;
 const best = lessons(under).map(c => ({ c, n: score(under, c) })).sort((x, y) => y.n - x.n)[0];
 expect(score(full, best.c)).toBeGreaterThan(best.n * 1.3);
 expect(weighed(full).walk).toBeCloseTo(weighed(under).walk);
 });

 it('is due in the last turns of a 30-turn campaign, whatever the purse: the gold buys nothing after them', () => {
  const standard = (at: number) => { const s = onTheRoad(5, at); s.variants = { ...s.variants!, overlordOnly: false }; return s; };
  expect(weighed(standard(24)).lesson).toBeGreaterThan(weighed(standard(23)).lesson * 1.3);
  // Defeat the Overlord has no last turn.
  const open = (at: number) => { const s = onTheRoad(5, at); s.variants = { ...s.variants!, overlordOnly: true }; return s; };
  expect(weighed(open(24)).lesson).toBeCloseTo(weighed(open(23)).lesson);
 });

 it('does not take the last action of a character that stands at the fight it came for', () => {
  const last = atTheFight(1), both = atTheFight(2);
  expect(lessons(last).length).toBeGreaterThan(0);
  // The party fights this turn; the lesson is for the start of the next one.
  expect(turn(last).command.type).toBe('challenge');
  // With both actions in hand the lesson comes first, and the fight is fought with what was learned.
  expect(turn(both).command.type).toBe('train');
  const lesson = (s: State) => Math.max(...lessons(s).map(c => decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: orders(s) })!.score));
  expect(lesson(both)).toBeGreaterThan(lesson(last));
  // An ally told to be careful learns before it fights, whichever action that takes.
  expect(decide(p, view(last, BOTS), own(last), 'balanced', { independent: [WARRIOR], orders: orders(last, { [MAGE]: { stance: 'careful' } }) })!.command.type).toBe('train');
 });

 it('takes that last action where the fight cannot be fought yet: the ally it waits for has not come', () => {
  const s = atTheFight(1); hero(s, SHAMAN).location = 'brill';
  expect(turn(s).command.type).toBe('train');
 });

 it('is learned before the Overlord is faced, whatever else the turn could hold', () => {
  const s = createGame(p, DEFAULT_SETUP), horde = team(s, 'horde');
  for (const h of horde) { h.level = 5; Object.assign(h, capacity(p, h)); h.location = s.overlord.region; h.gold = 0; }
  s.enemies = s.enemies.filter(e => e.region !== s.overlord.region);
  const all = (v: State) => decide(p, view(v, ALL), legalActions(p, v).filter(c => 'hero' in c && faction(p, c.hero) === 'horde' && ['challenge', 'rest', 'travel', 'train'].includes(c.type)))!;
  // Without gold the party attacks at once.
  expect(all(s).command).toMatchObject({ type: 'challenge', target: s.overlord.id });
  horde[0].gold = 12; horde[0].actions = 1;
  const d = all(s), name = p.overlords.find(o => o.id === s.overlord.id)!.name;
  expect(d.command).toMatchObject({ type: 'train', hero: horde[0].id });
  expect(d.reason).toBe(`Learning these before facing ${name}: they improve the strongest loadout this character can equip, and the gold buys nothing after that fight.`);
 });
});

describe('what the Events on the table pay, as a bot counts it', () => {
 /** A blue creature in the Plaguelands, where every Event that pays for blue creatures reaches it. */
 function blue() { const s = table(); s.enemies = [...s.enemies.filter(e => e.region !== 'andorhal'), { id: 'blue-1', creature: p.creatures[0].id, color: 'blue', region: 'andorhal' }]; return s; }
 const worth = (s: State) => { const st = strategy(s), o = st.targets('horde').find(o => !o.quest && o.region === 'andorhal' && o.enemies[0]?.color === 'blue')!; return st.rewardValue(o, [hero(s, MAGE)]); };

 it('a blue creature that no quest and no Event asks for is worth 3, as before', () => {
  expect(worth(blue())).toBe(3);
 });

 it.each(['ears', 'winds', 'cleanse'])('%s: a blue creature is worth more while the Event pays for it', script => {
  const paid = blue(); addWorld(paid, eventId(script));
  // Ears of the Scourge: 1 XP and gold; The Winds of Plague: 2 XP in the Plaguelands; Cleanse the Land: a share of its prize.
  expect(worth(paid)).toBeGreaterThan(4);
 });

 it('The Winds of Plague pay nothing for a blue creature outside the Plaguelands', () => {
  const s = table(); s.enemies = [...s.enemies.filter(e => e.region !== 'balnir'), { id: 'blue-1', creature: p.creatures[0].id, color: 'blue', region: 'balnir' }]; addWorld(s, eventId('winds'));
  const st = strategy(s), o = st.targets('horde').find(o => !o.quest && o.region === 'balnir' && o.enemies[0]?.color === 'blue')!;
  expect(st.rewardValue(o, [hero(s, MAGE)])).toBe(3);
 });

 it('Mounting Hatreds: a fight against the other faction is worth what the Event pays its victors', () => {
  const meet = () => { const s = table(); hero(s, MAGE).location = team(s, 'alliance')[0].location; return s; };
  const fight = (s: State) => strategy(s).rewardValue({ id: 'pvp', region: hero(s, MAGE).location, label: 'opposing party', enemies: [], pvp: [team(s, 'alliance')[0].id] }, [hero(s, MAGE)]);
  const feud = meet(); addWorld(feud, eventId('hatreds'));
  expect(fight(meet())).toBe(5);
  // 2 XP and 4 gold for a victor of the faction behind in experience, 1 XP and 8 gold for one of the faction ahead.
  expect(fight(feud)).toBeGreaterThan(8);
 });
});

describe('what an Event lays on the board', () => {
 const BOSSES = p.events.filter(e => e.boss);
 /** The name each card gives its boss, by the fight it starts. */
 const NAMES: Record<string, string> = { cauldrons: 'Soulwrath', dungin: 'Dungin', boregore: 'Borelgore', zaeldarr: 'Zaeldarr', spilskin: 'Spilskin', spectral: 'Spectral Hosts', daecris: 'Daecris' };
 const board = (s: State) => render(<CampaignMap state={view(s)} heroId={s.heroes[0].id} selected="brill" legal={legalActions(p, s)} focused={false} onToggleFocus={() => {}} onSelect={() => {}} onMove={() => {}} />);

 it('every boss has a face and a name of its own', () => {
  expect(BOSSES).toHaveLength(7);
  const tokens = BOSSES.map(e => bossToken(e.id));
  expect(tokens.every(t => t.figure)).toBe(true);
  expect(new Set(tokens.map(t => t.src)).size).toBe(7);
  // No token is the one grey Boss token they all used to share.
  for (const e of BOSSES) { expect(bossToken(e.id).name).toBe(NAMES[e.boss!.combat]); expect(bossToken(e.id).src).not.toContain('boss-encounter'); }
  expect(bossToken('no-such-event')).toMatchObject({ src: '/assets/tokens/boss-encounter.webp', figure: false });
 });

 it.each(BOSSES.map(e => [e.name, e] as const))('%s stands in its region with its face, a crown and its name', (_, e) => {
  const s = createGame(p, DEFAULT_SETUP); addWorld(s, e.id);
  const ui = board(s), token = ui.container.querySelector(`[data-boss-token="${e.id}"]`)!;
  expect(token.querySelector('image')?.getAttribute('href')).toBe(bossToken(e.id).src);
  expect(token.querySelector('.boss-token-name')?.textContent).toBe(bossToken(e.id).name);
  expect(token.querySelector('.boss-token-crown')).not.toBeNull(); expect(token.querySelector('.boss-token-pulse')).not.toBeNull();
  expect(token.closest('.world-map-marker')?.getAttribute('aria-label')).toBe(`${e.name} · ${p.regions.find(r => r.id === e.boss!.region)!.name}`);
  // What it takes to fight it is said with the token, not only on the card.
  expect(token.closest('.world-map-marker')?.querySelector('desc')?.textContent).toContain(`${bossToken(e.id).name}: threat ${e.boss!.stats.threat}+ · ${e.boss!.stats.attack} attack · ${e.boss!.stats.health} health`);
 });

 it('the plague lies as a token in each of its three regions', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'kelthuzad' }); addWorld(s, eventId('plague')).tokens = ['marris', 'hearthglen', 'andorhal'];
  const ui = board(s), tokens = [...ui.container.querySelectorAll('[data-plague-token]')];
  expect(tokens.map(t => t.getAttribute('data-plague-token')).sort()).toEqual(['andorhal', 'hearthglen', 'marris']);
  for (const t of tokens) { expect(t.querySelector('image')?.getAttribute('href')).toBe('/assets/event-art/plague.webp'); expect(t.querySelector('.plague-token-skull')).not.toBeNull(); }
 });

 it('a Bounty marks its two characters on their counters', () => {
  const s = createGame(p, DEFAULT_SETUP), marked = [WARRIOR, team(s, 'alliance')[1].id];
  expect(board(s).container.querySelector('[data-bounty-mark]')).toBeNull(); cleanup();
  addWorld(s, eventId('bounty')).tokens = marked;
  expect(bountyMarks(s.world)).toEqual(marked);
  const ui = board(s), marks = [...ui.container.querySelectorAll('[data-bounty-mark]')];
  expect(marks).toHaveLength(2);
  expect(marks.map(m => m.closest('.portrait-map-token')!.getAttribute('aria-label')).sort()).toEqual(marked.map(id => `${character(p, id).name} · level 1 · ${p.regions.find(r => r.id === hero(s, id).location)!.name} · Bounty`).sort());
  for (const m of marks) expect(m.closest('.portrait-map-token')!.querySelector('desc')?.textContent).toContain('Bounty: the first marked character defeated in PvP pays every character of the other faction 3 XP.');
 });
});
