// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { counsel } from '../src/ai/council';
import { BOUNTY, partyOrders, postOf, targetKey, warPost, type Orders, type Tactics } from '../src/ai/orders';
import { decide } from '../src/ai/planner';
import { createStrategy, objectives } from '../src/ai/strategy';
import PartyPlan from '../src/campaign/PartyPlan';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { capacity, character, faction, hero } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { State, War } from '../src/rules/model';
import { view } from '../src/rules/view';

/**
 * Wars, bounties and what a party does together (24 Nov 2026). The report: "One member stands on the War, the other comes by
 * the flight path to the War with one action and goes back where it came from with the other, and the one standing on the War
 * passes turn after turn. Fix the War and the cooperation of bots with bots and of the player with a bot: when there is a War
 * the player should be able to tell the bot 'we do this now'; if the opponent has a bounty, an option opens for that."
 */
beforeEach(() => { HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); }; HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); }; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const WAR: War = { id: 'event-25', regions: ['balnir', 'corrahn'], reward: { xp: 2, gold: 5, items: [] }, weakReward: { xp: 4, gold: 5, items: [] }, perHero: true };
const [WARRIOR, MAGE, SHAMAN] = DEFAULT_SETUP.roster, BOTS = DEFAULT_SETUP.roster.filter(id => id !== WARRIOR);
const everyone = (s: State) => view(s, s.heroes.map(h => h.id));
const horde = (s: State) => s.heroes.filter(h => faction(p, h.id) === 'horde');
const first = (id: string) => character(p, id).name.split(' ')[0];
/** The Domination War is on; nothing else stands on the board. */
function atWar(arrange: (s: State) => void = () => {}) { const s = createGame(p, DEFAULT_SETUP); s.wars = [structuredClone(WAR)]; s.enemies = []; arrange(s); return s; }
/** The same table with the warrior a player's and the other two his bots, as the council sees it. */
const orders = (s: State, tactics: Partial<Record<string, Tactics>> = {}, modes: Parameters<typeof partyOrders>[3] = {}) => partyOrders(p, s.heroes, BOTS, modes, tactics);
const said = (s: State, o: Orders) => counsel(p, view(s, BOTS), [MAGE, SHAMAN], 'balanced', { independent: [WARRIOR], orders: o });
const plan = (s: State, o: Orders, who: string) => createStrategy(p, view(s, BOTS), 1, [WARRIOR], o).plan(hero(s, who));
const move = (s: State, o: Orders, who: string) => decide(p, view(s, BOTS), legalActions(p, s).filter(c => 'hero' in c && c.hero === who), 'balanced', { independent: [WARRIOR], orders: o })!;
/** A Bounty is out: one character of each faction is marked. */
function bounty(s: State, ours: string, theirs: string) { s.world = [{ id: p.events.find(e => e.script === 'bounty')!.id, tokens: [ours, theirs], attempts: [], gold: 0, items: [], trophies: { horde: [], alliance: [] } }]; return s; }

