import { describe, expect, it } from 'vitest';
import { partyOrders } from '../src/ai/orders';
import { decide } from '../src/ai/planner';
import { createStrategy, type Plan } from '../src/ai/strategy';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { capacity, character, faction, RULES_REVISION } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import type { Command, State } from '../src/rules/model';
import { view } from '../src/rules/view';

/**
 * The plans of a side agree (25. 11. 2026.). Each character counted its best fight with whichever allies would make it winnable,
 * and nothing made those allies come. In one measured campaign a mage of level 2 walked to a quest it had counted with the
 * warrior, who had counted another with the shaman: it could not enter the region alone and passed both actions of twelve
 * turns running, and its faction played the rest of the campaign with two characters.
 */
const [WARRIOR, MAGE, SHAMAN] = DEFAULT_SETUP.roster, ALL = [...DEFAULT_SETUP.roster];
const hero = (s: State, id: string) => s.heroes.find(h => h.id === id)!;
const first = (id: string) => character(p, id).name.split(' ')[0];
const strategy = (s: State, independent: string[] = []) => createStrategy(p, view(s, ALL), 1, independent, independent.length ? partyOrders(p, s.heroes, ALL.filter(id => !independent.includes(id)), {}, {}) : {});
/** The Horde at level 2: the warrior and the shaman in the capital, the mage two regions off, beside a quest it cannot win alone. */
function apart() {
 const s = createGame(p, DEFAULT_SETUP);
 for (const id of [WARRIOR, MAGE, SHAMAN]) { const h = hero(s, id); h.level = 2; Object.assign(h, capacity(p, h)); h.gold = 0; }
 hero(s, MAGE).location = 'agamand';
 return s;
}

describe('what each character would go for by its own count', () => {
 it('can count on an ally who is going elsewhere', () => {
  const s = apart(), st = strategy(s), mage = st.own(hero(s, MAGE))!, warrior = st.own(hero(s, WARRIOR))!, shaman = st.own(hero(s, SHAMAN))!;
  // The mage counts the quest beside it with the warrior; the warrior and the shaman count another together.
  expect(mage.party).toEqual([MAGE, WARRIOR]);
  expect(warrior.objective.region).toBe(shaman.objective.region);
  expect(mage.objective.region).not.toBe(warrior.objective.region);
  expect(warrior.party).not.toContain(MAGE);
  expect(warrior.score).toBeGreaterThan(mage.score);
 });
});

