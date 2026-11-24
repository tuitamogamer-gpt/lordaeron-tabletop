// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Campaign from '../src/Campaign';
import { buildBias, cardValue, NO_BIAS } from '../src/ai/loadout';
import { decide } from '../src/ai/planner';
import { factionView } from '../src/ai/public-state';
import { CLUE_PEAK, createStrategy, NEFARIAN_HASTE, nefarianComing, objectives, route } from '../src/ai/strategy';
import { audio } from '../src/campaign/audio';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { capacity, card, faction, hero, RULES_REVISION } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { bagSize } from '../src/rules/inventory';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { newSession } from '../src/rules/session';
import { kazzakByElimination, view } from '../src/rules/view';

/**
 * What each Overlord asks of the bots (21 Nov 2026). The request: "Against Kazzak, let them use their chances to look at a token,
 * and check that looking works every time. Against Nefarian they must level faster because of how he works. Against the Lich, the
 * best equipment they can get. And where a boss turns Attrition away, they should keep it out of their builds."
 */
const planner = vi.hoisted(() => ({ plan: vi.fn(), counsel: vi.fn(), dispose: vi.fn() }));
vi.mock('../src/ai/client', () => ({ PlannerClient: class { plan = planner.plan; counsel = planner.counsel; dispose = planner.dispose; } }));