describe('a War’s post, once reached', () => {
 /** The warrior holds Balnir; the shaman has just reached Corrahn’s Dagger with one action left, badly wounded. */
 const reached = () => atWar(s => { const [x, , z] = horde(s); x.location = 'balnir'; z.location = 'corrahn'; z.actions = 1; z.health = 1; });

 it('is not left to recover in town: a wounded holder rests where it stands', () => {
  const s = reached(), z = hero(s, SHAMAN);
  expect(z.health).toBeLessThan(capacity(p, z).health * .35);
  const d = decide(p, everyone(s), legalActions(p, s).filter(c => 'hero' in c && c.hero === z.id && ['travel', 'rest'].includes(c.type)))!;
  // It used to walk back to town with this action, and out to the post again next turn, for as long as the War lasted.
  expect(d.command.type).toBe('rest');
  expect(d.reason).toMatch(/^Recovering \d+ health while holding a region for The Domination War\.$/);
  for (const c of legalActions(p, s).filter(c => c.type === 'travel' && c.hero === z.id && c.path.length)) expect(decide(p, everyone(s), [c])!.score).toBeLessThan(d.score);
 });

 it('is held to the end of the turn, and the War is won when the enemy’s turn ends', () => {
  let s = reached();
  for (let i = 0; i < 400 && s.wars.length && s.phase !== 'finished'; i++) s = apply(p, s, decide(p, everyone(s), legalActions(p, s))!.command);
  expect(s.wars).toEqual([]);
  expect(s.log.some(e => e.text.startsWith('The Horde wins The Domination War'))).toBe(true);
 });

 it('leaves the retreat to town to a wounded character that holds nothing, and says so', () => {
  const s = createGame(p, DEFAULT_SETUP), h = hero(s, SHAMAN); s.enemies = []; s.quests = []; h.location = 'tirisfal-outpost'; h.health = 1;
  const d = decide(p, everyone(s), legalActions(p, s).filter(c => c.type === 'travel' && c.hero === h.id && c.path.length))!;
  expect(d.reason).toBe(`Falling back to town to recover: Zowka is at 1 of ${capacity(p, h).health} health.`);
  expect(d.command.type === 'travel' && p.regions.find(r => r.id === (d.command as { path: string[] }).path.at(-1))!.town).toBe('horde');
 });
});

describe('a War is held by two or not at all', () => {
 it('gives both holders the War, or neither: nobody stands on a post for a partner who has something better to do', () => {
  for (const level of [1, 2, 3, 4]) for (const at of [['brill', 'brill', 'brill'], ['balnir', 'brill', 'brill'], ['balnir', 'brill', 'corrahn'], ['brill', 'caer', 'north-tide']]) {
   // The whole board this time: quests and creatures compete with the War for each character.
   const s = createGame(p, DEFAULT_SETUP); s.wars = [structuredClone(WAR)]; s.enemies = s.enemies.filter(e => !WAR.regions.includes(e.region));
   horde(s).forEach((h, i) => { h.level = level; Object.assign(h, capacity(p, h)); h.location = at[i]; });
   const strategy = createStrategy(p, everyone(s), 1), plans = horde(s).map(h => strategy.plan(h)), holders = plans.filter(v => v?.objective.war);
   expect([0, 2]).toContain(holders.length);
   // Each of the two names the other, in the other region.
   if (holders.length) { const [a, b] = holders; expect(a!.objective.war!.other).toBe(b!.objective.region); expect(b!.objective.war!.partner).toBe(a!.party[0]); }
  }
 });

 it('is dropped by the one on its post when the other is better off elsewhere', () => {
  // The warrior stands on Balnir. A quest worth far more than the War stands where the other two are: they stay for it.
  const s = createGame(p, DEFAULT_SETUP); s.wars = [structuredClone(WAR)]; const quest = s.enemies.find(e => e.faction === 'horde' && e.color === 'green')!;
  s.enemies = [{ ...quest, region: 'north-tide' }];
  const [x, y, z] = horde(s); for (const h of [x, y, z]) { h.level = 3; Object.assign(h, capacity(p, h)); }
  x.location = 'balnir'; y.location = 'north-tide'; z.location = 'north-tide';
  const strategy = createStrategy(p, everyone(s), 1), free = strategy.plan(z, true)!;
  expect(free.objective.quest).toBeTruthy();
  const plans = horde(s).map(h => strategy.plan(h));
  // Whatever each decides, the War has two holders or none.
  expect([0, 2]).toContain(plans.filter(v => v?.objective.war).length);
  if (!plans.some(v => v?.objective.war)) expect(decide(p, everyone(s), legalActions(p, s).filter(c => c.type === 'travel' && c.hero === x.id))!.reason).not.toMatch(/^Holding this region/);
 });
});