describe('the plans of a side, settled together', () => {
 it('leave the plan worth most as it is, with the ally that shares it', () => {
  const s = apart(), st = strategy(s);
  for (const id of [WARRIOR, SHAMAN]) expect(st.plan(hero(s, id))).toEqual(st.own(hero(s, id)));
 });

 it('send a character left without its party after the ally it will fight beside', () => {
  const s = apart(), st = strategy(s), plan = st.plan(hero(s, MAGE))!, lead = st.plan(hero(s, WARRIOR))!;
  expect(plan.after).toBe(WARRIOR);
  expect(plan.objective).toEqual(lead.objective);
  expect(plan.party.slice().sort()).toEqual([...lead.party, MAGE].sort());
  expect(plan.travelActions).toBe(Math.ceil(st.distance('agamand', lead.objective.region, 'horde') / 2));
  // Nobody is left counting on someone who does not come.
  for (const id of [WARRIOR, MAGE, SHAMAN]) { const t = st.plan(hero(s, id))!; if (t.party.length > 1) expect(t.party.some(v => v !== id && st.plan(hero(s, v))!.objective.region === t.objective.region)).toBe(true); }
 });

 it('are what the bot walks by, and it says whom it goes after', () => {
  const s = apart(), lead = strategy(s).plan(hero(s, WARRIOR))!, d = decide(p, view(s, ALL), legalActions(p, s).filter(c => 'hero' in c && c.hero === MAGE))!;
  expect(d.command.type).toBe('travel');
  const at = (d.command as Extract<Command, { type: 'travel' }>).path.at(-1)!, st = strategy(s);
  expect(st.distance(at, lead.objective.region, 'horde')).toBeLessThan(st.distance('agamand', lead.objective.region, 'horde'));
  expect(d.reason).toMatch(new RegExp(`^(Going after ${first(WARRIOR)} to|Joining ${first(WARRIOR)} in) ${p.regions.find(r => r.id === lead.objective.region)!.name}: `));
 });

 it('take the fight a character can win by itself before they send it after anyone', () => {
  // A warrior of level 5 beside the same quest, while the mage and the shaman, of level 2, count the other together.
  const s = createGame(p, DEFAULT_SETUP);
  for (const id of [WARRIOR, MAGE, SHAMAN]) { const h = hero(s, id); h.level = id === WARRIOR ? 5 : 2; Object.assign(h, capacity(p, h)); h.gold = 0; }
  hero(s, WARRIOR).location = 'agamand';
  const st = strategy(s), own = st.own(hero(s, WARRIOR))!, plan = st.plan(hero(s, WARRIOR))!;
  // By its own count it would have taken the mage along, for a surer fight.
  expect(own.party).toEqual([WARRIOR, MAGE]);
  expect(st.own(hero(s, MAGE))!.objective.region).not.toBe(own.objective.region);
  expect(plan.objective).toEqual(own.objective);
  expect(plan.party).toEqual([WARRIOR]);
  expect(plan.after).toBeUndefined();
  expect(plan.score).toBeGreaterThan(-.5);
  expect(plan.score).toBeLessThan(own.score);
 });

 it('are not settled on a side with a player’s character: it agrees its plans with him', () => {
  const s = apart(), st = strategy(s, [WARRIOR]);
  for (const id of [MAGE, SHAMAN]) expect(st.plan(hero(s, id))).toEqual(st.own(hero(s, id)));
  // The other side, all bots, is settled as ever.
  const there = strategy(s, [WARRIOR]);
  for (const h of s.heroes.filter(h => faction(p, h.id) === 'alliance')) expect(there.plan(h)?.objective.region).toBeDefined();
 });

 it('count a character alone when asked about it as it does not stand', () => {
  const s = apart(), st = strategy(s), moved = { ...hero(s, MAGE), location: 'brill' };
  expect(st.plan(moved)).toEqual(st.own(moved));
 });
});

describe('over the first turns of a campaign', () => {
 it('no character of a side of bots counts on an ally who goes elsewhere', () => {
  // The campaign in which the mage stood still for twelve turns (Kel’Thuzad, seed 13), played by the bots through its first turns.
  let s = createGame(p, { ...DEFAULT_SETUP, seed: 13, overlord: 'kelthuzad', variants: { overlordOnly: false, rules: RULES_REVISION } }), checked = 0;
  const shares = (st: ReturnType<typeof strategy>, t: Plan, id: string) => t.party.some(v => { if (v === id) return false; const a = hero(s, v); return a.health > 0 && (a.location === t.objective.region || st.plan(a)?.objective.region === t.objective.region); });
  for (let n = 0; n < 2500 && s.turn <= 6 && s.phase !== 'finished'; n++) {
   if (s.phase === 'actions' && !s.battle) {
    const st = strategy(s), side = s.heroes.filter(h => faction(p, h.id) === s.faction && h.health > 0);
    for (const h of side) {
     const t = st.plan(h);
     if (!t || t.party.length < 2 || t.objective.war || t.objective.clue) continue;
     // One exception: no ally has a fight of its own to go after (each holds a War's post, or has no plan at all).
     const nobody = side.every(a => { if (a.id === h.id) return true; const v = st.plan(a); return !v || !!v.objective.war || !!v.objective.clue || v.objective.enemies[0]?.color === 'blue'; });
     expect(shares(st, t, h.id) || nobody, `turn ${s.turn}: ${h.id} counts on ${t.party.filter(v => v !== h.id).join(', ')} for ${t.objective.label}`).toBe(true); checked++;
    }
   }
   s = apply(p, s, decide(p, view(s, ALL), legalActions(p, s))!.command);
  }
  expect(checked).toBeGreaterThan(20);
 }, 120_000);
});