beforeEach(() => {
 localStorage.clear(); planner.plan.mockReset(); planner.counsel.mockReset(); planner.dispose.mockReset();
 window.scrollTo = vi.fn(); HTMLElement.prototype.scrollIntoView = vi.fn();
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.spyOn(audio, 'play').mockResolvedValue(undefined); vi.spyOn(audio, 'stinger').mockImplementation(() => {}); vi.spyOn(audio, 'cue').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const game = (overlord: string) => createGame(p, { ...DEFAULT_SETUP, overlord });
const everyone = (s: State) => view(s, s.heroes.map(h => h.id));
const side = (s: State, f = 'horde') => s.heroes.filter(h => faction(p, h.id) === f);
const level = (s: State, n: number) => { for (const h of s.heroes) { h.level = n; Object.assign(h, capacity(p, h)); } return s; };
const moves = (s: State, id: string) => legalActions(p, s).filter(c => c.type === 'travel' && c.hero === id);
const named = (name: string) => p.cards.find(c => c.name === name)!.id;

describe('Lord Kazzak: what a faction knows about his tokens', () => {
 it('begins with five tokens, one of them his true position, and none known to anyone', () => {
  const s = game('kazzak');
  expect(s.kazzak!.map(t => t.region)).toEqual(['deep-elem', 'chillwind', 'dalson', 'plaguemist', 'infectis']);
  expect(s.kazzak!.filter(t => t.real)).toHaveLength(1);
  expect(everyone(s).kazzak!.every(t => t.real === undefined)).toBe(true);
  // To a bot each is a token to look at, not a fight.
  expect(objectives(p, everyone(s), 'horde').filter(o => o.clue)).toHaveLength(5);
 });

 it('lets a character standing on a token look at it at any time, on either faction’s turn, once for its faction', () => {
  let s = game('kazzak'); const [h, ally] = side(s), [a] = side(s, 'alliance'), token = s.kazzak![0];
  for (const v of [h, ally, a]) hero(s, v.id).location = token.region; s.enemies = [];
  const lookers = () => legalActions(p, s).filter(c => c.type === 'peek').map(c => c.type === 'peek' ? c.hero : '');
  // It is the Horde's turn: the Alliance's character may look as well.
  expect(s.faction).toBe('horde');
  expect(lookers().sort()).toEqual([h.id, ally.id, a.id].sort());
  s = apply(p, s, { type: 'peek', hero: h.id, region: token.region });
  expect(s.kazzak![0].known).toEqual(['horde']);
  // No action was spent, and the Horde has nothing more to look at here: its other character is not asked again.
  expect(hero(s, h.id).actions).toBe(2);
  expect(lookers()).toEqual([a.id]);
  expect(() => apply(p, s, { type: 'peek', hero: ally.id, region: token.region })).toThrow(/No unknown Kazzak token/);
  // What was seen is the Horde's alone.
  expect(view(s, [h.id]).kazzak![0].real).toBe(token.real);
  expect(view(s, [a.id]).kazzak![0].real).toBeUndefined();
  s = apply(p, s, { type: 'peek', hero: a.id, region: token.region });
  expect(lookers()).toEqual([]);
  expect(view(s, [a.id]).kazzak![0].real).toBe(token.real);
 });

 it('works out the last token: when every other one is known as false, the one left is Kazzak', () => {
  const tokens = (real: (boolean | undefined)[]) => real.map((v, i) => ({ region: `r${i}`, ...(v === undefined ? {} : { real: v }) }));
  expect(kazzakByElimination(tokens([false, false, false, false, undefined])).map(t => t.real)).toEqual([false, false, false, false, true]);
  // Two unknown: nothing follows. One already seen as real: nothing to add.
  expect(kazzakByElimination(tokens([false, false, false, undefined, undefined])).map(t => t.real)).toEqual([false, false, false, undefined, undefined]);
  expect(kazzakByElimination(tokens([false, true, undefined])).map(t => t.real)).toEqual([false, true, undefined]);
  // A false position that was challenged is gone from the board: what is left is still worked out.
  expect(kazzakByElimination(tokens([false, undefined])).map(t => t.real)).toEqual([false, true]);
 });

 it('gives a bot that knowledge for its own faction only', () => {
  const s = game('kazzak'), real = s.kazzak!.find(t => t.real)!;
  for (const t of s.kazzak!) if (!t.real) t.known = ['horde'];
  const shared = everyone(s);
  // The Horde has not looked at the last token, and knows what it is.
  expect(shared.kazzak!.find(t => t.region === real.region)!.known).toEqual([]);
  expect(factionView(shared, 'horde').kazzak!.find(t => t.region === real.region)!.real).toBe(true);
  const kazzak = objectives(p, shared, 'horde').filter(o => o.boss === 'kazzak');
  expect(kazzak).toHaveLength(1);
  expect(kazzak[0]).toMatchObject({ region: real.region, label: 'Kazzak', clue: false });
  // The Alliance has looked at nothing.
  expect(factionView(shared, 'alliance').kazzak!.every(t => t.real === undefined)).toBe(true);
  expect(objectives(p, shared, 'alliance').filter(o => o.clue)).toHaveLength(5);
 });
});

describe('Lord Kazzak: bots use their chances to look', () => {
 it('looks at once when it stands on a token', () => {
  const s = game('kazzak'), h = s.heroes[0]; h.location = s.kazzak![0].region; s.enemies = [];
  const d = decide(p, everyone(s), legalActions(p, s).filter(c => 'hero' in c && c.hero === h.id))!;
  expect(d.command).toEqual({ type: 'peek', hero: h.id, region: h.location });
 });

 it('goes to a token at any level when it has nothing better to do, each character to a different one', () => {
  const s = game('kazzak'); s.enemies = [];
  const strategy = createStrategy(p, everyone(s), 1), plans = s.heroes.map(h => strategy.plan(h)!);
  for (const plan of plans) { expect(plan.objective.clue).toBe(true); expect(plan.party).toHaveLength(1); expect(plan.score).toBeGreaterThan(0); }
  for (const f of ['horde', 'alliance']) expect(new Set(plans.filter((_, i) => faction(p, s.heroes[i].id) === f).map(v => v.objective.region)).size).toBe(3);
  // It used to be worth nothing to a character below level 3.
  expect(s.heroes.every(h => h.level === 1)).toBe(true);
  const d = decide(p, everyone(s), moves(s, s.heroes[0].id))!;
  expect(d.command).toMatchObject({ type: 'travel', path: ['north-tide', 'deep-elem'] });
  expect(d.reason).toBe('This move reaches a clue to Kazzak.');
 });

 /** One quest creature of the Horde's stands in a region of its own; everything else is off the board. */
 const errand = (region: string) => { const s = game('kazzak'), e = s.enemies.find(e => e.faction === 'horde' && e.color === 'green')!; s.enemies = [{ ...e, region }]; return s; };

 it('turns aside for a token that lies on its way, when that costs no more than one Travel action', () => {
  // Sepulcher lies past Deep Elem Mine, where a token is.
  const s = errand('sepulcher'), [h, ...others] = side(s), strategy = createStrategy(p, everyone(s), 1), plan = strategy.plan(h)!;
  expect(plan.objective).toMatchObject({ clue: true, region: 'deep-elem' });
  expect(plan.onTheWay).toBe('the quest “Nightmare Zealots”');
  // The others go straight on: one character looks, the party is not held up.
  for (const o of others) expect(strategy.plan(o)!.objective).toMatchObject({ region: 'sepulcher', quest: 'quest-horde-nightmare-zealots' });
  const d = decide(p, everyone(s), moves(s, h.id))!;
  expect(d.command).toMatchObject({ type: 'travel', path: ['north-tide', 'deep-elem'] });
  expect(d.reason).toBe('This move reaches a clue to Kazzak, on the way to the quest “Nightmare Zealots”: looking at one of his tokens costs nothing once a character stands on it.');
 });

 it('does not turn aside when the token lies the other way', () => {
  const s = errand('deathknell'), strategy = createStrategy(p, everyone(s), 1);
  for (const h of side(s)) { const plan = strategy.plan(h)!; expect(plan.objective.region).toBe('deathknell'); expect(plan.onTheWay).toBeUndefined(); }
  expect(decide(p, everyone(s), moves(s, side(s)[0].id))!.reason).toBe('This move reaches the quest “Nightmare Zealots”, to fight there with an ally.');
 });

 it('goes on to what it came for once it has looked', () => {
  let s = errand('sepulcher'); const [h] = side(s);
  s = apply(p, s, { type: 'travel', hero: h.id, path: ['north-tide', 'deep-elem'] });
  s = apply(p, s, decide(p, everyone(s), legalActions(p, s).filter(c => 'hero' in c && c.hero === h.id))!.command);
  expect(s.kazzak!.find(t => t.region === 'deep-elem')!.known).toEqual(['horde']);
  const next = createStrategy(p, everyone(s), 1).plan(hero(s, h.id))!;
  expect(next.objective.region).toBe('sepulcher');
  expect(next.onTheWay).toBeUndefined();
 });

 it('counts finding him for more the stronger the faction is, and for everything at its peak', () => {
  const worth = (n: number, known = 0) => { const s = level(game('kazzak'), n); s.kazzak!.filter(t => !t.real).slice(0, known).forEach(t => { t.known = ['horde']; }); const strategy = createStrategy(p, everyone(s), 1), clue = strategy.targets('horde').find(o => o.clue)!; return strategy.rewardValue(clue, [side(s)[0]]); };
  expect(worth(3)).toBeGreaterThan(worth(1));
  expect(worth(5)).toBeGreaterThanOrEqual(CLUE_PEAK);
  // Fewer tokens left to look at: each look is likelier to be the one.
  expect(worth(3, 3)).toBeGreaterThan(worth(3));
 });

 it('plans the fight itself as soon as it knows where he is, without having to turn the last token over', () => {
  const s = level(game('kazzak'), 5), real = s.kazzak!.find(t => t.real)!;
  for (const t of s.kazzak!) if (!t.real) t.known = ['horde'];
  s.enemies = [];
  const plan = createStrategy(p, everyone(s), 1).plan(side(s)[0])!;
  expect(plan.objective).toMatchObject({ boss: 'kazzak', region: real.region, clue: false });
  expect(plan.party).toHaveLength(3);
 });
});

describe('Lord Kazzak: the table tells the player', () => {
 const HUMAN = DEFAULT_SETUP.roster[0], BOTS = DEFAULT_SETUP.roster.slice(1);
 const seat = (commands: Command[]) => {
  localStorage.setItem('lordaeron-base-save-v7', JSON.stringify({ ...newSession(p, { ...DEFAULT_SETUP, overlord: 'kazzak', variants: { overlordOnly: false, rules: RULES_REVISION } }), commands }));
  localStorage.setItem('lordaeron-base-bots-v3', JSON.stringify(BOTS)); localStorage.setItem('lordaeron-pace-v1', 'off');
 };
 const note = () => screen.queryByRole('region', { name: 'Kazzak’s token' });

 it('says nothing while none of the player’s characters stands on a token', async () => {
  seat([]);
  await act(async () => { render(<Campaign />); });
  expect(note()).toBeNull();
 });

 it('offers the look as soon as one does, and says what was found', async () => {
  seat([{ type: 'travel', hero: HUMAN, path: ['north-tide', 'deep-elem'] }]);
  await act(async () => { render(<Campaign />); });
  expect(note()!.textContent).toBe('One of Kazzak’s tokens lies in Deep Elem MineGrumbaz can turn it over at any time, at no cost. Only your faction learns what it is.Look at the token');
  await act(async () => { fireEvent.click(within(note()!).getByRole('button', { name: 'Look at the token' })); });
  // Seed 2005 hides him at Chillwind Point: Deep Elem Mine is a false position.
  expect(note()!.textContent).toBe('A false position in Deep Elem MineLord Kazzak is not here. 4 of his tokens are still unknown to your faction.');
  expect(within(note()!).queryByRole('button')).toBeNull();
  // The look cost no action.
  expect(document.querySelector('.table-action-footer')!.textContent).toContain('1 of 2 actions remaining');
 });
});

describe('blue creatures: a fight walked into', () => {
 it('is weighed before a character walks into it, and a likely loss is not walked into', () => {
  const s = game('kelthuzad'), [h] = side(s), strategy = createStrategy(p, everyone(s), 1);
  // Balnir Farmstead is two regions from Brill and holds a blue creature: a character of level 1 has about one chance in three alone.
  expect(s.enemies.some(e => e.region === 'balnir' && e.color === 'blue')).toBe(true);
  const fight = strategy.guardFight('balnir', [h])!;
  expect(fight.win).toBeLessThan(strategy.GUARD_ODDS);
  const into = moves(s, h.id).find(c => c.type === 'travel' && c.path.at(-1) === 'balnir')!, d = decide(p, everyone(s), [into])!;
  expect(d.reason).toBe('Not walking into the blue creatures in Balnir Farmstead: whoever stops there must fight them at once, and Grumbaz alone would likely lose.');
  // Worse than doing nothing.
  expect(d.score).toBeLessThan(decide(p, everyone(s), moves(s, h.id).filter(c => c.type === 'travel' && !c.path.length))!.score);
  // Where nothing blue stands there is nothing to weigh.
  expect(strategy.guardFight('brightwater', [h])).toBeUndefined();
 });

 it('counts the guards into a plan for what stands behind them', () => {
  // The Horde's quest creature in Shining Strand stands beside a blue Naga: winning the quest means winning both fights.
  const s = level(game('kelthuzad'), 3), [, mage] = side(s), strategy = createStrategy(p, everyone(s), 1);
  const quest = strategy.targets('horde').find(o => o.region === 'shining' && o.quest)!, guard = strategy.guardFight('shining', [mage])!;
  expect(strategy.forecast(quest, [mage]).win).toBeGreaterThan(.5);
  expect(guard.win).toBeLessThan(.1);
  // Alone the mage would have gone for it, and used to: it does not now.
  const plan = strategy.plan(mage);
  expect(plan?.objective.region === 'shining' && plan.party.length === 1).toBe(false);
 });

 it('holds a War’s post only where its holder can clear what stands on it', () => {
  const war = { id: 'event-25', regions: ['balnir', 'corrahn'] as [string, string], reward: { xp: 2, gold: 5, items: [] }, weakReward: { xp: 4, gold: 5, items: [] }, perHero: true };
  const s = game('kelthuzad'); s.wars = [structuredClone(war)]; s.enemies = s.enemies.filter(e => e.color === 'blue');
  // Both regions hold blue creatures that a character of level 1 cannot clear alone: nobody is told off for the War.
  expect(side(s).map(h => createStrategy(p, everyone(s), 1).plan(h)?.objective.war)).toEqual([undefined, undefined, undefined]);
  // With the regions empty the War is held as before.
  s.enemies = [];
  expect(side(s).filter(h => createStrategy(p, everyone(s), 1).plan(h)?.objective.war)).toHaveLength(2);
 });
});

describe('blue creatures: a fight on the way', () => {
 /** Brill ringed by blue creatures: every way out of it crosses one. The Horde's one quest creature stands in Deathknell, beyond the ring. */
 function ringed() {
  const s = game('kelthuzad'), guard = s.enemies.find(e => e.region === 'balnir' && e.color === 'blue')!, quest = s.enemies.find(e => e.faction === 'horde' && e.color === 'green')!;
  const out = [...p.regions.find(r => r.id === 'brill')!.neighbors, ...p.regions.filter(r => r.flight === 'horde' && r.id !== 'brill').map(r => r.id)];
  s.enemies = [...out.map((region, i) => ({ ...guard, id: `ring-${i}`, region })), { ...quest, region: 'deathknell' }];
  return s;
 }

 it('is found on the cheapest way to an objective', () => {
  const s = ringed(), there = route(p, everyone(s), 'brill', 'deathknell', 'horde');
  expect(there.blocks).toHaveLength(1);
  expect(p.regions.find(r => r.id === 'brill')!.neighbors).toContain(there.blocks[0]);
  // The same road without the ring is two regions long and crosses nothing.
  const open = game('kelthuzad'); open.enemies = [];
  expect(route(p, everyone(open), 'brill', 'deathknell', 'horde')).toEqual({ cost: 2, blocks: [] });
 });

 it('is fought by those who set out together: a character does not plan a way it would lose alone', () => {
  const s = ringed(), [h, a, b] = side(s), strategy = createStrategy(p, everyone(s), 1);
  const block = route(p, everyone(s), 'brill', 'deathknell', 'horde').blocks[0];
  expect(strategy.guardFight(block, [h])!.win).toBeLessThan(strategy.GUARD_ODDS);
  expect(strategy.guardFight(block, [h, a, b])!.win).toBeGreaterThan(.9);
  // The three stand in Brill together: the quest is planned with company, never alone.
  const plan = strategy.plan(h)!;
  expect(plan.objective.region).toBe('deathknell');
  expect(plan.party.length).toBeGreaterThan(1);
  // With the others gone from the board there is no way through for the one left.
  const lone = ringed(); lone.heroes = lone.heroes.filter(v => faction(p, v.id) !== 'horde' || v.id === h.id);
  expect(createStrategy(p, everyone(lone), 1).plan(hero(lone, h.id))?.objective.region).not.toBe('deathknell');
 });

 it('is walked into by characters whose plans lead the same way, and not by one whose company is a player’s to move', () => {
  const s = ringed(), [h, a, b] = side(s), block = route(p, everyone(s), 'brill', 'deathknell', 'horde').blocks[0];
  const into = moves(s, h.id).find(c => c.type === 'travel' && c.path.at(-1) === block)!;
  const together = decide(p, everyone(s), [into])!;
  expect(together.reason).not.toMatch(/^Not walking into/);
  expect(together.score).toBeGreaterThan(0);
  // The same move when the two beside it are a player's characters: nobody can make them come.
  const alone = decide(p, view(s, [h.id]), [into], 'balanced', { independent: [a.id, b.id] })!;
  expect(alone.reason).toMatch(/^Not walking into the blue creatures in /);
 });
});

describe('Attrition in a build, against an Overlord who turns it away', () => {
 const lich = buildBias(p, 'kelthuzad'), dragon = buildBias(p, 'nefarian'), demon = buildBias(p, 'kazzak');
 const worth = (name: string, bias = NO_BIAS) => cardValue(p, named(name), undefined, bias);

 it('counts a point of Attrition value for about half against each of the three', () => {
  expect(lich).toEqual({ attrition: .5, attritionTokens: 1, items: 1.3 });
  expect(dragon).toEqual({ attrition: .55, attritionTokens: 1, items: 1 });
  expect(demon).toEqual({ attrition: .45, attritionTokens: .6, items: 1 });
  expect(buildBias(p, 'nobody')).toBe(NO_BIAS);
  // Cold Blood, Eviscerate and Moonfury are Attrition and little else.
  for (const name of ['Cold Blood', 'Eviscerate', 'Moonfury']) for (const bias of [lich, dragon, demon]) expect(worth(name, bias)).toBeLessThan(worth(name) - 1);
 });

 it('leaves a card without Attrition as it was', () => {
  for (const name of ['Fireball', 'Thunder Clap', 'Heroic Strike']) for (const bias of [lich, dragon, demon]) expect(worth(name, bias)).toBe(worth(name));
  // Shield Wall takes Attrition away: that is no dearer for Attrition being worth less.
  for (const bias of [lich, dragon, demon]) expect(worth('Shield Wall', bias)).toBe(worth('Shield Wall'));
 });

 it('takes hit tokens placed straight into the attrition box as lost only against Kazzak, who removes them', () => {
  for (const name of ['Deathcoil', 'Seal of Command']) {
   expect(worth(name, lich)).toBe(worth(name));
   expect(worth(name, dragon)).toBe(worth(name));
   expect(worth(name, demon)).toBeLessThan(worth(name));
  }
 });

 it('changes what a bot learns: a talent of Attrition is worth less to it against the Lich', () => {
  const s = game('kelthuzad'), h = s.heroes.find(h => p.characters.find(c => c.id === h.id)!.classId === 'druid')!;
  const score = (id: string) => decide(p, everyone(s), [{ type: 'talent', hero: h.id, card: id }])!.score;
  const moonfury = named('Moonfury');
  // The planner weighs the talent as the build does against this campaign's Overlord.
  expect(score(moonfury)).toBeCloseTo(cardValue(p, moonfury, h, lich), 2);
  expect(score(moonfury)).toBeLessThan(cardValue(p, moonfury, h) - .2);
  // A druid's talent without Attrition is worth what it always was.
  const plain = p.cards.filter(c => c.kind === 'talent' && c.classId === 'druid' && cardValue(p, c.id, h, lich) === cardValue(p, c.id, h) && cardValue(p, c.id, h) > 0);
  expect(plain.length).toBeGreaterThan(0);
  for (const c of plain) expect(score(c.id)).toBeCloseTo(cardValue(p, c.id, h), 2);
 });

 it('offers the loadouts that suit the campaign’s Overlord beside the usual ones', () => {
  const s = game('kelthuzad'), h = side(s)[0]; s.phase = 'management';
  // The warrior has learned two powers since the campaign began: there is something to equip.
  h.learned = [named('Heroic Strike'), named('Thunder Clap')];
  const offered = legalActions(p, s).filter(c => c.type === 'manage' && c.hero === h.id);
  expect(offered.length).toBeGreaterThan(1);
  // No loadout is offered twice.
  expect(new Set(offered.map(c => JSON.stringify(c))).size).toBe(offered.length);
 });
});

describe('Kel’Thuzad: the best equipment a faction can get', () => {
 it('counts an item for more than it usually does', () => {
  for (const name of ['Cadet Vest', 'Ravenwood Bow', 'Scimitar']) expect(cardValue(p, named(name), undefined, buildBias(p, 'kelthuzad'))).toBeCloseTo(cardValue(p, named(name)) * 1.3, 5);
  // A power is not an item.
  expect(cardValue(p, named('Fireball'), undefined, buildBias(p, 'kelthuzad'))).toBe(cardValue(p, named('Fireball')));
 });

 /** A character of level 3 with gold, in Brill; what a lesson is worth to it. */
 const lesson = (overlord: string, gold: number) => {
  const s = game(overlord), h = s.heroes[0]; h.level = 3; Object.assign(h, capacity(p, h)); h.gold = gold;
  const command = legalActions(p, s).filter((c): c is Extract<Command, { type: 'train' }> => c.type === 'train' && c.hero === h.id && c.cards.length === 1).sort((a, b) => card(p, b.cards[0]).price - card(p, a.cards[0]).price)[0];
  return { score: decide(p, everyone(s), [command])!.score, price: card(p, command.cards[0]).price };
 };

 it('keeps a smaller reserve of gold: six where it is usually twenty', () => {
  const { price } = lesson('kelthuzad', 200);
  // Emptying the purse counts the price in full against either Overlord.
  for (const overlord of ['kelthuzad', 'kazzak']) expect(lesson(overlord, 200).score - lesson(overlord, price).score).toBeCloseTo(price * .3, 1);
  // Three gold left is half the Lich's reserve, and well inside the usual one.
  expect(lesson('kelthuzad', 200).score - lesson('kelthuzad', price + 3).score).toBeCloseTo(price * .3 * .5, 1);
  expect(lesson('kazzak', 200).score - lesson('kazzak', price + 3).score).toBeCloseTo(price * .3 * .85, 1);
  // Six gold left and the price no longer counts against the Lich; elsewhere most of it still does.
  expect(lesson('kelthuzad', price + 6).score).toBeCloseTo(lesson('kelthuzad', 200).score, 1);
  expect(lesson('kazzak', price + 6).score).toBeLessThan(lesson('kazzak', 200).score - price * .3 * .5);
 });

 it('buys two items in one visit to town, where one action used to buy one', () => {
  const s = game('kelthuzad'), h = s.heroes[0]; h.level = 3; Object.assign(h, capacity(p, h)); h.gold = 30;
  const visits = legalActions(p, s).filter((c): c is Extract<Command, { type: 'town' }> => c.type === 'town' && c.hero === h.id), buys = (c: typeof visits[number]) => c.operations.filter(o => o.op === 'buy').map(o => card(p, o.card).name);
  const pairs = visits.filter(c => c.operations.length === 2 && buys(c).length === 2);
  // Six items in the Merchant's row: fifteen pairs, every one within the purse and the bag.
  expect(pairs).toHaveLength(15);
  for (const c of pairs) expect(c.operations.reduce((n, o) => n + card(p, o.card).price, 0)).toBeLessThanOrEqual(30);
  // Among the visits that buy: a lesson, where one improves the character, comes before either (tests/events-and-bots.test.tsx).
  const best = visits.filter(c => c.operations.length > 0 && c.operations.every(o => o.op === 'buy')).map(c => ({ c, d: decide(p, everyone(s), [c])! })).sort((a, b) => b.d.score - a.d.score)[0];
  expect(buys(best.c)).toEqual(['Scimitar', 'Ravenwood Bow']);
  // The pair is worth more than its better half alone, and the rules take it as one action.
  const single = visits.find(c => c.operations.length === 1 && buys(c)[0] === 'Ravenwood Bow')!;
  expect(best.d.score).toBeGreaterThan(decide(p, everyone(s), [single])!.score + 3);
  const after = apply(p, s, best.c), buyer = hero(after, h.id);
  expect(buyer.actions).toBe(1);
  expect(buyer.gold).toBe(30 - 7 - 12);
  expect(buyer.bag.map(id => card(p, id).name)).toEqual(expect.arrayContaining(['Scimitar', 'Ravenwood Bow']));
 });

 it('offers no pair the purse or the bag cannot take', () => {
  const s = game('kelthuzad'), h = s.heroes[0]; h.gold = 8;
  const pairs = () => legalActions(p, s).filter(c => c.type === 'town' && c.hero === h.id && c.operations.length === 2 && c.operations.every(o => o.op === 'buy'));
  // The two cheapest items in the row cost nine together: eight gold buys no pair.
  expect(pairs()).toEqual([]);
  h.gold = 9;
  expect(pairs()).toHaveLength(1);
  // A bag with two items in it has room for one more: the only pairs left are those with an item that takes no place.
  h.gold = 30; h.bag = p.cards.filter(c => c.kind === 'item' && !c.bagExempt && !s.merchant.includes(c.id)).slice(0, 2).map(c => c.id);
  const left = pairs();
  expect(left.length).toBeLessThan(15);
  for (const c of left) if (c.type === 'town') { expect(bagSize(p, [...h.bag, ...c.operations.map(o => o.card)])).toBeLessThanOrEqual(3); expect(c.operations.some(o => card(p, o.card).bagExempt)).toBe(true); }
 });
});

describe('Nefarian: a faction short of time', () => {
 it('is in a hurry while he is on his way, and no longer once he has arrived', () => {
  const s = game('nefarian');
  expect(nefarianComing(p, s)).toBe(true);
  expect(nefarianComing(p, { overlord: { ...s.overlord, region: 'bulwark' } })).toBe(false);
  expect(nefarianComing(p, game('kelthuzad'))).toBe(false);
  expect(nefarianComing(p, game('kazzak'))).toBe(false);
 });

 it('counts the experience of a quest for more, and leaves its gold and items as they were', () => {
  const quest = (overlord: string) => { const s = game(overlord), strategy = createStrategy(p, everyone(s), 1), o = strategy.targets('horde').find(o => o.quest === 'quest-horde-nightmare-zealots')!; return { worth: strategy.rewardValue(o, side(s).slice(0, 2)), reward: o.reward! }; };
  const hurried = quest('nefarian'), usual = quest('kelthuzad');
  expect(hurried.reward).toEqual(usual.reward);
  // Two characters of level 1 share the experience of a quest of level 1 without loss: the difference is its experience, by the haste.
  expect(hurried.worth - usual.worth).toBeCloseTo(usual.reward.xp * 2.8 * (NEFARIAN_HASTE - 1), 5);
 });

 it('does not count a War’s experience for more: holding its posts is time, too', () => {
  const war = { id: 'event-25', regions: ['balnir', 'corrahn'] as [string, string], reward: { xp: 2, gold: 5, items: [] }, weakReward: { xp: 4, gold: 5, items: [] }, perHero: true };
  const post = (overlord: string) => { const s = game(overlord); s.wars = [structuredClone(war)]; s.enemies = []; return side(s).map(h => createStrategy(p, everyone(s), 1).plan(h)).find(v => v?.objective.war)!.score; };
  expect(post('nefarian')).toBeCloseTo(post('kelthuzad'), 5);
 });

 it('rests for less while he is far, and for more than ever once he is close', () => {
  const rest = (overlord: string, region?: string) => { const s = game(overlord), h = s.heroes[0]; h.health = 1; s.enemies = []; if (region) s.overlord.region = region; return decide(p, everyone(s), legalActions(p, s).filter(c => c.type === 'rest' && c.hero === h.id))!.score; };
  expect(rest('nefarian')).toBeLessThan(rest('kelthuzad'));
  // One region from the Bulwark the closing battles may begin at any Event card: a character fights them as it stands.
  const near = p.regions.find(r => r.id === 'bulwark')!.neighbors[0];
  expect(rest('nefarian', near)).toBeGreaterThan(rest('kelthuzad'));
 });
});

describe('a faction with nothing it can win', () => {
 /** A character of level 1 in Brill with gold; the only quest creature left on the board is far beyond what it can fight. */
 const stuck = (gold: number) => { const s = game('kelthuzad'), h = s.heroes[0]; h.gold = gold; s.enemies = []; s.quests = []; s.overlord.region = 'stratholme'; return { s, h }; };
 const best = (s: State, id: string) => decide(p, everyone(s), legalActions(p, s).filter(c => 'hero' in c && c.hero === id && ['travel', 'train', 'rest', 'town'].includes(c.type)))!;

 it('learns what it can pay for instead of passing its turn', () => {
  const { s, h } = stuck(5), d = best(s, h.id);
  expect(['train', 'town']).toContain(d.command.type);
  // A lesson that changes nothing is still not taken: with no gold there is nothing to learn, and the character passes.
  const poor = stuck(0), idle = best(poor.s, poor.h.id);
  expect(idle.command).toMatchObject({ type: 'travel', path: [] });
 });
});