describe('a War’s region named for an ally', () => {
 it('is where it goes and stays, with the other ally told off for the other region', () => {
  const s = atWar(), o = orders(s, { [MAGE]: { target: warPost(WAR.id, 'corrahn') } });
  const mine = plan(s, o, MAGE)!, theirs = plan(s, o, SHAMAN)!;
  expect(mine).toMatchObject({ pinned: true, objective: { region: 'corrahn', war: { partner: SHAMAN, other: 'balnir' } } });
  // The shaman had no say in it: it takes the other region because the mage's was named.
  expect(theirs).toMatchObject({ pinned: true, called: MAGE, objective: { region: 'balnir', war: { partner: MAGE, other: 'corrahn' } } });
  // (In Brill the mage may first spend its gold; when it walks, this is where and why.)
  const d = decide(p, view(s, BOTS), legalActions(p, s).filter(c => c.type === 'travel' && c.hero === MAGE), 'balanced', { independent: [WARRIOR], orders: o })!;
  expect(d.command.type === 'travel' && d.command.path.length).toBeGreaterThan(0);
  expect(d.reason).toMatch(/^As agreed: going to hold Corrahn’s Dagger for The Domination War/);
  expect(postOf(warPost(WAR.id, 'corrahn'))).toEqual({ war: WAR.id, region: 'corrahn' });
 });

 it('can be named for both allies, one region each', () => {
  const s = atWar(), o = orders(s, { [MAGE]: { target: warPost(WAR.id, 'balnir') }, [SHAMAN]: { target: warPost(WAR.id, 'corrahn') } });
  expect(plan(s, o, MAGE)!.objective).toMatchObject({ region: 'balnir', war: { partner: SHAMAN, other: 'corrahn' } });
  expect(plan(s, o, SHAMAN)!.objective).toMatchObject({ region: 'corrahn', war: { partner: MAGE, other: 'balnir' } });
 });

 it('with one ally named and the other busy, leaves the other region to the player', () => {
  const s = atWar(), o = orders(s, { [MAGE]: { target: warPost(WAR.id, 'balnir') } }, { [SHAMAN]: 'follow' });
  // The shaman comes with the player: the one who holds Corrahn’s Dagger is the player’s own character.
  expect(plan(s, o, MAGE)!.objective.war).toEqual({ partner: WARRIOR, other: 'corrahn' });
  expect(said(s, o).find(c => c.hero === MAGE)!.proposals.find(v => v.mode === 'alone')!.text).toBe('Holds Balnir Farmstead for The Domination War (1 Travel away), with Grumbaz in Corrahn’s Dagger');
 });

 it('is forgotten when the War is over: the ally chooses for itself again', () => {
  const s = atWar(), o = orders(s, { [MAGE]: { target: warPost(WAR.id, 'corrahn') } }); s.wars = [];
  expect(plan(s, o, MAGE)?.objective.war).toBeUndefined();
  expect(plan(s, o, MAGE)?.pinned).toBeUndefined();
 });
});

