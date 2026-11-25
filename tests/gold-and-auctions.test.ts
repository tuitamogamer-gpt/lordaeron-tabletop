import { describe, expect, it } from 'vitest';
import { buildBias, loadouts, scoreLoadout, usableItem } from '../src/ai/loadout';
import { partyOrders } from '../src/ai/orders';
import { auctionWorth, decide, PURSE, ROAD_FIRST, SPEND_FIRST, SPEND_GAIN } from '../src/ai/planner';
import { createStrategy } from '../src/ai/strategy';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { capacity, card, faction, RULES_REVISION } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { view } from '../src/rules/view';

/**
 * Gold is for spending (25. 11. 2026.). The request: "iron out gold and abilities; let the bots spend their gold, on auctions
 * too, they have no need to save." Measured over twelve AI campaigns before this pass: 88 gold left between the six characters,
 * 0.2 gold a campaign bid in the auctions, and more than half the characters carrying the price of a lesson that improved them.
 */
const ALL = DEFAULT_SETUP.roster;
const hero = (s: State, id: string) => s.heroes.find(h => h.id === id)!;
const named = (name: string) => p.cards.find(c => c.name === name)!;
const MOUNT = named('Trusty Mount'), BOOTS = named('Boots of Endurance'), HOOD = named('Hood of Shadow'), RING = named('Ring of Agility');
/** A campaign of 30 turns at the given turn, or an open one ("Defeat the Overlord"). */
const game = (turn = 1, open = false) => { const s = createGame(p, { ...DEFAULT_SETUP, variants: { overlordOnly: open, rules: RULES_REVISION } }); s.turn = turn; return s; };
/** The same with an auction open for the item, and the gold each character holds. */
function auction(item: string, gold: number[], turn = 16, open = false) {
 const s = game(turn, open), event = p.events.find(e => e.effects.some(f => f.op === 'auction' && f.item === item))!.id;
 s.phase = 'event'; s.auction = { event, item, bids: {} }; s.heroes.forEach((h, i) => { h.gold = gold[i]; });
 return s;
}
/** What a bot bids for its character, and why. */
const bid = (s: State, id: string) => { const d = decide(p, view(s, ALL), legalActions(p, s).filter(c => c.type === 'bid' && c.hero === id))!; return { amount: (d.command as Extract<Command, { type: 'bid' }>).amount, reason: d.reason }; };
/** The auction played to its end by the six bots. */
function sold(s: State) { while (s.auction) s = apply(p, s, decide(p, view(s, ALL), legalActions(p, s).filter(c => c.type === 'bid'))!.command); return s; }

describe('what an auction’s item is worth to a bot', () => {
 const worth = (item: typeof MOUNT, turn: number, open = false) => { const s = game(turn, open); return auctionWorth(p, s, s.heroes[0], item); };

 it('is counted in gold, and every one of the four is worth bidding for', () => {
  for (const item of [MOUNT, BOOTS, HOOD, RING]) for (const turn of [2, 16, 28]) expect(worth(item, turn)).toBeGreaterThanOrEqual(1);
  // A region more on a Travel action every turn is worth the most, a ranged hit turned to a melee hit the least.
  expect(worth(MOUNT, 4)).toBeGreaterThan(worth(HOOD, 4));
  expect(worth(HOOD, 4)).toBeGreaterThan(worth(RING, 4));
  expect(worth(BOOTS, 4)).toBeGreaterThan(worth(RING, 4));
 });

 it('falls as the campaign runs out: the item is used turn after turn', () => {
  for (const item of [MOUNT, BOOTS, HOOD, RING]) {
   expect(worth(item, 4)).toBeGreaterThan(worth(item, 16));
   expect(worth(item, 16)).toBeGreaterThan(worth(item, 28));
  }
  // Fifteen turns for each faction in a campaign of 30: at turn 4 thirteen are left, at turn 28 one.
  expect(worth(MOUNT, 4)).toBe(15);
  expect(worth(MOUNT, 28)).toBe(3);
 });

 it('counts an open campaign, which has no last turn, as eight turns still to play', () => {
  for (const turn of [2, 16, 40]) expect(worth(MOUNT, turn, true)).toBe(10);
  expect(worth(MOUNT, 14)).toBe(worth(MOUNT, 2, true));
 });

 it('counts a place for one more instant for less when the character has no instant to put there', () => {
  const s = game(16), h = s.heroes[0], bare = { ...p, cards: p.cards.filter(c => !(c.kind === 'power' && c.type === 'instant')) };
  expect(auctionWorth(p, s, h, HOOD)).toBeGreaterThan(auctionWorth(bare, s, h, HOOD));
  expect(auctionWorth(bare, s, h, HOOD)).toBe(1);
 });
});

