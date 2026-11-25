// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import { counsel, TARGET_CHOICES } from '../src/ai/council';
import { energyWorth, partyOrders, PREPARE, preparing, stanceRisk, targetKey, type Orders, type Tactics } from '../src/ai/orders';
import { decide } from '../src/ai/planner';
import { createStrategy } from '../src/ai/strategy';
import { audio } from '../src/campaign/audio';
import PartyPlan from '../src/campaign/PartyPlan';
import { agreedTactics, ENERGY_WORDS, loadPartyPlan, STANCE_WORDS } from '../src/campaign/party-plan';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { beginBattle, chooseAttacker } from '../src/rules/combat';
import { capacity, card, hero } from '../src/rules/common';
import { settleAutomatic } from '../src/rules/effects';
import { createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { newSession } from '../src/rules/session';
import { view } from '../src/rules/view';

/**
 * More precise agreement with the allies (21 Nov 2026). The request: "incorporate more precise agreement of strategy and
 * tactics with my companions." Beside who goes with whom, the party now agrees for each ally which objective it goes for (or
 * that it takes no fight this turn), how ready it is to take a fight, and how freely it spends energy in one. These tests hold
 * the planner to each of them, and the council to saying what the ally then does.
 */
const planner = vi.hoisted(() => ({ plan: vi.fn(), counsel: vi.fn(), dispose: vi.fn() }));
vi.mock('../src/ai/client', () => ({ PlannerClient: class { plan = planner.plan; counsel = planner.counsel; dispose = planner.dispose; } }));

const [WARRIOR, MAGE, SHAMAN] = DEFAULT_SETUP.roster, BOTS = DEFAULT_SETUP.roster.filter(id => id !== WARRIOR);
beforeEach(() => {
 localStorage.clear(); planner.plan.mockReset(); planner.counsel.mockReset(); planner.dispose.mockReset();
 window.scrollTo = vi.fn(); HTMLElement.prototype.scrollIntoView = vi.fn();
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.spyOn(audio, 'play').mockResolvedValue(undefined); vi.spyOn(audio, 'stinger').mockImplementation(() => {}); vi.spyOn(audio, 'cue').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/**
 * The start of a campaign with the two allies at level 3, so that each has fights it can take without the player. Neither has gold:
 * a character with both actions and the gold for a lesson that improves it learns first and walks or fights second
 * (tests/gold-and-auctions.test.ts), and these tests are about where it walks and what it fights.
 */
function table() {
 const s = createGame(p, DEFAULT_SETUP);
 for (const id of [MAGE, SHAMAN]) { const h = hero(s, id); h.level = 3; Object.assign(h, capacity(p, h)); h.gold = 0; }
 return s;
}
/**
 * The same with four gold each and one action left: a lesson is then worth about what the fight in Nightmare Vale is, and the
 * stance decides between them. (With both actions in hand the lesson would come first and the fight second.)
 */
const modest = (s: State) => { for (const id of [MAGE, SHAMAN]) { hero(s, id).gold = 4; hero(s, id).actions = 1; } return s; };
const orders = (s: State, tactics: Partial<Record<string, Tactics>> = {}, modes: Parameters<typeof partyOrders>[3] = {}) => partyOrders(p, s.heroes, BOTS, modes, tactics);
const options = (o: Orders) => ({ independent: [WARRIOR], orders: o });
const said = (s: State, o = orders(s)) => counsel(p, view(s, BOTS), [MAGE, SHAMAN], 'balanced', options(o));
/** What an ally does next under an agreement: the planner's choice among that ally's own legal moves. */
const move = (s: State, o: Orders, who = MAGE) => decide(p, view(s, BOTS), legalActions(p, s).filter(c => 'hero' in c && c.hero === who), 'balanced', options(o))!;
const plan = (s: State, o: Orders, who = MAGE) => createStrategy(p, view(s, BOTS), 1, [WARRIOR], o).plan(hero(s, who));
const named = (s: State, mode: 'alone' | 'lead' = 'alone', who = MAGE) => said(s).find(c => c.hero === who)!.targets[mode]!.filter(t => !t.own && !t.prepare);

describe('what the party can agree for an ally', () => {
 it('is carried in its order: the objective named, its stance, and how it spends energy', () => {
  const s = table(), o = orders(s, { [MAGE]: { target: 'x@y', stance: 'bold', energy: 'save' }, [SHAMAN]: { stance: 'steady', energy: 'normal' } }, { [MAGE]: 'lead' });
  expect(o[MAGE]).toEqual({ mode: 'lead', partners: [WARRIOR], target: 'x@y', stance: 'bold', energy: 'save' });
  // What is the usual is not written down: an order without it is the order of before.
  expect(o[SHAMAN]).toEqual({ mode: 'alone', partners: [WARRIOR] });
  expect([stanceRisk({ stance: 'careful' }), stanceRisk({}), stanceRisk({ stance: 'bold' })]).toEqual([1.5, 1, .65]);
  expect(energyWorth({ energy: 'save' })).toBeGreaterThan(1);
  expect(energyWorth({})).toBe(1);
  expect(energyWorth({ energy: 'spend' })).toBeLessThan(1);
  // "No fight this turn" is for a bot with an objective of its own: one that comes with the player fights where he fights.
  expect(preparing({ mode: 'alone', partners: [WARRIOR], target: PREPARE })).toBe(true);
  expect(preparing({ mode: 'lead', partners: [WARRIOR], target: PREPARE })).toBe(true);
  expect(preparing({ mode: 'follow', partners: [WARRIOR], target: PREPARE })).toBe(false);
  expect(preparing({ mode: 'alone', partners: [WARRIOR] })).toBe(false);
 });

 it('is kept with the plan; "no fight this turn" holds for the turn it was agreed in and a named objective holds on', () => {
  const kept = { modes: {}, ask: true, tactics: { [MAGE]: { stance: 'careful' as const }, [SHAMAN]: { energy: 'spend' as const } }, targets: { [MAGE]: { key: PREPARE, turn: '1:4:horde' }, [SHAMAN]: { key: 'quest@region', turn: '1:4:horde' } } };
  expect(agreedTactics(kept, '1:4:horde')).toEqual({ [MAGE]: { stance: 'careful', target: PREPARE }, [SHAMAN]: { energy: 'spend', target: 'quest@region' } });
  expect(agreedTactics(kept, '1:5:horde')).toEqual({ [MAGE]: { stance: 'careful' }, [SHAMAN]: { energy: 'spend', target: 'quest@region' } });
  // What another version stored and this one does not know is dropped, not obeyed.
  localStorage.setItem('lordaeron-party-plan-v1', JSON.stringify({ modes: {}, ask: true, tactics: { [MAGE]: { stance: 'reckless', energy: 'save' }, [SHAMAN]: { stance: 'bold' } }, targets: { [MAGE]: { key: 7 }, [SHAMAN]: { key: 'a@b', turn: '1:2:horde' } } }));
  expect(loadPartyPlan()).toEqual({ modes: {}, ask: true, tactics: { [MAGE]: { energy: 'save' }, [SHAMAN]: { stance: 'bold' } }, targets: { [SHAMAN]: { key: 'a@b', turn: '1:2:horde' } } });
 });

 it('has words for every stance and every way of spending energy', () => {
  expect(Object.keys(STANCE_WORDS)).toEqual(['careful', 'steady', 'bold']);
  expect(Object.keys(ENERGY_WORDS)).toEqual(['save', 'normal', 'spend']);
  for (const words of [...Object.values(STANCE_WORDS), ...Object.values(ENERGY_WORDS)]) { expect(words.label).toBeTruthy(); expect(words.note.length).toBeGreaterThan(15); }
 });
});

describe('an objective named for an ally', () => {
 it('is what it goes for, though it would have chosen another', () => {
  const s = table(), own = plan(s, orders(s))!, [other] = named(s);
  expect(other.key).not.toBe(targetKey(own.objective));
  const pinned = plan(s, orders(s, { [MAGE]: { target: other.key } }))!;
  expect(pinned.pinned).toBe(true);
  expect(targetKey(pinned.objective)).toBe(other.key);
  // Left to itself it walks to its own choice; told otherwise it walks to what was named, and says so.
  const free = move(s, orders(s)), told = move(s, orders(s, { [MAGE]: { target: other.key } }));
  expect(free.command).toMatchObject({ type: 'travel', path: [own.objective.region] });
  expect(told.command).toMatchObject({ type: 'travel', path: [pinned.objective.region] });
  expect(told.reason).toMatch(/^As agreed: /);
  expect(free.reason).not.toMatch(/agreed/);
 });

 it('is forgotten once it has left the board: the ally chooses again', () => {
  const s = table(), own = plan(s, orders(s))!, gone = plan(s, orders(s, { [MAGE]: { target: 'a-quest-that-was-completed@nowhere' } }))!;
  expect(gone.pinned).toBeUndefined();
  expect(targetKey(gone.objective)).toBe(targetKey(own.objective));
 });

 it('can be named for an ally that leads, and is then where it expects the player', () => {
  const s = table(), [other] = named(s, 'lead'), led = plan(s, orders(s, { [MAGE]: { target: other.key } }, { [MAGE]: 'lead' }))!;
  expect(led.pinned).toBe(true);
  expect(targetKey(led.objective)).toBe(other.key);
  expect(led.leading).toContain(WARRIOR);
 });

 it('does not bind an ally told to come with the player: it goes where he goes', () => {
  const s = table(), [other] = named(s), followed = plan(s, orders(s, { [MAGE]: { target: other.key } }, { [MAGE]: 'follow' }))!;
  expect(followed.following).toBe(WARRIOR);
  expect(followed.pinned).toBeUndefined();
 });
});

describe('an objective named for one ally, and the other ally', () => {
 const NIGHTMARE = 'quest-horde-nightmare-zealots';
 const key = (s: State) => targetKey(createStrategy(p, view(s, BOTS), 1, [WARRIOR], {}).targets('horde').find(o => o.quest === NIGHTMARE)!);
 /** The mage has walked to the quest named for it; the shaman, counted on for it, is still in Brill or has come along. */
 function arrived(shaman: 'on the way' | 'there, spent' | 'there') {
  const s = table(), region = s.enemies.find(e => e.quest === NIGHTMARE)!.region;
  hero(s, MAGE).location = region;
  if (shaman !== 'on the way') hero(s, SHAMAN).location = region;
  if (shaman === 'there, spent') hero(s, SHAMAN).actions = 0;
  return s;
 }

 it('counts on the other, who comes along: the fight is taken by the party the council named', () => {
  const s = table(), o = orders(s, { [MAGE]: { target: key(s) } }), mine = plan(s, o)!, theirs = plan(s, o, SHAMAN)!;
  expect(mine).toMatchObject({ pinned: true, party: [MAGE, SHAMAN] });
  expect(mine.called).toBeUndefined();
  expect(theirs).toMatchObject({ pinned: true, called: MAGE, party: [MAGE, SHAMAN] });
  expect(targetKey(theirs.objective)).toBe(key(s));
  // The shaman walks there too, and the council says whose agreement that is.
  const walked = move(s, o, SHAMAN);
  expect(walked.command).toMatchObject({ type: 'travel', path: [mine.objective.region] });
  expect(walked.reason).toMatch(/^As agreed: /);
  const lines = said(s, o), alone = (who: string) => lines.find(c => c.hero === who)!.proposals.find(v => v.mode === 'alone')!.text;
  expect(alone(MAGE)).toBe('Quest “Nightmare Zealots” in Nightmare Vale · with Zowka · 1 Travel away · low risk');
  expect(alone(SHAMAN)).toBe('Quest “Nightmare Zealots” in Nightmare Vale · with Sofeea, as agreed for Sofeea · 1 Travel away · low risk');
 });

 it('does not count on an ally with an agreement of its own', () => {
  const s = table(), [a, b] = named(s);
  // Told to rest, the shaman fights for nothing: the mage plans without it.
  expect(plan(s, orders(s))!.party).toContain(SHAMAN);
  expect(plan(s, orders(s, { [SHAMAN]: { target: PREPARE } }))!.party).not.toContain(SHAMAN);
  expect(plan(s, orders(s, { [SHAMAN]: { target: PREPARE } }), SHAMAN)).toBeUndefined();
  // Each with an objective of its own: neither is called to the other's.
  const apart = orders(s, { [MAGE]: { target: a.key }, [SHAMAN]: { target: b.key } });
  expect(plan(s, apart)).toMatchObject({ pinned: true, party: [MAGE] });
  expect(plan(s, apart, SHAMAN)).toMatchObject({ pinned: true, party: [SHAMAN] });
  expect(plan(s, apart, SHAMAN)!.called).toBeUndefined();
  expect(targetKey(plan(s, apart, SHAMAN)!.objective)).toBe(b.key);
  // And what the council offers the shaman beside the mage's objective, it offers without the mage.
  const offered = said(s, orders(s, { [MAGE]: { target: a.key } })).find(c => c.hero === SHAMAN)!.targets.alone!.filter(t => !t.own && !t.prepare);
  expect(offered.length).toBeGreaterThan(0);
  for (const t of offered) expect(t.text).toMatch(/ · alone · /);
 });

 it('has the ally that got there first wait for the other, on its way or arrived with no action left', () => {
  for (const shaman of ['on the way', 'there, spent'] as const) {
   const s = arrived(shaman), o = orders(s, { [MAGE]: { target: key(s) } });
   expect(plan(s, o)).toMatchObject({ pinned: true, party: [MAGE, SHAMAN] });
   const alone = legalActions(p, s).filter(c => c.type === 'challenge' && c.hero === MAGE && !c.allies.length && s.enemies.some(e => e.id === c.target));
   expect(alone.length).toBeGreaterThan(0);
   expect(decide(p, view(s, BOTS), alone, 'balanced', options(o))!.reason).toBe('Waiting for Zowka: this fight was agreed together.');
   expect(move(s, o).command.type).not.toBe('challenge');
   const pass = legalActions(p, s).filter(c => c.type === 'travel' && c.hero === MAGE && !c.path.length);
   expect(decide(p, view(s, BOTS), pass, 'balanced', options(o))!.reason).toBe('Waiting for Zowka: the fight for the quest “Nightmare Zealots” was agreed together.');
  }
 });

 it('fights together once both can', () => {
  const s = arrived('there'), o = orders(s, { [MAGE]: { target: key(s) } }), fought = move(s, o);
  expect(fought.command).toMatchObject({ type: 'challenge', hero: MAGE, allies: [SHAMAN] });
  expect(fought.reason).toMatch(/^As agreed, fighting for the quest “Nightmare Zealots” with 2 characters/);
  // The ally called along counts it as agreed too.
  const theirs = move(s, o, SHAMAN);
  expect(theirs.command).toMatchObject({ type: 'challenge', hero: SHAMAN, allies: [MAGE] });
  expect(theirs.reason).toMatch(/^As agreed, fighting/);
 });
});

describe('an ally told to rest and resupply', () => {
 /** The mage stands on a quest of the Horde with the shaman, bold enough to take it at once. */
 function onQuest() {
  const s = modest(table()), q = s.enemies.find(e => e.faction === 'horde' && e.quest === 'quest-horde-nightmare-zealots')!;
  for (const id of [MAGE, SHAMAN]) hero(s, id).location = q.region;
  return s;
 }

 it('takes no fight this turn, though it stands where it would start one', () => {
  const s = onQuest();
  expect(move(s, orders(s, { [MAGE]: { stance: 'bold' } })).command.type).toBe('challenge');
  const resting = orders(s, { [MAGE]: { stance: 'bold', target: PREPARE } });
  expect(plan(s, resting)).toBeUndefined();
  expect(move(s, resting).command.type).not.toBe('challenge');
  // Asked about the fight alone, it says what was agreed.
  const challenge = legalActions(p, s).filter(c => c.type === 'challenge' && c.hero === MAGE);
  expect(decide(p, view(s, BOTS), challenge, 'balanced', options(resting))!.reason).toMatch(/^As agreed, Sofeea takes no fight this turn/);
 });

 it('goes to the nearest friendly town when it is not in one, and uses the town when it is', () => {
  const away = onQuest(), resting = orders(away, { [MAGE]: { target: PREPARE } });
  const travel = legalActions(p, away).filter(c => c.type === 'travel' && c.hero === MAGE), walked = decide(p, view(away, BOTS), travel, 'balanced', options(resting))!;
  expect(walked.reason).toMatch(/^As agreed, no fight this turn: going to town to rest, train and shop/);
  // The town it walks to is one of its own faction's: from here North Tide’s Hollow, which is nearer than Brill.
  expect(walked.command.type === 'travel' && p.regions.find(r => r.id === (walked.command as { path: string[] }).path.at(-1))!.town).toBe('horde');
  expect(walked.command.type === 'travel' && walked.command.path.at(-1)).toBe('north-tide');
  const home = table(); hero(home, MAGE).gold = 4;
  const there = move(home, orders(home, { [MAGE]: { target: PREPARE } }));
  expect(there.command.type).toBe('town');
  expect(there.reason).toMatch(/^As agreed, no fight this turn/);
 });

 it('rests sooner than it otherwise would', () => {
  const s = table(); hero(s, MAGE).health = 1;
  const rests = legalActions(p, s).filter(c => c.type === 'rest' && c.hero === MAGE), score = (o: Orders) => decide(p, view(s, BOTS), rests, 'balanced', options(o))!;
  const usual = score(orders(s)), agreed = score(orders(s, { [MAGE]: { target: PREPARE } }));
  expect(agreed.score).toBeGreaterThan(usual.score);
  expect(agreed.reason).toMatch(/as agreed: no fight this turn/);
 });
});

describe('an ally’s stance', () => {
 it('decides which fights it takes: a bold ally starts one that a careful one declines', () => {
  const s = modest(table()), q = s.enemies.find(e => e.faction === 'horde' && e.quest === 'quest-horde-nightmare-zealots')!;
  for (const id of [MAGE, SHAMAN]) hero(s, id).location = q.region;
  const fight = legalActions(p, s).filter(c => c.type === 'challenge' && c.hero === MAGE), worth = (stance?: Tactics['stance']) => decide(p, view(s, BOTS), fight, 'balanced', options(orders(s, { [MAGE]: { stance } })))!.score;
  expect(worth('bold')).toBeGreaterThan(worth());
  expect(worth()).toBeGreaterThan(worth('careful'));
  expect(move(s, orders(s, { [MAGE]: { stance: 'bold' } })).command.type).toBe('challenge');
  expect(move(s, orders(s, { [MAGE]: { stance: 'careful' } })).command.type).not.toBe('challenge');
 });

 it('decides how much lost health weighs: a careful ally values a rest more than a bold one', () => {
  const s = table(); hero(s, MAGE).health = 1;
  const rests = legalActions(p, s).filter(c => c.type === 'rest' && c.hero === MAGE), worth = (stance?: Tactics['stance']) => decide(p, view(s, BOTS), rests, 'balanced', options(orders(s, { [MAGE]: { stance } })))!.score;
  expect(worth('careful')).toBeGreaterThan(worth());
  expect(worth()).toBeGreaterThan(worth('bold'));
 });

 it('is that ally’s alone: the other ally weighs the same fight as before', () => {
  const s = table(), q = s.enemies.find(e => e.faction === 'horde' && e.quest === 'quest-horde-nightmare-zealots')!;
  for (const id of [MAGE, SHAMAN]) hero(s, id).location = q.region;
  const fight = legalActions(p, s).filter(c => c.type === 'challenge' && c.hero === SHAMAN), worth = (o: Orders) => decide(p, view(s, BOTS), fight, 'balanced', options(o))!.score;
  expect(worth(orders(s, { [MAGE]: { stance: 'careful' } }))).toBe(worth(orders(s)));
 });
});

describe('how an ally spends energy in a fight', () => {
 /** The mage alone against a creature, about to roll, with one power that costs energy and adds a die. */
 function fight(creature: string, power = 'mage-fireball') {
  const s = createGame(p, DEFAULT_SETUP), h = hero(s, MAGE), def = p.characters.find(c => c.id === MAGE)!;
  h.level = 3; Object.assign(h, capacity(p, h)); h.learned = [power];
  h.slots[h.slots.findIndex((slot, i) => def.slots[i].types.includes(card(p, power).type) && !slot.card)].card = power;
  s.enemies = [{ id: 'enemy', creature, color: 'green', region: 'brill' }];
  beginBattle(s, 'pve', [MAGE], ['enemy'], 'horde', 'brill'); chooseAttacker(p, s, MAGE); settleAutomatic(p, s);
  return s;
 }
 const choice = (s: State, energy?: Tactics['energy']) => decide(p, view(s, BOTS), legalActions(p, s), 'balanced', options(orders(s, { [MAGE]: { energy } })))!;

 it('saves it: a power that adds little is left unplayed, where the ally would otherwise pay for it', () => {
  const s = fight('crusader');
  expect(s.battle!.stage).toBe('pool');
  expect(choice(s).command).toMatchObject({ type: 'ability', card: 'mage-fireball' });
  expect(choice(s, 'spend').command).toMatchObject({ type: 'ability', card: 'mage-fireball' });
  expect(choice(s, 'save').command.type).toBe('roll');
 });

 it('still pays where the power clearly turns the round', () => {
  const s = fight('murloc');
  expect(choice(s, 'save').command).toMatchObject({ type: 'ability', card: 'mage-fireball' });
 });

 it('counts the same power for more the more freely energy is spent', () => {
  const s = fight('gnoll'), worth = (energy?: Tactics['energy']) => choice(s, energy).score;
  expect(choice(s, 'save').command).toMatchObject({ type: 'ability', card: 'mage-fireball' });
  expect(worth('spend')).toBeGreaterThan(worth());
  expect(worth()).toBeGreaterThan(worth('save'));
 });
});

describe('the council’s objectives', () => {
 it('offers, for an ally that goes its own way or leads: its own choice, the best fights within reach, and no fight at all', () => {
  const s = table(), lines = said(s);
  for (const c of lines) for (const mode of ['alone', 'lead'] as const) {
   const list = c.targets[mode]!;
   expect(list[0]).toMatchObject({ key: '', own: true, text: c.proposals.find(v => v.mode === mode)!.text });
   expect(list.at(-1)).toMatchObject({ key: PREPARE, prepare: true });
   expect(list.at(-1)!.text).toMatch(/^Takes no fight this turn: rests, trains and shops in Brill \(already there\)\.$/);
   const fights = list.slice(1, -1);
   expect(fights.length).toBeGreaterThan(0);
   expect(fights.length).toBeLessThanOrEqual(TARGET_CHOICES);
   // Each is a quest or a boss that stands on the board, and none repeats the ally's own choice.
   const onBoard = createStrategy(p, view(s, BOTS), 1, [WARRIOR], orders(s)).targets('horde').map(targetKey);
   for (const t of fights) { expect(onBoard).toContain(t.key); expect(t.text).toMatch(/^Quest “|^[A-Z]/); expect(t.region).toBeTruthy(); }
   expect(new Set(list.map(t => t.key)).size).toBe(list.length);
  }
  // An ally that comes with the player has no objective of its own to name.
  expect(lines[0].targets.follow).toBeUndefined();
 });

 it('says under the agreement in force what the ally does with the objective named', () => {
  const s = table(), [other] = named(s), told = said(s, orders(s, { [MAGE]: { target: other.key } })).find(c => c.hero === MAGE)!;
  expect(told.proposals.find(v => v.mode === 'alone')!.text).toBe(other.text);
  // Its own choice is still on offer, as what it would do if nothing were named.
  expect(told.targets.alone![0].text).toBe(said(s).find(c => c.hero === MAGE)!.proposals.find(v => v.mode === 'alone')!.text);
  // The other agreements are not bound by it.
  expect(told.proposals.find(v => v.mode === 'follow')!.text).toMatch(/^Joins Grumbaz/);
  const resting = said(s, orders(s, { [MAGE]: { target: PREPARE } })).find(c => c.hero === MAGE)!;
  expect(resting.proposals.find(v => v.mode === 'alone')!.text).toMatch(/^Takes no fight this turn/);
 });

 it('counts an ally’s stance in: what a careful ally is offered is weighed by its own caution', () => {
  const s = table(), lines = (stance: Tactics['stance']) => said(s, orders(s, { [MAGE]: { stance } })).find(c => c.hero === MAGE)!.proposals.find(v => v.mode === 'alone')!;
  expect(lines('bold').score).toBeGreaterThan(lines('careful').score);
 });
});

describe('the council’s dialog', () => {
 const s = table(), v = view(s, [WARRIOR]);
 const show = (o: Orders, extra: Partial<Parameters<typeof PartyPlan>[0]> = {}) => {
  const handlers = { onChoose: vi.fn(), onTarget: vi.fn(), onTactics: vi.fn(), onLook: vi.fn(), onAsk: vi.fn(), onPlay: vi.fn() };
  render(<PartyPlan state={v} orders={o} counsel={said(s, o)} ask holding={false} {...handlers} {...extra} />);
  return handlers;
 };
 const section = (name: string) => screen.getByRole('radiogroup', { name: `Objective for ${name}` }).closest('details')!;

 it('lists under each ally the objectives that can be named, and names one when it is chosen', () => {
  const o = orders(s), { onTarget, onLook } = show(o), list = said(s, o).find(c => c.hero === MAGE)!.targets.alone!;
  const group = screen.getByRole('radiogroup', { name: 'Objective for Sofeea' }), rows = within(group).getAllByRole('radio');
  expect(rows).toHaveLength(list.length);
  expect(rows[0].textContent).toContain('Sofeea’s choice');
  expect(rows.at(-1)!.textContent).toContain('Rest and resupply');
  expect(rows.map(r => r.getAttribute('aria-checked'))).toEqual(['true', ...list.slice(1).map(() => 'false')]);
  // While everything is the ally's own choice the section is closed, and its heading says what holds.
  expect(section('Sofeea').open).toBe(false);
  expect(section('Sofeea').querySelector('summary')!.textContent).toBe('Objective and tacticsSofeea’s choice · Steady · Energy: as needed');
  fireEvent.click(rows[1]); expect(onTarget).toHaveBeenLastCalledWith(MAGE, list[1].key);
  fireEvent.click(rows.at(-1)!); expect(onTarget).toHaveBeenLastCalledWith(MAGE, PREPARE);
  fireEvent.click(rows[0]); expect(onTarget).toHaveBeenLastCalledWith(MAGE, '');
  // Looking at an objective shows where it is on the map.
  fireEvent.pointerEnter(rows[1]); expect(onLook).toHaveBeenLastCalledWith({ region: list[1].region, hero: MAGE });
  fireEvent.pointerLeave(rows[1]); expect(onLook).toHaveBeenLastCalledWith();
 });

 it('shows what is agreed: the objective named, the stance and the energy, on the heading of the open section', () => {
  const [other] = named(s), o = orders(s, { [MAGE]: { target: other.key, stance: 'bold', energy: 'save' } });
  show(o);
  const rows = within(screen.getByRole('radiogroup', { name: 'Objective for Sofeea' })).getAllByRole('radio');
  expect(rows.filter(r => r.getAttribute('aria-checked') === 'true').map(r => r.querySelector('strong')!.firstChild!.textContent)).toEqual([other.text.split(' · ')[0]]);
  expect(section('Sofeea').open).toBe(true);
  expect(section('Sofeea').querySelector('summary')!.textContent).toBe(`Objective and tactics${other.text.split(' · ')[0]} · Bold · Energy: save`);
  expect(within(screen.getByRole('radiogroup', { name: 'Risk for Sofeea' })).getByRole('radio', { name: 'Bold' }).getAttribute('aria-checked')).toBe('true');
  expect(within(screen.getByRole('radiogroup', { name: 'Energy for Sofeea' })).getByRole('radio', { name: 'Save' }).getAttribute('aria-checked')).toBe('true');
  expect(section('Sofeea').textContent).toContain('Bold: Sofeea takes a fight at worse odds and rests less. In a fight Sofeea pays for a power only where it clearly turns the round.');
  // The other ally is as it was.
  expect(section('Zowka').open).toBe(false);
 });

 it('hands on the stance and the energy chosen, one ally at a time', () => {
  const { onTactics } = show(orders(s));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Risk for Zowka' })).getByRole('radio', { name: 'Careful' }));
  expect(onTactics).toHaveBeenLastCalledWith(SHAMAN, { stance: 'careful' });
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Energy for Sofeea' })).getByRole('radio', { name: 'Spend freely' }));
  expect(onTactics).toHaveBeenLastCalledWith(MAGE, { energy: 'spend' });
 });

 it('has no objective to name for an ally that comes with the player, and still its stance and energy', () => {
  show(orders(s, {}, { [MAGE]: 'follow' }));
  expect(screen.queryByRole('radiogroup', { name: 'Objective for Sofeea' })).toBeNull();
  expect(screen.getByText(/Sofeea goes where your character goes and fights what he fights: the objective is yours to choose by moving\./)).toBeTruthy();
  expect(screen.getByRole('radiogroup', { name: 'Risk for Sofeea' })).toBeTruthy();
  expect(screen.getByRole('radiogroup', { name: 'Energy for Sofeea' })).toBeTruthy();
  expect(screen.getByRole('radiogroup', { name: 'Objective for Zowka' })).toBeTruthy();
 });

 it('no longer shows as named an objective that has left the board', () => {
  show(orders(s, { [MAGE]: { target: 'a-quest-that-was-completed@nowhere' } }));
  const rows = within(screen.getByRole('radiogroup', { name: 'Objective for Sofeea' })).getAllByRole('radio');
  expect(rows[0].getAttribute('aria-checked')).toBe('true');
  expect(rows.slice(1).every(r => r.getAttribute('aria-checked') === 'false')).toBe(true);
 });
});

describe('at the table', () => {
 const real = async (v: Parameters<typeof counsel>[1], heroes: string[], difficulty: Parameters<typeof counsel>[3], o: Parameters<typeof counsel>[4]) => counsel(p, v, heroes, difficulty, o);
 const seat = (plan: object = { modes: {}, ask: true }) => {
  localStorage.setItem('lordaeron-base-save-v7', JSON.stringify({ ...newSession(p, DEFAULT_SETUP), commands: [] as Command[] }));
  localStorage.setItem('lordaeron-base-bots-v3', JSON.stringify(BOTS));
  localStorage.setItem('lordaeron-pace-v1', 'off'); localStorage.setItem('lordaeron-bots-auto-v1', 'on');
  localStorage.setItem('lordaeron-party-plan-v1', JSON.stringify(plan));
 };
 const open = async () => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); await act(async () => { render(<Campaign />); }); };
 const wait = async (ms: number) => { for (let t = 0; t < ms; t += 100) await act(async () => { await vi.advanceTimersByTimeAsync(100); }); };
 const council = () => screen.queryByRole('dialog', { name: 'Party plan' });
 const stored = () => JSON.parse(localStorage.getItem('lordaeron-party-plan-v1')!);

 it('what is agreed for an ally is kept, and told to the council and to the planner', async () => {
  seat(); planner.counsel.mockImplementation(real); planner.plan.mockResolvedValue(undefined);
  await open(); await wait(300);
  const rows = () => within(within(council()!).getByRole('radiogroup', { name: 'Objective for Sofeea' })).getAllByRole('radio');
  const key = createStrategy(p, view(createGame(p, DEFAULT_SETUP), BOTS), 1, [WARRIOR], {}).targets('horde').map(targetKey);
  fireEvent.click(rows()[1]); await wait(200);
  fireEvent.click(within(within(council()!).getByRole('radiogroup', { name: 'Risk for Sofeea' })).getByRole('radio', { name: 'Bold' }));
  fireEvent.click(within(within(council()!).getByRole('radiogroup', { name: 'Energy for Sofeea' })).getByRole('radio', { name: 'Save' }));
  await wait(200);
  const kept = stored();
  expect(kept.tactics).toEqual({ [MAGE]: { stance: 'bold', energy: 'save' } });
  expect(key).toContain(kept.targets[MAGE].key);
  expect(kept.targets[MAGE].turn).toBe('1:1:horde');
  // The council is asked again with it, so that its lines say what the ally now does.
  expect(planner.counsel.mock.calls.at(-1)![3]).toMatchObject({ orders: { [MAGE]: { mode: 'alone', target: kept.targets[MAGE].key, stance: 'bold', energy: 'save' } } });
  expect(rows()[1].getAttribute('aria-checked')).toBe('true');
  fireEvent.click(within(council()!).getByRole('button', { name: /Allies first/ }));
  await wait(1500);
  expect(planner.plan).toHaveBeenCalled();
  expect(planner.plan.mock.calls.at(-1)![3]).toMatchObject({ orders: { [MAGE]: { mode: 'alone', target: kept.targets[MAGE].key, stance: 'bold', energy: 'save' }, [SHAMAN]: { mode: 'alone' } } });
  expect(planner.plan.mock.calls.at(-1)![3].orders[SHAMAN]).toEqual({ mode: 'alone', partners: [WARRIOR] });
 });

 it('a new agreement about who goes with whom drops the objective named under the old one, and keeps how the ally fights', async () => {
  seat(); planner.counsel.mockImplementation(real); planner.plan.mockResolvedValue(undefined);
  await open(); await wait(300);
  fireEvent.click(within(within(council()!).getByRole('radiogroup', { name: 'Objective for Sofeea' })).getAllByRole('radio')[1]);
  fireEvent.click(within(within(council()!).getByRole('radiogroup', { name: 'Risk for Sofeea' })).getByRole('radio', { name: 'Careful' }));
  await wait(200);
  expect(stored().targets[MAGE]).toBeTruthy();
  fireEvent.click(within(within(council()!).getByRole('radiogroup', { name: /Plan for Sofeea/ })).getByRole('radio', { name: /Lead, I follow/ }));
  await wait(200);
  expect(stored()).toMatchObject({ modes: { [MAGE]: 'lead' }, tactics: { [MAGE]: { stance: 'careful' } }, targets: {} });
 });

 it('"no fight this turn" agreed in an earlier turn is not passed on', async () => {
  seat({ modes: {}, ask: true, tactics: {}, targets: { [MAGE]: { key: PREPARE, turn: '1:0:horde' } } });
  planner.counsel.mockImplementation(real); planner.plan.mockResolvedValue(undefined);
  await open(); await wait(300);
  expect(planner.counsel.mock.calls.at(-1)![3].orders[MAGE]).toEqual({ mode: 'alone', partners: [WARRIOR] });
  expect(within(within(council()!).getByRole('radiogroup', { name: 'Objective for Sofeea' })).getAllByRole('radio')[0].getAttribute('aria-checked')).toBe('true');
 });
});