describe('a bounty on an opposing character', () => {
 /** The Alliance's paladin carries the bounty and stands alone in Tarren Mill; the Horde's marked character is the mage. */
 function hunted() { const s = createGame(p, DEFAULT_SETUP), foe = s.heroes.find(h => faction(p, h.id) === 'alliance')!; s.enemies = []; foe.location = 'tarren'; for (const h of horde(s)) { h.level = 3; Object.assign(h, capacity(p, h)); h.gold = 0; } return { s: bounty(s, MAGE, foe.id), foe }; }

 it('is something a faction can go for: the opposing marked character, wherever he stands', () => {
  const { s, foe } = hunted(), goals = objectives(p, everyone(s), 'horde').filter(o => o.bounty);
  expect(goals).toHaveLength(1);
  expect(goals[0]).toMatchObject({ id: `${BOUNTY}${foe.id}`, bounty: foe.id, region: 'tarren', label: `the bounty on ${first(foe.id)}`, pvp: [foe.id] });
  // It is named by the character alone: he moves, and the agreement holds.
  expect(targetKey(goals[0])).toBe(`${BOUNTY}${foe.id}`);
  foe.location = 'southshore';
  expect(targetKey(objectives(p, everyone(s), 'horde').find(o => o.bounty)!)).toBe(`${BOUNTY}${foe.id}`);
  // The Alliance sees the bounty on the Horde's character, not on its own.
  expect(objectives(p, everyone(s), 'alliance').filter(o => o.bounty).map(o => o.bounty)).toEqual([MAGE]);
  // Without the event there is no such objective.
  s.world = [];
  expect(objectives(p, everyone(s), 'horde').some(o => o.bounty)).toBe(false);
 });

 it('pays every character of the faction, whoever fights', () => {
  const { s } = hunted(), strategy = createStrategy(p, everyone(s), 1), o = strategy.targets('horde').find(v => v.bounty)!;
  // Three characters below level 5 gain 3 XP each, whether one of them fights or all three.
  expect(strategy.rewardValue(o, [hero(s, WARRIOR)])).toBeCloseTo(5 + 9 * 2.8, 5);
  expect(strategy.rewardValue(o, horde(s))).toBe(strategy.rewardValue(o, [hero(s, WARRIOR)]));
 });

 it('is weighed as such when the opposing party stands in the same region', () => {
  const { s, foe } = hunted(); for (const h of horde(s)) h.location = foe.location;
  const fight = legalActions(p, s).filter(c => c.type === 'challenge' && c.target === 'pvp' && c.hero === WARRIOR && c.allies.length === 2), d = decide(p, everyone(s), fight)!;
  expect(d.reason).toMatch(/^Fighting the bounty on Brandon with 3 characters/);
  // Without the bounty the same fight pays nothing: it is worth far less.
  const plain = structuredClone(s); plain.world = [];
  expect(d.score).toBeGreaterThan(decide(p, everyone(plain), fight)!.score + 15);
 });

 it('named for an ally, is where it goes, turn after turn', () => {
  const { s, foe } = hunted(), o = orders(s, { [MAGE]: { target: `${BOUNTY}${foe.id}` }, [SHAMAN]: { target: `${BOUNTY}${foe.id}` } });
  const mine = plan(s, o, MAGE)!;
  expect(mine).toMatchObject({ pinned: true, objective: { bounty: foe.id, region: 'tarren' } });
  expect(move(s, o, SHAMAN).reason).toMatch(/^As agreed: heading for the bounty on Brandon in Tarren Mill/);
  // He has moved: the same agreement leads to where he is now.
  foe.location = 'durnholde';
  expect(plan(s, o, MAGE)!.objective).toMatchObject({ bounty: foe.id, region: 'durnholde' });
 });
});