describe('a bot at an auction', () => {
 it('bids what the item is worth to it when it has that much, and keeps nothing back when it has less', () => {
  const s = auction(MOUNT.id, [30, 30, 9, 4, 1, 0]), value = auctionWorth(p, s, s.heroes[0], MOUNT);
  expect(value).toBe(9);
  expect(s.heroes.map(h => bid(s, h.id).amount)).toEqual([9, 9, 9, 4, 1, 0]);
 });

 it('used to bid nothing with gold in hand: a player took every auction for a coin or two', () => {
  // The measured auctions before this pass: Boots of Endurance at turn 16, six bids of 0 with 1 to 11 gold in hand.
  const s = auction(BOOTS.id, [5, 10, 3, 5, 1, 6]);
  for (const h of s.heroes) expect(bid(s, h.id).amount).toBeGreaterThan(0);
  expect(Math.max(...s.heroes.map(h => bid(s, h.id).amount))).toBe(auctionWorth(p, s, s.heroes[0], BOOTS));
 });

 it('says what it bids and why', () => {
  const s = auction(MOUNT.id, [30, 4, 0, 0, 0, 0]), [rich, poor, broke] = s.heroes;
  expect(bid(s, rich.id).reason).toBe(`Bidding 9 gold for Trusty Mount: what it is worth to ${p.characters.find(c => c.id === rich.id)!.name.split(' ')[0]}.`);
  expect(bid(s, poor.id).reason).toBe(`Bidding all 4 gold for Trusty Mount: it is worth about 9 to ${p.characters.find(c => c.id === poor.id)!.name.split(' ')[0]}.`);
  expect(bid(s, broke.id).reason).toMatch(/^Not bidding for Trusty Mount: .*the purse is empty\.$/);
 });

 it('pays its bid when it is the highest, and the item is then its own', () => {
  const s = auction(MOUNT.id, [3, 12, 5, 2, 7, 0]), after = sold(s), winner = after.heroes[1];
  expect(after.auction).toBeUndefined();
  expect(winner.auctionItems).toEqual([MOUNT.id]);
  expect(winner.gold).toBe(12 - 9);
  // Nobody else pays: the bids were sealed.
  for (const h of after.heroes) if (h.id !== winner.id) { expect(h.gold).toBe(hero(s, h.id).gold); expect(h.auctionItems).toEqual([]); }
 });

 it('bids against the other side as well: the six bid together, and the highest takes it whichever faction it is', () => {
  const s = auction(HOOD.id, [1, 1, 1, 2, 2, 8]), after = sold(s), winner = after.heroes.find(h => h.auctionItems.length)!;
  expect(winner.id).toBe(s.heroes[5].id);
  expect(faction(p, winner.id)).not.toBe(faction(p, s.heroes[0].id));
  expect(winner.gold).toBe(8 - auctionWorth(p, s, winner, HOOD));
 });
});