describe('what the council offers beside the quests', () => {
 const offered = (s: State, o = orders(s), who = MAGE) => said(s, o).find(c => c.hero === who)!.targets.alone!;

 it('offers both regions of a War, with how far each is', () => {
  const s = atWar(), wars = offered(s).filter(t => t.table === 'war');
  expect(wars.map(t => t.key)).toEqual([warPost(WAR.id, 'balnir'), warPost(WAR.id, 'corrahn')]);
  expect(wars.map(t => t.travel)).toEqual([1, 2]);
  expect(wars[0].text).toBe('Holds Balnir Farmstead for The Domination War (1 Travel away), with Zowka in Corrahn’s Dagger');
  expect(wars.every(t => !t.warning)).toBe(true);
  // They come right after the ally's own choice, before the quests.
  expect(offered(s)[0].own).toBe(true);
  expect(offered(s)[1].table).toBe('war');
 });

 it('says when blue creatures stand in a War’s region that the ally cannot clear', () => {
  // The board as it is dealt: blue creatures stand in both regions of the Domination War.
  const s = createGame(p, DEFAULT_SETUP); s.wars = [structuredClone(WAR)];
  const wars = offered(s).filter(t => t.table === 'war');
  expect(wars).toHaveLength(2);
  expect(wars[0].warning).toBe('Blue creatures stand in Balnir Farmstead: Sofeea alone would likely lose to them, and will not walk in.');
 });

 it('offers the bounty, and the nearest of Kazzak’s tokens', () => {
  const s = createGame(p, { ...DEFAULT_SETUP, overlord: 'kazzak' }), foe = s.heroes.find(h => faction(p, h.id) === 'alliance')!;
  s.enemies = []; foe.location = 'tarren'; for (const h of horde(s)) { h.level = 3; Object.assign(h, capacity(p, h)); } bounty(s, MAGE, foe.id);
  const list = offered(s), hunt = list.find(t => t.table === 'bounty')!, tokens = list.filter(t => t.table === 'token');
  expect(hunt.key).toBe(`${BOUNTY}${foe.id}`);
  expect(hunt.text).toMatch(/^The bounty on Brandon in Tarren Mill · /);
  expect(hunt.risk).toBeTruthy();
  // Five tokens lie on the board; the two nearest are offered, each a walk and a look.
  expect(tokens).toHaveLength(2);
  expect(tokens[0].travel!).toBeLessThanOrEqual(tokens[1].travel!);
  for (const t of tokens) expect(t.text).toMatch(/^A clue to Kazzak in .+ · alone · \d Travel away$/);
  // Named, it is what the ally does.
  const o = orders(s, { [MAGE]: { target: tokens[1].key } });
  expect(said(s, o).find(c => c.hero === MAGE)!.proposals.find(v => v.mode === 'alone')!.text).toBe(tokens[1].text);
 });

 it('offers nothing of the kind when the table has put nothing up', () => {
  const s = createGame(p, DEFAULT_SETUP);
  expect(offered(s).some(t => t.table)).toBe(false);
 });
});