describe('a lesson and the action it takes', () => {
 const [WARRIOR, MAGE] = DEFAULT_SETUP.roster, BOTS = ALL.filter(id => id !== WARRIOR);
 const orders = (s: State) => partyOrders(p, s.heroes, BOTS, {}, {});
 const own = (s: State) => legalActions(p, s).filter(c => 'hero' in c && c.hero === MAGE);
 const turn = (s: State) => decide(p, view(s, BOTS), own(s), 'balanced', { independent: [WARRIOR], orders: orders(s) })!;
 const score = (s: State, c: Command) => decide(p, view(s, BOTS), [c], 'balanced', { independent: [WARRIOR], orders: orders(s) })!.score;
 const learns = (c: Command) => c.type === 'train' || c.type === 'town' && c.operations.some(o => o.op === 'train');
 const quest = (s: State) => createStrategy(p, view(s, BOTS), 1, [WARRIOR], orders(s)).plan(hero(s, MAGE))!.objective.region;
 /** The first turn of a campaign: the mage in its capital with the gold it starts with, its first quest one region away. */
 const start = (actions = 2, gold = 5) => { const s = createGame(p, DEFAULT_SETUP), h = hero(s, MAGE); h.actions = actions; h.gold = gold; return s; };
 /** One lesson the mage can pay for at the start, and what it adds to the mage's best loadout is well worth an action. */
 const frostbolt = (s: State) => own(s).find((c): c is Extract<Command, { type: 'train' }> => c.type === 'train' && c.cards.length === 1 && card(p, c.cards[0]).name === 'Frostbolt')!;

 it('waits when the road and the fight take both actions: learning first would put the fight off by a turn', () => {
  const s = start(), d = turn(s);
  expect(own(s).some(learns)).toBe(true);
  expect(d.command).toMatchObject({ type: 'travel', path: [quest(s)] });
  // Sixteen campaigns were once played with every lesson learned at once: the factions were a quarter of a level behind at turn 12.
  expect(Math.max(...own(s).filter(learns).map(c => score(s, c)))).toBeLessThan(d.score);
 });

 it('is learned with an action the character has to spare: one action cannot reach the quest and fight there this turn', () => {
  const s = start(1), d = turn(s);
  expect(learns(d.command)).toBe(true);
  const after = hero(apply(p, s, d.command), MAGE);
  expect(after.learned.length).toBeGreaterThan(0);
  expect(after.gold).toBeLessThan(5);
  // Nothing is kept back: what the five gold buys is bought.
  expect(after.gold).toBeLessThan(2);
 });

 it('is learned first by a character that stands at its fight with both actions, and the fight is fought with what it learned', () => {
  const s = start(); hero(s, MAGE).location = quest(s);
  const d = turn(s);
  expect(d.command.type).toBe('train');
  expect(d.reason).toBe('These powers improve the strongest loadout this character can equip, and there is an action to spare before the fight.');
 });

 it('counts for more with a spare action, and for less with one the road needs', () => {
  const spare = start(1), needed = start(2), lesson = frostbolt(needed);
  expect(frostbolt(spare)).toEqual(lesson);
  expect(score(spare, lesson) - score(needed, lesson)).toBeCloseTo(SPEND_FIRST + ROAD_FIRST, 5);
  expect(SPEND_FIRST).toBeGreaterThan(ROAD_FIRST);
  expect(SPEND_GAIN).toBeLessThan(1);
 });

 it('is due with a full purse whatever the road: that much gold is not carried past a lesson', () => {
  const full = start(2, PURSE), d = turn(full);
  expect(learns(d.command)).toBe(true);
  // The walk is still worth what it was; the lesson is worth more than it.
  const walk = own(full).find(c => c.type === 'travel' && c.path.at(-1) === quest(full))!;
  expect(score(full, walk)).toBeCloseTo(score(start(), walk), 5);
  expect(d.score).toBeGreaterThan(score(full, walk));
  expect(PURSE).toBeLessThan(10);
 });

 it('is not weighed by what it leaves in the purse: there is no reserve', () => {
  // The same lesson with exactly its price in hand and with a little more: it used to be worth less the emptier it left the purse.
  const exact = start(1, 2), more = start(1, 7), lesson = frostbolt(exact);
  expect(card(p, lesson.cards[0]).price).toBe(2);
  expect(score(exact, lesson)).toBeCloseTo(score(more, lesson), 5);
 });
});

describe('one visit to town', () => {
 const [WARRIOR, MAGE] = DEFAULT_SETUP.roster, BOTS = ALL.filter(id => id !== WARRIOR);
 type Visit = Extract<Command, { type: 'town' }>;
 const own = (s: State) => legalActions(p, s).filter(c => 'hero' in c && c.hero === MAGE);
 const visit = (s: State) => decide(p, view(s, BOTS), own(s), 'balanced', { independent: [WARRIOR], orders: partyOrders(p, s.heroes, BOTS, {}, {}) })!.command as Visit;
 const kinds = (c: Visit) => [...new Set(c.operations.map(o => o.op))].sort();
 /** The mage of level 2 in its capital with one action, which cannot reach its quest and fight there this turn. */
 const inTown = (gold: number) => { const s = createGame(p, DEFAULT_SETUP), h = hero(s, MAGE); h.level = 2; h.gold = gold; h.actions = 1; return s; };

 it('is offered to a bot as lessons or as purchases, never both: the rules’ list would be too long', () => {
  const s = inTown(25), visits = own(s).filter((c): c is Visit => c.type === 'town');
  expect(visits.some(c => kinds(c).join() === 'train')).toBe(true);
  expect(visits.some(c => kinds(c).join() === 'buy')).toBe(true);
  expect(visits.some(c => kinds(c).length > 1)).toBe(false);
 });

 it('learns and buys with the one action when the gold pays for both', () => {
  const s = inTown(25), c = visit(s);
  expect(c.type).toBe('town');
  expect(kinds(c)).toEqual(['buy', 'train']);
  // The rules take it: a Town action is one action however much is learned and bought in it.
  const after = apply(p, s, c), h = hero(after, MAGE);
  expect(h.actions).toBe(0);
  expect(h.learned).toHaveLength(c.operations.filter(o => o.op === 'train').length);
  expect(h.bag).toEqual(c.operations.filter(o => o.op === 'buy').map(o => o.card));
  expect(h.gold).toBe(25 - c.operations.reduce((n, o) => n + card(p, o.card).price, 0));
  // It used to learn, walk out of town with the rest of its gold, and come back for the item with another action, or never.
  expect(h.gold).toBeLessThan(PURSE);
 });

 it('stays as offered when the gold pays for no more, or the Merchant has nothing the character can use', () => {
  const poor = inTown(8), c = visit(poor);
  expect(kinds(c)).toEqual(['train']);
  expect(own(poor)).toContainEqual(c);
  const bare = inTown(25); bare.merchant = [];
  expect(kinds(visit(bare))).toEqual(['train']);
 });
});

describe('gold that would be thrown away', () => {
 const [WARRIOR, MAGE] = DEFAULT_SETUP.roster, BOTS = ALL.filter(id => id !== WARRIOR);
 const own = (s: State) => legalActions(p, s).filter(c => 'hero' in c && c.hero === MAGE);
 const options = (s: State) => ({ independent: [WARRIOR], orders: partyOrders(p, s.heroes, BOTS, {}, {}) });
 const score = (s: State, c: Command) => decide(p, view(s, BOTS), [c], 'balanced', options(s))!.score;
 /** What a card adds to the best loadout the mage can equip. */
 const best = (s: State, h: State['heroes'][number]) => { const bias = buildBias(p, s.overlord.id); return Math.max(...loadouts(p, h, bias).map(c => scoreLoadout(p, h, c, bias))); };
 const adds = (s: State, id: string) => { const h = hero(s, MAGE), kind = card(p, id).kind; return best(s, kind === 'power' ? { ...h, learned: [...h.learned, id] } : { ...h, bag: [...h.bag, id] }) - best(s, h); };
 /** The mage of level 2 in its capital, with gold for any two lessons and one action. */
 const pupil = () => { const s = createGame(p, DEFAULT_SETUP), h = hero(s, MAGE); h.level = 2; h.gold = 12; h.actions = 1; return s; };
 const lesson = (s: State, ...names: string[]) => own(s).find(c => c.type === 'train' && c.cards.length === names.length && names.every(n => c.cards.includes(named(n).id)))!;

 it('is not spent on a lesson that adds nothing to the best loadout, alone or among others learned with it', () => {
  const s = pupil();
  // Polymorph changes nothing in what the mage would equip at level 2; Frostbolt does.
  expect(adds(s, named('Polymorph').id)).toBeLessThanOrEqual(.05);
  expect(adds(s, named('Frostbolt').id)).toBeGreaterThan(1);
  expect(score(s, lesson(s, 'Frostbolt'))).toBeGreaterThan(0);
  expect(score(s, lesson(s, 'Polymorph'))).toBe(-20);
  // A price used to weigh against it; with no reserve it hardly counts, and the idle lesson rode along with every bundle.
  expect(score(s, lesson(s, 'Frostbolt', 'Polymorph'))).toBe(-20);
  const chosen = decide(p, view(s, BOTS), own(s), 'balanced', options(s))!.command;
  const learned = chosen.type === 'train' ? chosen.cards : chosen.type === 'town' ? chosen.operations.filter(o => o.op === 'train').map(o => o.card) : [];
  expect(learned.length).toBeGreaterThan(0);
  for (const id of learned) expect(adds(s, id)).toBeGreaterThan(.05);
 });

 it('is not spent on an item that adds nothing, whatever it could be sold for again', () => {
  const s = pupil(); hero(s, MAGE).gold = 30;
  const visits = own(s).filter((c): c is Extract<Command, { type: 'town' }> => c.type === 'town' && c.operations.length === 1 && c.operations[0].op === 'buy' && !c.operations[0].discard);
  const idle = visits.filter(c => adds(s, c.operations[0].card) <= .05), useful = visits.filter(c => adds(s, c.operations[0].card) > .5);
  expect(idle.length).toBeGreaterThan(0);
  expect(useful.length).toBeGreaterThan(0);
  for (const c of idle) expect(score(s, c)).toBeLessThan(-1.3);
  for (const c of useful) expect(score(s, c)).toBeGreaterThan(0);
 });
});