describe('the council’s dialog: on the table now', () => {
 const show = (s: State, o: Orders) => {
  const handlers = { onChoose: vi.fn(), onTarget: vi.fn(), onTactics: vi.fn(), onLook: vi.fn(), onAsk: vi.fn(), onPlay: vi.fn() };
  render(<PartyPlan state={view(s, [WARRIOR])} orders={o} counsel={said(s, o)} ask holding={false} {...handlers} />);
  return handlers;
 };
 const banner = () => screen.queryByRole('region', { name: 'On the table now' });

 it('is not there when nothing is', () => {
  const s = createGame(p, DEFAULT_SETUP); show(s, orders(s));
  expect(banner()).toBeNull();
 });

 it('puts a War at the head of the council, with who would hold what, and names it for both allies at one click', () => {
  const s = atWar(), { onTarget, onChoose } = show(s, orders(s)), row = within(banner()!).getByRole('listitem');
  expect(row.textContent).toContain('The Domination War');
  expect(row.textContent).toContain('Hold Balnir Farmstead and Corrahn’s Dagger until the Alliance’s turn ends: 2 XP and 5 gold for each of your characters (4 XP while your faction is the weaker).');
  // Both stand in Brill: one Travel to Balnir, two to Corrahn's Dagger, whoever takes which.
  expect(row.textContent).toMatch(/Together: (Sofeea holds Balnir Farmstead and Zowka holds Corrahn’s Dagger|Zowka holds Balnir Farmstead and Sofeea holds Corrahn’s Dagger)\./);
  fireEvent.click(within(row).getByRole('button', { name: 'Hold it together' }));
  expect(onTarget).toHaveBeenCalledTimes(2);
  expect(onTarget.mock.calls.map(c => c[1]).sort()).toEqual([warPost(WAR.id, 'balnir'), warPost(WAR.id, 'corrahn')]);
  expect(onTarget.mock.calls.map(c => c[0]).sort()).toEqual([MAGE, SHAMAN].sort());
  // Both already go their own way: who goes with whom is left as it is.
  expect(onChoose).not.toHaveBeenCalled();
 });

 it('shows the agreement once it is made', () => {
  const s = atWar(), o = orders(s, { [MAGE]: { target: warPost(WAR.id, 'balnir') }, [SHAMAN]: { target: warPost(WAR.id, 'corrahn') } });
  show(s, o);
  const row = within(banner()!).getByRole('listitem');
  expect(row.textContent).toContain('Agreed: Sofeea holds Balnir Farmstead and Zowka holds Corrahn’s Dagger.');
  expect((within(row).getByRole('button', { name: 'Agreed' }) as HTMLButtonElement).disabled).toBe(true);
  // Under each ally the region named is the objective chosen.
  const group = screen.getByRole('radiogroup', { name: 'Objective for Sofeea' }), chosen = within(group).getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true');
  expect(chosen).toHaveLength(1);
  expect(chosen[0].textContent).toContain('Hold Balnir Farmstead');
  expect(chosen[0].textContent).toContain('War');
 });

 it('with one ally free, sends it to its nearer region and leaves the other to the player', () => {
  const s = atWar(), o = orders(s, {}, { [SHAMAN]: 'follow' }), { onTarget, onChoose } = show(s, o), row = within(banner()!).getByRole('listitem');
  // Both allies are still offered a region: the one that follows is told to go its own way first.
  fireEvent.click(within(row).getByRole('button', { name: 'Hold it together' }));
  expect(onChoose).toHaveBeenCalledWith([SHAMAN], 'alone');
  expect(onTarget).toHaveBeenCalledTimes(2);
  cleanup();
  // A lone ally beside the player: the other region is his.
  const solo = atWar(), lone = partyOrders(p, solo.heroes, [MAGE, ...solo.heroes.filter(h => faction(p, h.id) === 'alliance').map(h => h.id)], {});
  const handlers = { onChoose: vi.fn(), onTarget: vi.fn(), onTactics: vi.fn(), onLook: vi.fn(), onAsk: vi.fn(), onPlay: vi.fn() };
  render(<PartyPlan state={view(solo, [WARRIOR, SHAMAN])} orders={lone} counsel={counsel(p, view(solo, [MAGE]), [MAGE], 'balanced', { independent: [WARRIOR, SHAMAN], orders: lone })} ask holding={false} {...handlers} />);
  expect(within(banner()!).getByRole('listitem').textContent).toContain('Together: Sofeea holds Balnir Farmstead · you take Corrahn’s Dagger.');
  fireEvent.click(within(banner()!).getByRole('button', { name: 'Hold it together' }));
  expect(handlers.onTarget).toHaveBeenCalledWith(MAGE, warPost(WAR.id, 'balnir'));
 });

 it('opens an option for a bounty on the opposing side, and warns of the one on the player’s', () => {
  const s = createGame(p, DEFAULT_SETUP), foe = s.heroes.find(h => faction(p, h.id) === 'alliance')!; s.enemies = []; foe.location = 'tarren';
  for (const h of horde(s)) { h.level = 3; Object.assign(h, capacity(p, h)); } bounty(s, MAGE, foe.id);
  const { onTarget } = show(s, orders(s)), row = within(banner()!).getByRole('listitem');
  expect(row.textContent).toContain('Bounty on Brandon Lightstone');
  expect(row.textContent).toContain('Defeat Brandon in PvP and every one of your characters gains 3 XP. Brandon is in Tarren Mill.');
  expect(row.textContent).toContain('The bounty on your side is on Sofeea');
  expect(row.textContent).toContain('Together: Sofeea and Zowka go after Brandon.');
  fireEvent.click(within(row).getByRole('button', { name: 'Go after him' }));
  expect(onTarget.mock.calls).toEqual([[MAGE, `${BOUNTY}${foe.id}`], [SHAMAN, `${BOUNTY}${foe.id}`]]);
 });
});