describe('what a visit to town sells', () => {
 const [WARRIOR, MAGE] = DEFAULT_SETUP.roster, BOTS = ALL.filter(id => id !== WARRIOR);
 type Visit = Extract<Command, { type: 'town' }>;
 const BOW = named('Laminated Recurve Bow'), BETTER = named('Ravenwood Bow'), POTION = named('Lesser Mana Potion');
 const visit = (s: State) => decide(p, view(s, BOTS), legalActions(p, s).filter(c => 'hero' in c && c.hero === MAGE), 'balanced', { independent: [WARRIOR], orders: partyOrders(p, s.heroes, BOTS, {}, {}) })!.command as Visit;
 /** The Horde at level 3 in its capital; the mage carries a bow it cannot use and a potion, and has one action and six gold. */
 function carrying(...bag: string[]) {
  const s = createGame(p, DEFAULT_SETUP);
  for (const h of s.heroes.filter(h => faction(p, h.id) === 'horde')) { h.level = 3; Object.assign(h, capacity(p, h)); }
  s.merchant = s.merchant.filter(id => ![BOW.id, BETTER.id, POTION.id].includes(id));
  const h = hero(s, MAGE); h.bag = bag; h.gold = 6; h.actions = 1;
  return s;
 }

 it('is the item nobody on the side will wear: sold first, and its gold is there for the lessons', () => {
  // The warrior, the only one of the three who shoots a bow, carries a better one.
  const s = carrying(BOW.id, POTION.id); hero(s, WARRIOR).bag = [BETTER.id];
  const c = visit(s);
  expect(c.type).toBe('town');
  expect(c.operations[0]).toEqual({ op: 'sell', card: BOW.id });
  expect(c.operations.filter(o => o.op === 'sell')).toHaveLength(1);
  expect(c.operations.some(o => o.op === 'train')).toBe(true);
  const after = apply(p, s, c), h = hero(after, MAGE), spent = c.operations.filter(o => o.op !== 'sell').reduce((n, o) => n + card(p, o.card).price, 0);
  // Half its price, rounded up, as the rules pay; the item lies in the Merchant's row again.
  expect(h.gold).toBe(6 + Math.ceil(BOW.price / 2) - spent);
  expect(after.merchant).toContain(BOW.id);
  // A potion is used from the bag: it is kept.
  expect(h.bag).toEqual([POTION.id]);
  expect(h.actions).toBe(0);
 });

 it('is not what an ally could wear: that is for a trade', () => {
  const s = carrying(BOW.id, POTION.id);
  expect(visit(s).operations.some(o => o.op === 'sell')).toBe(false);
 });

 it('is not what the character could wear itself at a higher level', () => {
  // An item of level 4 the mage can use, in the bag of a mage of level 3.
  const later = p.cards.find(c => c.kind === 'item' && !c.soulbound && !c.bagExempt && c.type !== 'bag' && c.level === 4 && usableItem(p, hero(createGame(p, DEFAULT_SETUP), MAGE), c))!;
  const s = carrying(later.id);
  expect(visit(s).operations.some(o => o.op === 'sell')).toBe(false);
 });
});
