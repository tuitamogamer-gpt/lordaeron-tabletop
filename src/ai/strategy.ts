import { card, contentFor, faction } from '../rules/common.js';
import { challengeGroup } from '../rules/encounters.js';
import { beginBattle, poolPenalties, stats } from '../rules/combat.js';
import { apply } from '../rules/game.js';
import { abilityCommands } from '../rules/legal.js';
import { availableCards, immune } from '../rules/effects.js';
import { activeEvent, distances, plagued } from '../rules/world.js';
import type { Boxes, ContentPack, DiceFilter, Die, Effect, Enemy, Faction, Hero, Reward, State } from '../rules/model.js';
import type { GameView } from '../rules/view.js';
import { abilityScore, chance, dieHazard, projectedBoxes } from './tactics.js';
import { factionView, publicState } from './public-state.js';
import { BOUNTY, committed, leaderOf, postOf, PREPARE, preparing, stanceRisk, targetKey, type Orders } from './orders.js';

export interface Objective {
 id: string; region: string; label: string; enemies: Enemy[]; boss?: string;
 reward?: Reward; quest?: string; clue?: boolean; pvp?: string[];
 /** A place to hold in a War: this character stands in `region`, `partner` in `other`. Nothing is fought for it. */
 war?: { partner: string; other: string };
 /** The player's character a bot keeps company with ("come with me") where nothing stands to be fought. Nothing is fought for it. */
 escort?: string;
 /** The opposing character with a bounty on him: defeating him in PvP pays every character of this faction. */
 bounty?: string;
}
export const riskOf = (win: number) => win > .8 ? 'low' : win > .5 ? 'moderate' : 'high';
export interface Forecast { win: number; wounds: number; rounds: number; damage: number; health: number; }
export interface Plan { objective: Objective; party: string[]; score: number; travelActions: number; forecast: Forecast;
 /** The player's character this plan follows ("come with me"), or the ones it expects to come along ("I go with you"). */
 following?: string; leading?: string[];
 /** The bot was told to go its own way (or to lead) and found nothing it can win so: it joins the player's character instead of standing still. */
 joined?: boolean;
 /** The party named this objective (ai/orders.ts > target): the bot goes for it though it would have chosen another. */
 pinned?: boolean;
 /** The ally this character goes after, the party it had counted on going elsewhere: it fights at that ally's side. */
 after?: string;
 /** The objective was named for this ally, whose plan counts on the bot: it comes along, so that the fight is taken as the party was told. */
 called?: string;
 /** One of Kazzak's tokens looked at on the way: what the character was going for, and goes for again once it has looked. */
 onTheWay?: string; }
/** The least a plan must be worth for a character to walk toward it. Below it nothing is undertaken: the fight is too likely lost. */
export const WORTH_WALKING = -.5;
/** What staying beside the player's character is worth to a bot told to come with him: more than a rest, less than a good fight. */
export const ESCORT_WORTH = 6;
interface WarPost { id: string; label: string; value: number; wait: number; cost: number; holders: { hero: string; region: string; travel: number }[];
 /** The party named one of its regions for a bot: this is the War the side goes for. */
 agreed?: boolean }
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

/** Public map path cost includes flights, enemy homes and costly blue roadblocks. */
export function routeDistance(p: ContentPack, s: GameView, from: string, to: string, side: Faction): number { return route(p, s, from, to, side).cost; }
/** The cheapest route and the regions with blue creatures it crosses on the way (the destination is not one of them): each is a fight for whoever walks it. */
export function route(p: ContentPack, s: GameView, from: string, to: string, side: Faction): { cost: number; blocks: string[] } {
 const costs = new Map([[from, 0]]), queue: [string, number][] = [[from, 0]], before = new Map<string, string>();
 const blue = (id: string) => s.enemies.some(e => e.region === id && e.color === 'blue');
 while (queue.length) {
  queue.sort((a, b) => a[1] - b[1]);
  const [at, cost] = queue.shift()!;
  if (at === to) { const blocks: string[] = []; for (let v = before.get(to); v && v !== from; v = before.get(v)) if (blue(v)) blocks.unshift(v); return { cost, blocks }; }
  if (cost !== costs.get(at)) continue;
  const r = p.regions.find(r => r.id === at)!;
  const next = [...r.neighbors, ...([side, 'both'].includes(r.flight ?? '') ? p.regions.filter(r => [side, 'both'].includes(r.flight ?? '')).map(r => r.id) : [])];
  for (const id of next) {
   const region = p.regions.find(r => r.id === id)!;
   if (region.home && region.home !== side) continue;
   const value = cost + 1 + (blue(id) ? 3 : 0);
   if (value < (costs.get(id) ?? Infinity)) { costs.set(id, value); before.set(id, at); queue.push([id, value]); }
  }
 }
 return { cost: 100, blocks: [] };
}

export function objectives(p: ContentPack, v: GameView, side: Faction): Objective[] {
 const s = factionView(v, side), result: Objective[] = [], seen = new Set<string>();
 for (const e of s.enemies.filter(e => e.faction === side || !e.faction || !!activeEvent(p, s, 'subterfuge'))) {
  const group = challengeGroup(s.enemies, e);
  const key = group.map(e => e.id).sort().join('|');
  if (seen.has(key)) continue; seen.add(key);
  const quest = p.quests.find(q => q.id === e.quest);
  result.push({ id: e.id, region: e.region, enemies: group, label: quest?.name ?? p.creatures.find(c => c.id === e.creature)!.name, reward: quest?.reward, quest: quest?.id });
 }
 if (s.overlord.region) result.push({ id: s.overlord.id, region: s.overlord.region, enemies: [], boss: s.overlord.id, label: p.overlords.find(o => o.id === s.overlord.id)!.name });
 else for (const t of s.kazzak ?? []) if (t.real !== false) result.push({ id: s.overlord.id, region: t.region, enemies: [], boss: s.overlord.id, label: t.real ? 'Kazzak' : 'Kazzak clue', clue: t.real !== true });
 for (const w of s.world ?? []) {
  const e = p.events.find(e => e.id === w.id);
  if (e?.boss && !w.cleared && (!e.boss.perFaction || !w.attempts.includes(side))) result.push({ id: e.id, region: e.boss.region, enemies: [], boss: e.id, label: e.name, reward: e.boss.strong });
  // A Bounty marks one character of each faction: the first of them defeated in PvP pays every character of the other faction
  // 3 XP (rules/event-rewards.ts). The opposing one is something to go for, wherever he stands; bots did not know of it.
  if (e?.script === 'bounty') {
   const foe = s.heroes.find(h => w.tokens.includes(h.id) && faction(p, h.id) !== side && h.health > 0);
   if (foe) result.push({ id: `${BOUNTY}${foe.id}`, region: foe.location, enemies: [], label: `the bounty on ${p.characters.find(c => c.id === foe.id)?.name.split(' ')[0] ?? foe.id}`, bounty: foe.id,
    pvp: s.heroes.filter(h => faction(p, h.id) !== side && h.location === foe.location && h.health > 0).map(h => h.id), reward: { xp: 3, gold: 0, items: [] } });
  }
 }
 return result;
}

export function encounterState(p: ContentPack, view: GameView, o: Objective, party: Hero[]): State {
 const s = publicState(view);
 for (const h of party) s.heroes[s.heroes.findIndex(v => v.id === h.id)] = structuredClone(h);
 s.respawns = []; delete s.reward; delete s.pendingPortal; delete s.energySpent;
 beginBattle(s, o.pvp ? 'pvp' : 'pve', [...party.map(h => h.id), ...o.pvp ?? []], o.enemies.map(e => e.id), faction(p, party[0].id), o.region, o.boss);
 return s;
}
interface Profile { box: Boxes; hazard: number; energy: number; }
const profileCaches = new WeakMap<ContentPack, Map<string, Profile>>();

export function profile(p: ContentPack, frame: State, h: Hero): Profile {
 let cache=profileCaches.get(p);if(!cache){cache=new Map();profileCaches.set(p,cache);}
 const b=frame.battle!;
 const key=JSON.stringify([h.id,b.boss,b.region,b.kind,frame.overlord,frame.world,
  b.enemies.map(id=>{const e=frame.enemies.find(e=>e.id===id)!;return [e.creature,e.color];}),
  frame.heroes.filter(h=>b.participants.includes(h.id)).map(({location:_l,actions:_a,xp:_x,gold:_g,talentChoices:_t,...combat})=>combat)]);
 const cached=cache.get(key);if(cached)return cached;
 let s = apply(p, frame, { type: 'attacker', hero: h.id });
 // Forecast only: two passes over a bounded set of power choices. Live combat
 // separately evaluates every supplied legal command and its follow-up choices.
 for (let i = 0; i < 2; i++) {
  const candidates=abilityCommands(p,s).filter((c):c is Extract<import('../rules/model.js').Command,{type:'ability'}>=>c.type==='ability');
  const groups=new Map<string,typeof candidates>();
  for(const c of candidates){const group=groups.get(c.card)??[];group.push(c);groups.set(c.card,group);}
  let used=false;
  for(const group of groups.values()){
   const bounded=group.length<=4?group:Array.from({length:4},(_,i)=>group[Math.floor(i*(group.length-1)/3)]);
   let best: {command:typeof candidates[number];score:number}|undefined;
   for (const command of bounded) {
    const score = abilityScore(p, s, command);
    if (score > .02 && (!best || score > best.score)) best = { command, score };
   }
   if(best){s=apply(p,s,best.command);used=true;}
  }
  if(!used)break;
 }
 poolPenalties(p, s);
 const a = s.battle!.active!;
 const dice = a.dice.filter(d => !d.removed);
 for (const d of dice.filter(d => a.forbidden?.pool?.includes(d.color))) d.removed = true;
 for (const color of ['red', 'blue', 'green'] as const) {
  const excess = dice.filter(d => !d.removed && d.color === color).length - (a.poolLimits?.[color] ?? 7);
  for (const d of dice.filter(d => !d.removed && d.color === color).slice(0, Math.max(0, excess))) d.removed = true;
 }
 const remaining = dice.filter(d => !d.removed).sort((a, b) => (a.color === 'green' ? 0 : 1) - (b.color === 'green' ? 0 : 1));
 const stun = h.stun * 2;
 if (remaining.length < stun) return { box: { damage: 0, defense: 0, armor: 0, attrition: 0 }, hazard: h.health + 10, energy: h.energy };
 for (const d of remaining.slice(0, stun + h.curse)) d.removed = true;
 const box = projectedBoxes(p, s, faction(p, h.id));
 const rule = oRule(p, frame);
 const rerolls = rule === 'ghoul' ? 0 : Math.max(0, a.reroll);
 const hit = chance(a.threat), live = dice.filter(d => !d.removed), bonus = Math.min(rerolls, live.length * (1 - hit)) * hit;
 const redBlue = live.filter(d => d.color !== 'green').length;
 if (live.length) {
  box.damage += bonus * live.filter(d => d.color === 'blue').length / live.length;
  box.defense += bonus * live.filter(d => d.color === 'red').length / live.length;
  if (rule !== 'drake') box.armor += bonus * live.filter(d => d.color === 'green').length / live.length;
 }
 // Post-roll manipulation has value beyond a raw pool: an 8 converter can turn
 // a miss into a hit; conditional Spot effects are discounted by trigger chance.
 // A usage group offers alternative strengths: only the best one is played, never all of them.
 for (const id of availableCards(p, h)) {
  const best = new Map<string, { armor: number; damage: number }>();
  for (const ability of card(p, id).abilities) {
   if (!['after-pool', 'after-reroll'].includes(ability.timing) || ability.cost || card(p, id).type === 'instant') continue;
   const gain = { armor: 0, damage: 0 };
   for (const e of ability.effects) {
    if (e.op === 'change' && (e.value === 8 || e.delta)) {
     const n = Math.min(e.count, live.filter(d => !e.filter.colors || e.filter.colors.includes(d.color)).length);
     const value = n * (e.value === 8 ? 1 - hit : .125);
     if (e.color === 'green') gain.armor += value; else gain.damage += value * .7;
    }
   }
   const key = ability.usageGroup ?? ability.id, previous = best.get(key);
   if (!previous || gain.armor + gain.damage > previous.armor + previous.damage) best.set(key, gain);
  }
  for (const gain of best.values()) { box.armor += gain.armor; box.damage += gain.damage; }
 }
 const late = lateTokens(p, h, live, rule, s.heroes.find(v => v.id === h.id)!.energy);
 for (const k of Object.keys(box) as (keyof Boxes)[]) box[k] += late.box[k];
 let hazard = sum(live.map(d => dieHazard(p, s, h, d))) / 1.6;
 // Rerolls go to hazardous faces first: count how many such faces remain after up to `rerolls` targeted rerolls.
 const risky = live.map(d => Array.from({ length: 8 }, (_, i) => dieHazard(p, s, h, { ...d, value: i + 1 }) > 0 ? 1 : 0).reduce((a: number, b) => a + b, 0) / 8);
 const exposed = sum(risky);
 if (exposed > 0 && rerolls > 0) {
  const q = exposed / risky.length;
  const left = matchCounts(risky).reduce((total, chanceOfCount, count) => total + chanceOfCount * (Math.max(0, count - rerolls) + q * Math.min(count, rerolls)), 0);
  hazard *= left / exposed;
 }
 if (immune(p, h, rule)) hazard = frame.battle?.boss ? hazard : 0;
 const result={ box, hazard, energy: Math.max(0, h.energy - s.heroes.find(v => v.id === h.id)!.energy) + late.energy + (rule === 'gnoll' ? redBlue / 8 : 0) };
 if(cache.size>=768)cache.delete(cache.keys().next().value!);cache.set(key,result);return result;
}
/** The five nearest objectives, plus the Overlord wherever it is: it decides the campaign,
 * so a distant lair must never be crowded out by nearby quests. Input is sorted by distance. */
export function candidateObjectives(sorted: Objective[], overlord: string): Objective[] {
 return [...sorted.slice(0, 5), ...sorted.slice(5).filter(o => o.boss === overlord)];
}
export const BOSS_COMMITMENT = 1.2;
/** What is left of a party's guard from the second round of a boss's fight on: measured, see `forecast`. */
export const LATE_GUARD = .5;
/** The share of the forecast wounds a party actually takes in a fight with creatures: measured, see `forecast`. */
export const WOUNDS_TAKEN = .8;
/** For a whole faction at level 5: the extra pull of the Overlord, the share of a quest's worth that is left, and the least chance it counts on. */
export const PEAK_URGENCY = 60, PEAK_QUESTS = .4, PEAK_FLOOR = .3;
/**
 * Regions Nefarian still has to cover before he reaches the Bulwark and forces the closing battles.
 * Undefined for the other Overlords and once the closing battles have begun.
 */
export function nefarianSteps(p: ContentPack, s: Pick<GameView, 'overlord'>): number | undefined {
 if (p.overlords.find(o => o.id === s.overlord.id)?.combat !== 'nefarian' || !s.overlord.region || s.overlord.region === 'bulwark') return undefined;
 return distances(p, 'bulwark')[s.overlord.region];
}
/**
 * Waiting never avoids Nefarian: at the Bulwark each faction must fight him alone, wherever its heroes stand and however
 * spent they are, and if both fall the campaign is a draw. An attack chosen while he is near can be made at full strength,
 * and a failed one still leaves both closing battles, so attacking grows more valuable with every region he advances.
 */
export const nefarianUrgency = (steps: number | undefined) => steps === undefined ? 0 : Math.max(0, 6 - steps) * 14;
/**
 * Against Nefarian a faction is short of time, not of turns (21. 11. 2026.). His sheet: "Every time an Event card is drawn, the
 * active faction must move him a number of regions equal to the Fate number ... When Nefarian reaches The Bulwark, the game
 * immediately ends. The stronger faction ... must immediately enter into combat with Nefarian as a group." Measured over eight
 * AI campaigns he arrived around turn 24 with both factions near level 3, and in five of them both fell. While he is on his way,
 * the experience of a quest therefore counts for more against everything else a character could do (NEFARIAN_HASTE), and a rest
 * for less (NEFARIAN_REST). Three other things were measured and left out because they slowed the factions down: the same
 * weight on a War's experience (two characters then stood on its posts turn after turn), taking fights at worse odds, and
 * drawing the next quest above the faction's level.
 */
export const NEFARIAN_HASTE = 1.5, NEFARIAN_REST = .8;
/** True while Nefarian is the Overlord and still on his way to the Bulwark. */
export const nefarianComing = (p: ContentPack, s: Pick<GameView, 'overlord'>) => nefarianSteps(p, s) !== undefined;
/** What looking at one of Kazzak's tokens is worth to a faction at its peak: nothing else is left for it to do but find him. */
export const CLUE_PEAK = 28;
type UpsetRound ={ hits: number; guard: number; wounds: number; hazard: number; heal: number };
/** Standard normal CDF (Abramowitz–Stegun 7.1.26). */
function normal(z: number) {
 const t = 1 / (1 + .3275911 * Math.abs(z) / Math.SQRT2);
 const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z / 2);
 return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}
/** Chance to finish the foe in some round while the party still stands, treating each die as an
 * independent success at `hit`. Hits must outpace regeneration; wounds vary with the guard dice. */
export function upsetChance(rounds: UpsetRound[], health: number, hp: number, hit: number) {
 let hits = 0, hitVariance = 0, taken = 0, takenVariance = 0, regenerated = 0, best = 0;
 for (const r of rounds) {
  hits += r.hits; hitVariance += r.hits * (1 - hit);
  taken += r.wounds; takenVariance += r.guard * (1 - hit) + r.hazard;
  const finish = normal((hits - health - regenerated + .5) / Math.sqrt(hitVariance + 1));
  const standing = normal((hp - taken - .5) / Math.sqrt(takenVariance + 1));
  best = Math.max(best, finish * standing);
  regenerated += r.heal;
 }
 return best;
}
const LATE_TIMINGS = ['after-pool', 'after-reroll', 'tokens', 'after-tokens', 'defense'];
const emptyBox = (): Boxes => ({ damage: 0, defense: 0, armor: 0, attrition: 0 });
/** Chance that one rolled die satisfies a Spot filter. */
function filterChance(d: Die, f: DiceFilter) {
 if (f.colors && !f.colors.includes(d.color)) return 0;
 const faces = Array.from({ length: 8 }, (_, i) => i + 1).filter(v => (!f.values || f.values.includes(v)) && (f.min === undefined || v >= f.min));
 return faces.length / 8;
}
/** Exact distribution of how many independent dice match, for small pools. */
function matchCounts(probabilities: number[]) {
 let dist = [1];
 for (const q of probabilities) { const next = new Array(dist.length + 1).fill(0); dist.forEach((v, m) => { next[m] += v * (1 - q); next[m + 1] += v * q; }); dist = next; }
 return dist;
}
type LateOption = { box: Boxes; cost: number; spot?: { filter: DiceFilter; count: number } };
/** A late option is plain token gains, optionally behind one Spot requirement. Anything else is left to live combat play. */
function lateOption(cost: number, effects: Effect[]): LateOption | undefined {
 const box = emptyBox(); let spot: LateOption['spot'];
 const add = (list: Effect[]): boolean => list.every(e => {
  if (e.op === 'token') { box[e.box] += e.amount; return true; }
  if (e.op === 'spot' && !spot) { spot = { filter: e.filter, count: e.count }; return add(e.effects); }
  // Cleansing and resource gains never make the option worse, so they do not hide its tokens.
  return (e.op === 'condition' && e.amount <= 0) || (e.op === 'resource' && e.amount > 0) || e.op === 'heal-pet';
 });
 return add(effects) && sum(Object.values(box)) > 0 ? { box, cost, spot } : undefined;
}
/** Expected tokens from powers that act after the pool is rolled: Spot bonuses, automatic token gains and
 * affordable token powers. The player picks the best realizable strength after seeing the dice. */
export function lateTokens(p: ContentPack, h: Hero, live: Die[], rule: string, energy: number): { box: Boxes; energy: number } {
 const total = emptyBox(); let spent = 0;
 for (const id of availableCards(p, h)) {
  const groups = new Map<string, LateOption[]>(), c = card(p, id);
  for (const a of c.abilities) {
   if (!LATE_TIMINGS.includes(a.timing) || a.condition || a.requires || a.reaction || a.freeIf) continue;
   if (a.effects.some(e => e.op === 'flag' || e.op === 'discard-self')) continue;
   // Same default payment as the reducer: unpaid powers cost their printed energy, talents and actives are free.
   const option = lateOption(a.cost ?? (c.type === 'active' || c.kind === 'talent' || c.kind === 'racial' ? 0 : c.energy), a.effects);
   if (!option || option.cost > energy - spent) continue;
   const key = a.usageGroup ?? a.id, list = groups.get(key) ?? [];
   list.push(option); groups.set(key, list);
  }
  for (const options of groups.values()) {
   const filters = [...new Set(options.filter(o => o.spot).map(o => JSON.stringify(o.spot!.filter)))];
   // Mixed Spot filters within one choice are rare; value only the plain options there.
   const filter = filters.length === 1 ? options.find(o => o.spot)!.spot!.filter : undefined;
   const dist = filter ? matchCounts(live.map(d => filterChance(d, filter))) : [1];
   let expected = emptyBox(), cost = 0;
   dist.forEach((chanceOfCount, matched) => {
    const usable = options.filter(o => !o.spot || (filter && o.spot.count <= matched));
    if (!usable.length) return;
    const best = usable.reduce((a, b) => sum(Object.values(b.box)) > sum(Object.values(a.box)) ? b : a);
    for (const k of Object.keys(expected) as (keyof Boxes)[]) expected[k] += best.box[k] * chanceOfCount;
    cost += best.cost * chanceOfCount;
   });
   if (rule === 'drake') expected = { ...expected, armor: 0 };
   for (const k of Object.keys(total) as (keyof Boxes)[]) total[k] += expected[k];
   spent += cost;
  }
 }
 return { box: total, energy: spent };
}
function oRule(p: ContentPack, s: State) { return p.creatures.find(c => c.id === s.enemies.find(e => e.id === s.battle?.enemies[0])?.creature)?.rule ?? 'none'; }

/**
 * `independent` names the characters this planner does not steer (a player's own, when it plans for the bots beside them). A party
 * may count on such a character only where he already stands: he can be invited to a challenge there, but nobody can make him travel.
 * `orders` is what the bots and the player agreed for this turn (ai/orders.ts): a bot with an order plans by it instead.
 */
export function createStrategy(pack: ContentPack, s: GameView, risk: number, independent: string[] = [], orders: Orders = {}) {
 const p = contentFor(pack, s);
 const nefarian = nefarianSteps(p, s), haste = nefarian === undefined ? 1 : NEFARIAN_HASTE;
 const routes = new Map<string, { cost: number; blocks: string[] }>(), forecasts = new Map<string, Forecast>(), plans = new Map<string, Plan | undefined>(), solos = new Map<string, Plan>(), settled = new Map<Faction, Map<string, Plan | undefined>>();
 const goals = new Map<Faction, Objective[]>();
 const way = (from: string, to: string, side: Faction) => {
  const key = `${side}:${from}:${to}`;
  if (!routes.has(key)) routes.set(key, route(p, s, from, to, side));
  return routes.get(key)!;
 };
 const distance = (from: string, to: string, side: Faction) => way(from, to, side).cost;
 const targets = (side: Faction) => { if (!goals.has(side)) goals.set(side, objectives(p, s, side)); return goals.get(side)!; };
 /** How heavily a character weighs a lost fight and lost health: the table's weight, by the stance the party agreed for it. */
 const riskOf = (id: string) => risk * stanceRisk(orders[id]);
 const forecast = (o: Objective, party: Hero[]): Forecast => {
  const key = JSON.stringify([o.id, o.region, party.map(h => [h.id, h.health, h.energy, h.curse, h.stun, h.slots, h.talents])]);
  if (forecasts.has(key)) return forecasts.get(key)!;
  const frame = encounterState(p, s, o, party), profiles = party.map(h => profile(p, frame, h));
  const hp = sum(party.map(h => h.health + sum(Object.values(h.pets)) * .8));
  let foes = o.boss ? [stats(p, frame)] : o.enemies.map(e => stats(p, frame, e.id));
  if (o.pvp) {
   const opponents = s.heroes.filter(h => o.pvp!.includes(h.id));
   foes = [{ health: sum(opponents.map(h => h.health)), attack: sum(opponents.map(h => h.level + 2)), threat: Math.max(...opponents.map(h => h.level)) + 2 }];
  }
  const rule = oRule(p, frame), initialHealth = sum(foes.map(e => e.health)), threat = Math.max(...foes.map(e => e.threat));
  const energy = party.map(h => h.energy), history: UpsetRound[] = [];
  // Measured against real AI-played Overlord fights: parties bank about 1.13–1.23× the forecast tokens,
  // because a short boss fight rewards emptying energy in round one and chaining powers (e.g. an 8 converter
  // feeding a Spot bonus). Ordinary fights keep the unscaled estimate.
  const commitment = o.boss ? BOSS_COMMITMENT : 1, event = p.events.find(e => e.id === o.boss)?.boss?.combat;
  let stored = 0, wounds = 0, round = 0, totalDamage = 0;
  const kill = () => { foes = foes.filter(e => { if (stored + 1e-6 < e.health) return true; stored -= e.health; return false; }); };
  foes.sort((a, b) => a.health - b.health);
  while (foes.length && round < 7) {
   round++;
   const boxes = { damage: 0, defense: 0, armor: 0, attrition: 0 };
   let hazard = 0;
   profiles.forEach((a, i) => {
    const sustain = a.energy <= energy[i] ? 1 : .5;
    energy[i] = Math.max(0, energy[i] - a.energy);
    for (const k of Object.keys(boxes) as (keyof Boxes)[]) boxes[k] += a.box[k] * sustain * commitment;
    hazard += a.hazard;
   });
   wounds += hazard;
   // Spilskin: "Before resolution, remove all attrition tokens." The forecast counted them as hits (measured 25. 11. 2026.:
   // parties it gave 31% and 71% against him won 21% and 58%).
   if (event === 'spilskin') boxes.attrition = 0;
   // A long fight with an Overlord or a boss: the party empties its energy in the first round, and what it blocks with falls.
   // Measured against Nefarian (25. 11. 2026.): a party of three at level 4 blocked 9.2, 6.3 and 4.8 of his 18 in rounds one to
   // three, where this forecast counted the same guard every round, gave it 63–92% and it won 3 of 100 fights.
   const hits = boxes.damage + boxes.defense + boxes.attrition, guard = (boxes.defense + boxes.armor) * (o.boss && round > 1 ? LATE_GUARD : 1);
   totalDamage += hits;
   stored += boxes.damage; kill();
   if (!foes.length) break;
   const struck = Math.max(0, sum(foes.map(e => e.attack)) - guard);
   wounds += struck;
   stored += boxes.defense + boxes.attrition; kill();
   // Borelgore takes 2 ranged hits away at the start of every round: of what is carried over, as the others do at its end.
   const heal = o.boss === 'kelthuzad' ? s.heroes.length : event === 'dungin' ? 4 : event === 'zaeldarr' || event === 'boregore' ? 2 : event === 'daecris' ? 3 * party.length : rule === 'crusader' ? foes.length : rule === 'worgen' ? foes.length * 2 : rule === 'infernal' ? 3 : 0;
   history.push({ hits, guard, wounds: hazard + struck, hazard, heal: foes.length ? heal : 0 });
   if (foes.length) stored = Math.max(0, stored - heal);
  }
  // Measured (25. 11. 2026.): 805 fights taken from AI campaigns, each fought ten times over with different dice, beside what
  // this forecast said of them. A party took about four fifths of the wounds forecast: it heals and blocks as the round goes,
  // and dice that roll well end the fight a round sooner. With the forecast wounds, fights given 30–50% were won 54% of the
  // time and those given 50–70% were won 69%; with four fifths of them the forecast's error (Brier) falls from .0255 to .0198.
  // An Overlord's or a boss's fight keeps its own measure (BOSS_COMMITMENT).
  if (!o.boss) wounds *= WOUNDS_TAKEN;
  const margin = hp - wounds;
  let win = (foes.length ? .02 : 1) / (1 + Math.exp(-margin / Math.max(1.5, hp * .22)));
  // The average roll may never finish a regenerating boss, yet hot dice still can. Value that real chance.
  if (foes.length) win = Math.max(win, upsetChance(history, initialHealth, hp, chance(threat)));
  // A pooled party must not hide a fragile member likely to die to their own dice.
  if (profiles.some((v, i) => v.hazard >= party[i].health)) win *= .5;
  const result = { win, wounds, rounds: round, damage: totalDamage / Math.max(1, round), health: initialHealth };
  forecasts.set(key, result); return result;
 };
 /**
  * The blue creatures of a region, as the fights they are (21. 11. 2026.). Whoever ends a move where they stand must challenge
  * them with his next action, cannot leave, and his faction cannot end its actions until he has (rules/game.ts > actionable).
  * A plan for anything in such a region, a quest's creature, a War's post or one of Kazzak's tokens, is a plan to win that fight
  * first. Plans did not count it: in one measured campaign a faction of level 1 walked into the same Naga for thirty turns, each
  * character alone, to hold a region for a War, and ended the campaign at level 1.
  */
 const guards = (region: string, side: Faction) => targets(side).filter(o => o.region === region && o.enemies[0]?.color === 'blue');
 /** The fight a party has to win to stand in a region: undefined where nothing guards it. Several groups are fought one after another. */
 const guardFight = (region: string, party: Hero[]): Forecast | undefined => {
  const fights = guards(region, faction(p, party[0].id)).map(o => forecast(o, party));
  return fights.length ? { win: fights.reduce((n, v) => n * v.win, 1), wounds: sum(fights.map(v => v.wounds)), rounds: sum(fights.map(v => v.rounds)), damage: fights[0].damage, health: sum(fights.map(v => v.health)) } : undefined;
 };
 /** The least chance against a region's guards for which a character walks in. */
 const GUARD_ODDS = .6;
 // A faction is at its peak when every one of its characters is level 5. More quests then bring gold and items but no growth, and
 // waiting cannot improve the odds against the Overlord: the whole faction together makes its attempt.
 const peak = (party: Hero[]) => party.every(h => h.level === 5);
 const lastStand = (o: Objective, party: Hero[]) => o.boss === s.overlord.id && peak(party) && party.length === s.heroes.filter(a => faction(p, a.id) === faction(p, party[0].id)).length;
 /**
  * What looking at one of Kazzak's tokens is worth (21. 11. 2026.). His sheet: "At any time, a character in the same region as a
  * Lord Kazzak Overlord token may reveal the identity of the token to his faction." It costs the walk and nothing else, and a
  * faction that has not found him cannot fight him however strong it is. It was worth 7 to a character of level 3 and nothing
  * below: measured, factions looked at two or three tokens in thirty turns and most never learned where he was. It is now worth
  * something at every level, more as the faction grows and as fewer tokens are left to look at, and everything at its peak.
  */
 const clueWorth = (side: Faction) => {
  const team = s.heroes.filter(a => faction(p, a.id) === side), open = targets(side).filter(o => o.clue).length;
  if (!open) return 0;
  return (peak(team) ? CLUE_PEAK : 3 + sum(team.map(a => a.level)) / Math.max(1, team.length) * 1.6) * (1 + 1 / open);
 };
 /**
  * Who looks at which token: each character of the side that these bots steer takes the nearest token nobody nearer has taken,
  * so that three characters walk to three tokens. A character with something better to do leaves its token for later.
  */
 const errands = new Map<Faction, Map<string, string>>();
 const errand = (h: Hero) => {
  const side = faction(p, h.id);
  if (!errands.has(side)) {
   const seekers = s.heroes.filter(a => faction(p, a.id) === side && a.health > 0 && !independent.includes(a.id) && orders[a.id]?.mode !== 'follow' && !preparing(orders[a.id]));
   const pairs = seekers.flatMap(a => targets(side).filter(o => o.clue).map(o => ({ hero: a.id, region: o.region, d: distance(a.location, o.region, side) })))
    .sort((a, b) => a.d - b.d || a.hero.localeCompare(b.hero) || a.region.localeCompare(b.region));
   const taken = new Map<string, string>(), regions = new Set<string>();
   for (const v of pairs) if (!taken.has(v.hero) && !regions.has(v.region)) { taken.set(v.hero, v.region); regions.add(v.region); }
   errands.set(side, taken);
  }
  return errands.get(side)!.get(h.id);
 };
 /**
  * What the Events on the table pay for blue creatures (24. 11. 2026.; rules/event-rewards.ts). Bots counted every blue creature
  * for 3 whatever was in play: Ears of the Scourge (1 XP each and gold for half its attack), The Winds of Plague (2 XP each in the
  * Plaguelands) and Cleanse the Land (4 gold and 2 XP for every character of the first faction to bring down an attack of 10).
  */
 const blueBonus = (o: Objective, party: Hero[]) => {
  const blue = o.enemies.filter(e => e.color === 'blue'), attack = (e: Enemy) => p.creatures.find(c => c.id === e.creature)?.stats.blue.attack ?? 0, table = s as unknown as State;
  const ears = activeEvent(p, table, 'ears'), winds = activeEvent(p, table, 'winds'), cleanse = activeEvent(p, table, 'cleanse'), side = faction(p, party[0].id);
  const counted = winds ? blue.filter(e => plagued(p, e.region)) : ears ? blue : [];
  let worth = counted.length * (winds ? 2 : 1) * 2.8 + (ears ? sum(counted.map(e => Math.floor(attack(e) / 2))) * .45 : 0);
  if (cleanse) { const team = s.heroes.filter(a => faction(p, a.id) === side), have = sum((cleanse.trophies?.[side] ?? []).map(attack)); worth += Math.min(1, sum(blue.map(attack)) / Math.max(1, 10 - have)) * (sum(team.map(a => a.level === 5 ? 0 : 2)) * 2.8 + team.length * 4 * .45); }
  return worth;
 };
 /**
  * A character that stands with blue creatures has to fight them with its next action, alone if nobody is beside it (25. 11. 2026.).
  * Measured over twelve campaigns: thirteen such fights were fought by characters the forecast gave less than an even chance,
  * and four of them were won. Some stood there because a new quest laid the creatures at their feet; others had walked in
  * counting on an ally whose plan then changed. To an ally who can still get there this turn with an action to spare, joining
  * that fight is worth the defeat it spares: the chance of losing it alone, times what a lost fight costs.
  */
 const stuckWith = (o: Objective, side: Faction) => o.enemies[0]?.color === 'blue' ? s.heroes.filter(a => faction(p, a.id) === side && a.health > 0 && a.location === o.region) : [];
 const relief = (o: Objective, party: Hero[]) => {
  const there = stuckWith(o, faction(p, party[0].id)).filter(a => party.some(v => v.id === a.id));
  if (!there.length || there.length === party.length) return 0;
  return (1 - forecast(o, there).win) * (18 + there.length * 5);
 };
 const rewardValue = (o: Objective, party: Hero[]) => {
  if (o.clue) return clueWorth(faction(p, party[0].id));
  // Urgency grows toward the end of a 30-turn game; in Defeat the Overlord it grows with each extra lap instead.
  if (o.boss === s.overlord.id) return 65 + (!s.variants?.overlordOnly ? s.turn * .7 : ((s.lap ?? 1) - 1) * 21 + ((s.lap ?? 1) > 1 ? s.turn * .7 : 0)) + nefarianUrgency(nefarian) + (lastStand(o, party) ? PEAK_URGENCY : 0);
  // The opposing party itself: under Mounting Hatreds the first faction to win a PvP fight is paid for each victorious participant.
  if (o.pvp && !o.bounty) { const feud = activeEvent(p, s as unknown as State, 'hatreds'), strong = feud && sum(s.heroes.filter(a => faction(p, a.id) === faction(p, party[0].id)).map(a => a.xp)) >= sum(s.heroes.filter(a => faction(p, a.id) !== faction(p, party[0].id)).map(a => a.xp)); return 5 + (feud ? party.length * ((strong ? 1 : 2) * 2.8 + (strong ? 8 : 4) * .45) : 0); }
  if (!o.reward) return o.enemies.some(e => e.color === 'blue') ? 3 + blueBonus(o, party) + relief(o, party) : 5;
  // A bounty pays every character of the faction, whoever fought.
  if (o.bounty) { const team = s.heroes.filter(a => faction(p, a.id) === faction(p, party[0].id)); return 5 + sum(team.map(a => a.level === 5 ? 0 : o.reward!.xp)) * 2.8 + (team.some(a => a.level < 5 && a.xp + o.reward!.xp >= p.xp[a.level]) ? 3 : 0); }
  const q = p.quests.find(q => q.id === o.quest), r = o.reward;
  const left = q ? s.enemies.filter(e => e.quest === q.id).length : o.enemies.length;
  const fraction = o.enemies.length ? Math.min(1, o.enemies.length / Math.max(1, left)) : 1;
  const xp = sum(party.map(h => h.level === 5 ? 0 : Math.max(0, r.xp / party.length - Math.max(0, h.level - (q?.level ?? h.level)))));
  const levelUp = party.some(h => h.level < 5 && h.xp + r.xp / party.length >= p.xp[h.level]) ? 3 * haste : 0;
  return (5 + xp * 2.8 * haste + r.gold * .45 + r.items.length * 3 + (r.special?.length ?? 0) * 3 + levelUp) * fraction * (peak(party) ? PEAK_QUESTS : 1);
 };
 const value = (o: Objective, party: Hero[], f = forecast(o, party), risk = riskOf(party[0].id)) => {
  // The forecast of an Overlord fight has been wrong by half in both directions (a party given 9% won at its first attempt). A whole
  // faction at its peak therefore counts on at least PEAK_FLOOR, and a lost attempt costs it time, not standing.
  const final = lastStand(o, party), win = final ? Math.max(f.win, PEAK_FLOOR / Math.max(1, risk)) : f.win;
  return win * rewardValue(o, party) - (1 - win) * (18 + party.length * 5) * risk * (final ? .3 : 1) - Math.min(f.wounds, final ? 30 : Infinity) * .32 * risk - party.length * .8;
 };
 const assignments = new Map<Faction, WarPost[]>();
 /** The War the side goes for: the two characters who reach its regions soonest, and what holding them is worth. */
 /** What a bot's own agreement holds it to: the objective named for it while that stands on the board, or no fight at all
  *  (ai/orders.ts > PREPARE). No other bot counts on it for anything else. */
 const bound = (a: Hero) => { const o = orders[a.id]; return o?.target && o.mode !== 'follow' && (o.target === PREPARE || !!posted(a) || targets(faction(p, a.id)).some(t => targetKey(t) === o.target)) ? o.target : undefined; };
 /** The War's region the party named for a bot (ai/orders.ts > warPost), while that War is on. */
 const posted = (a: Hero) => { const o = orders[a.id], t = o && o.mode !== 'follow' ? postOf(o.target) : undefined, war = t && (s.wars ?? []).find(w => w.id === t.war && w.regions.includes(t.region)); return war ? { war, region: t!.region } : undefined; };
 const posts = (side: Faction): WarPost[] => {
  if (assignments.has(side)) return assignments.get(side)!;
  const team = s.heroes.filter(a => faction(p, a.id) === side && a.health > 0), result: WarPost[] = [];
  const total = (f: Faction) => sum(s.heroes.filter(a => faction(p, a.id) === f).map(a => a.xp)), lead = total(side) - total(side === 'horde' ? 'alliance' : 'horde');
  for (const war of s.wars ?? []) {
   const r = lead >= 0 ? war.reward : war.weakReward ?? war.reward, each = war.perHero ? 1 : 1 / Math.max(1, team.length);
   const xp = sum(team.map(a => a.level === 5 ? 0 : r.xp * each)), levelUp = team.some(a => a.level < 5 && a.xp + r.xp * each >= p.xp[a.level]) ? 3 : 0;
   const value = (5 + xp * 2.8 + r.gold * each * team.length * .45 + levelUp) * (peak(team) ? PEAK_QUESTS : 1) - 1.6;
   let chosen: WarPost | undefined;
   // A region the party named for a bot is that bot's: nobody else is told off for it, and the bot for nothing else.
   const named = war.regions.map(r => team.find(a => { const v = posted(a); return v?.war.id === war.id && v.region === r; })?.id);
   for (const a of team) for (const b of team) {
    if (a.id === b.id || committed(orders, a.id) || committed(orders, b.id) || bound(a) && named[0] !== a.id || bound(b) && named[1] !== b.id) continue;
    if (named[0] && named[0] !== a.id || named[1] && named[1] !== b.id) continue;
    // A character these bots do not steer holds a region only if he already stands in it.
    if (independent.includes(a.id) && a.location !== war.regions[0] || independent.includes(b.id) && b.location !== war.regions[1]) continue;
    const ta = Math.ceil(distance(a.location, war.regions[0], side) / 2), tb = Math.ceil(distance(b.location, war.regions[1], side) / 2);
    if (ta > 6 || tb > 6) continue;
    // A post with blue creatures in it is held only by a character who can clear them alone: he fights them the moment he arrives.
    // (A region the party named for a bot is its own to see to: the council says what stands there.)
    if (([[a, war.regions[0], named[0]], [b, war.regions[1], named[1]]] as [Hero, string, string | undefined][]).some(([who, at, told]) => !told && who.location !== at && (guardFight(at, [who])?.win ?? 1) < GUARD_ODDS)) continue;
    const wait = Math.max(0, ta - a.actions, tb - b.actions), cost = wait * 100 + ta + tb;
    if (!chosen || cost < chosen.cost) chosen = { id: war.id, label: p.events.find(e => e.id === war.id)?.name ?? 'the War', value, wait, cost, holders: [{ hero: a.id, region: war.regions[0], travel: ta }, { hero: b.id, region: war.regions[1], travel: tb }], ...(named.some(Boolean) ? { agreed: true } : {}) };
   }
   if (chosen) result.push(chosen);
  }
  // Three characters can hold one War at a time: the side goes for the one that pays best for the walk, so that nobody waits in a
  // region for a partner who has gone to another War.
  const worth = (v: WarPost) => (v.value - v.wait * .9) / (1 + sum(v.holders.map(h => h.travel)) * .65);
  const best = result.sort((a, b) => Number(!!b.agreed) - Number(!!a.agreed) || worth(b) - worth(a) || a.id.localeCompare(b.id)).slice(0, 1);
  assignments.set(side, best); return best;
 };
 /**
  * "Come with me": the bot's place is beside the player's character. What stands where he stands is fought at his side; where
  * nothing stands, keeping him company is the plan, so that the two are together when he finds something to fight.
  */
 const escort = (h: Hero): Plan | undefined => {
  const side = faction(p, h.id), leader = leaderOf(s, h, orders[h.id], (from, to) => distance(from, to, side));
  if (!leader) return undefined;
  const travel = Math.ceil(distance(h.location, leader.location, side) / 2);
  const beside = s.heroes.filter(a => faction(p, a.id) === side && a.id !== h.id && a.id !== leader.id && a.health > 0 && a.location === leader.location);
  let best: Plan | undefined;
  for (const o of targets(side).filter(o => o.region === leader.location && !o.clue)) {
   for (let mask = 0; mask < 1 << beside.length; mask++) {
    const party = [h, leader, ...beside.filter((_, i) => mask & (1 << i))];
    const f = forecast(o, party), score = value(o, party, f) / (1 + travel * .65);
    if (!best || score > best.score) best = { objective: o, party: party.map(a => a.id), score, travelActions: travel, forecast: f, following: leader.id };
   }
  }
  // A fight too hard for the two of them is no reason to leave his side.
  if (best && best.score >= ESCORT_WORTH) return best;
  return { objective: { id: `escort:${leader.id}`, region: leader.location, label: p.characters.find(c => c.id === leader.id)?.name.split(' ')[0] ?? leader.id, enemies: [], escort: leader.id },
   party: [h.id, leader.id], score: ESCORT_WORTH, travelActions: travel, forecast: { win: 1, wounds: 0, rounds: 0, damage: 0, health: 0 }, following: leader.id };
 };
 /**
  * What a character would go for by its own count: its best fight, with whichever allies would make it winnable. Nothing here
  * makes those allies come (see `plan`). `free` asks what it would do were no War on: what a War's post has to be worth more than.
  */
 const own = (h: Hero, free = false): Plan | undefined => {
 const key = JSON.stringify([h.id, h.location, h.health, h.energy, h.actions, free]);
 if (plans.has(key)) return plans.get(key);
  const side = faction(p, h.id), allies = s.heroes.filter(a => faction(p, a.id) === side && a.id !== h.id && a.health > 0);
  const order = orders[h.id], partner = (id: string) => !!order?.partners.includes(id);
  if (order?.mode === 'follow') { const kept = escort(h); plans.set(key, kept); return kept; }
  // Told to rest and resupply: no objective this turn.
  if (preparing(order)) { plans.set(key, undefined); return undefined; }
  // A War's region the party named for this bot: it goes there and holds it. Who holds the other is whoever was told off with
  // it, or else the ally nearest to that region: the party said it would see to it.
  const mine = posted(h);
  if (mine) {
   const told = posts(side).find(v => v.id === mine.war.id), other = mine.war.regions.find(r => r !== mine.region)!;
   const partner = told?.holders.find(v => v.hero !== h.id)?.hero ?? allies.find(a => { const v = posted(a); return v?.war.id === mine.war.id && v.region === other; })?.id ?? [...allies].sort((a, b) => distance(a.location, other, side) - distance(b.location, other, side) || a.id.localeCompare(b.id))[0]?.id ?? h.id;
   const held: Plan = { objective: { id: mine.war.id, region: mine.region, label: p.events.find(e => e.id === mine.war.id)?.name ?? 'the War', enemies: [], war: { partner, other } }, party: [h.id, partner],
    score: Math.max(1, told ? (told.value - told.wait * .9) / (1 + sum(told.holders.map(v => v.travel)) * .65) : 1), travelActions: Math.ceil(distance(h.location, mine.region, side) / 2), forecast: { win: 1, wounds: 0, rounds: 0, damage: 0, health: 0 }, pinned: true };
   plans.set(key, held); return held;
  }
  // The objective the party named for this bot, while it is still on the board.
  const pin = order?.target ? targets(side).find(o => targetKey(o) === order.target) : undefined;
  // "I go with you": the player's characters come along, so the bot plans for them as for its own, and never without one of them.
  const leading = order?.mode === 'lead' && allies.some(a => partner(a.id));
  // Whom a plan may count on. A bot going its own way counts on no player's character, and no bot counts on one that is spoken for.
  const friends = leading ? allies.filter(a => partner(a.id)) : allies.filter(a => !committed(orders, a.id) && !(order && independent.includes(a.id)));
  // Going its own way, a bot leaves alone what stands where a player's character is: that fight is his.
  const taken = order && !leading ? new Set(allies.filter(a => independent.includes(a.id)).map(a => a.location)) : undefined;
  // An ally's named objective that counts on this bot: it comes along, so that the fight is taken by the party the council named.
  if (!pin && !leading) for (const a of allies) {
   if (!bound(a) || bound(a) === PREPARE || !friends.includes(a)) continue;
   const theirs = own(a);
   // (A War's post is not a place to join: the one who holds the other region is told off for it below.)
   if (theirs?.pinned && !theirs.objective.war && theirs.party.includes(h.id)) { const called = { ...theirs, travelActions: Math.ceil(distance(h.location, theirs.objective.region, side) / 2), called: a.id }; plans.set(key, called); return called; }
  }
  let best: Plan | undefined, alone: Plan | undefined;
  const eligible=targets(side).filter(o=>{
   // Kazzak's tokens are looked at, not fought: a character of any level can do that, and each goes to the one told off for it.
   if (o.clue) return o.region === h.location || errand(h) === o.region;
   if (o.boss && !o.reward && h.level < 3) return false;
   if (taken?.has(o.region) && o.region !== h.location) return false;
   // Blue creatures are gone for only where they stand in the way, unless an Event on the table pays for them.
   return o.enemies[0]?.color !== 'blue' || o.region === h.location || s.enemies.some(e => e.region === o.region && e.faction === side) || blueBonus(o, [h]) > 0
    // An ally stands with them and must fight them this turn: worth going to while one Travel action still reaches it and
    // leaves an action to fight with. (Regions, not the planner's distance, which counts blue creatures as a longer way.)
    || stuckWith(o, side).length > 0 && h.actions > 1 && (distances(p, h.location)[o.region] ?? 9) <= 2;
  }).sort((a,b)=>distance(h.location,a.region,side)-distance(h.location,b.region,side));
  // A named objective is the only one considered: with whom it is taken is still worked out below.
  for (const o of pin ? [pin] : candidateObjectives(eligible, s.overlord.id)) {
   const d = distance(h.location, o.region, side);
   for (let mask = leading ? 1 : 0; mask < 1 << friends.length; mask++) {
    const party = [h, ...friends.filter((_, i) => mask & (1 << i))];
    if (o.clue && party.length > 1) continue;
    // An ally with an agreement of its own fights for what was named for it, and one told to rest fights for nothing.
    if (party.some(a => a.id !== h.id && bound(a) && bound(a) !== targetKey(o))) continue;
    if (!leading && party.some(a => a.id !== h.id && independent.includes(a.id) && a.location !== o.region)) continue;
    const travels = party.map(a => Math.ceil(distance(a.location, o.region, side) / 2));
    if (travels.some((t,i) => t > 6 || (!s.variants?.overlordOnly && t+1>party[i].actions+2*Math.floor((30-s.turn)/2)))) continue;
    const wait = Math.max(...travels.map((t, i) => Math.max(0, t + 1 - party[i].actions)));
    // Blue creatures on the way are fought by whoever walks that way: those of the party who set out from where this character
    // stands, together. A way they would likely lose is no way to this objective.
    const company = party.filter(a => a.location === h.location);
    if (way(h.location, o.region, side).blocks.some(at => (guardFight(at, company)?.win ?? 1) < GUARD_ODDS)) continue;
    const own = o.clue ? { win: 1, wounds: 0, rounds: 0, damage: 0, health: 0 } : forecast(o, party);
    // What stands in the region besides is fought first: the plan is worth the chance of winning both.
    const guard = o.enemies[0]?.color === 'blue' ? undefined : guardFight(o.region, party);
    const f = guard ? { ...own, win: own.win * guard.win, wounds: own.wounds + guard.wounds, rounds: own.rounds + guard.rounds } : own;
    const score = (value(o, party, f) - wait * .9) / (1 + sum(travels) * .65) - Math.max(0, d - 8) * .2;
    if (!best || score > best.score) best = { objective: o, party: party.map(h => h.id), score, travelActions: Math.ceil(d / 2), forecast: f, ...(leading ? { leading: party.slice(1).map(a => a.id) } : {}) };
    // The best fight the character can take by itself: what it falls back on when the allies it counted on go elsewhere.
    if (party.length === 1 && !o.clue && (!alone || score > alone.score)) alone = { objective: o, party: [h.id], score, travelActions: Math.ceil(d / 2), forecast: f };
   }
  }
  // What the party named is what the bot does, however it rates it. Where no party can reach it in time, the bot chooses for itself.
  if (pin && best) { best = { ...best, pinned: true }; plans.set(key, best); return best; }
  if (pin) { const unbound = createStrategy(pack, s, risk, independent, { ...orders, [h.id]: { ...order!, target: undefined } }).plan(h, free); plans.set(key, unbound); return unbound; }
  // Nothing worth leading the party to: the bot stays with the player's character instead of waiting where it stands.
  if (leading) { if (!(best && best.score > WORTH_WALKING)) { const kept = escort(h); if (kept) best = { ...kept, joined: true }; } plans.set(key, best); return best; }
  // A War asks for no fight: two characters standing in its two regions when the enemy's turn ends win its reward for every
  // character of the faction. Each War has one pair told off for it, so that both walk to the same War and to different regions.
  for (const post of free ? [] : posts(side)) {
   const stand = post.holders.find(v => v.hero === h.id);
   if (!stand) continue;
   const other = post.holders.find(v => v.hero !== h.id)!, score = (post.value - post.wait * .9) / (1 + (stand.travel + other.travel) * .65);
   // A War is held by two or not at all (24. 11. 2026.). Each holder used to weigh it against its own alternatives alone: where
   // one of them had something better to do, the other stood on its post and passed, turn after turn. A post is now taken only
   // if the other holder takes his too: he is a player's character already standing there, or the party named his region for
   // him, or the War is worth more to him than what he would do without it.
   const partner = s.heroes.find(a => a.id === other.hero)!, agreed = !!posted(partner), rival = independent.includes(partner.id) || agreed ? undefined : own(partner, true);
   if (rival && rival.score >= score) continue;
   if (!best || score > best.score || agreed) best = { objective: { id: post.id, region: stand.region, label: post.label, enemies: [], war: { partner: other.hero, other: other.region } }, party: [h.id, other.hero], score, travelActions: stand.travel, forecast: { win: 1, wounds: 0, rounds: 0, damage: 0, health: 0 }, ...(agreed ? { pinned: true, called: partner.id } : {}) };
  }
  // Going its own way, a bot that can win nothing alone used to stand in town for the rest of the campaign: a lone character of
  // level 1 or 2 has no fight worth walking to, and "alone" forbade it the player's company. It now joins the player's
  // character until there is something it can take on by itself.
  if (order?.mode === 'alone' && !(best && best.score > WORTH_WALKING)) { const kept = escort(h); if (kept) best = { ...kept, joined: true }; }
  // An opportunity to look at one of Kazzak's tokens (21. 11. 2026.): the token told off for this character, when going by it
  // costs at most one Travel action more than going straight to what it was going for. The look itself is free.
  const token = targets(side).find(o => o.clue && o.region === errand(h));
  if (token && best && !best.objective.clue && !best.following && best.score > WORTH_WALKING && !lastStand(best.objective, best.party.map(id => s.heroes.find(a => a.id === id)!))) {
   const trip = (from: string, to: string) => Math.ceil(distance(from, to, side) / 2), direct = trip(h.location, best.objective.region);
   const via = trip(h.location, token.region) + trip(token.region, best.objective.region);
   if (via - direct <= 1 && (guardFight(token.region, [h])?.win ?? 1) >= GUARD_ODDS)
    best = { objective: token, party: [h.id], score: best.score, travelActions: trip(h.location, token.region), forecast: { win: 1, wounds: 0, rounds: 0, damage: 0, health: 0 }, onTheWay: best.objective.war || best.objective.escort || best.objective.bounty ? best.objective.label : best.objective.boss ? best.objective.label : best.objective.quest ? `the quest “${best.objective.label}”` : `the ${best.objective.label}` };
  }
  if (alone) solos.set(key, alone);
  plans.set(key, best); return best;
  };
  /**
   * What a character goes for, once the plans of its side agree (25. 11. 2026.). Each character counts its best fight with the
   * allies that would make it winnable, and nothing made those allies come. In one measured campaign a mage of level 2 walked to a
   * quest it had counted with the warrior, who had counted another with the shaman; it could not enter the region alone, and
   * passed both actions of twelve turns running. Of 72 characters in twelve campaigns, three ended with 10 experience or less.
   *
   * The side's plans are settled together, the one worth most first. It stands if any of the allies it counts on stands there,
   * goes there already, or is still free: those who are free are called to it, and go after the character whose plan it is. A
   * character left without the party it counted on takes the best fight it can win by itself, or else goes after its nearest
   * ally and fights at its side. Plans a party agreed with a player (ai/orders.ts), a War's posts and Kazzak's tokens stand as
   * they are, and a side with a player's character on it is not settled here at all: it agrees its plans with him.
   */
  const plan = (h: Hero, free = false): Plan | undefined => {
   const side = faction(p, h.id), now = s.heroes.find(a => a.id === h.id);
   // A side with a player's character on it agrees its plans with him; and a character asked about as it does not stand is counted alone.
   if (free || !now || now.location !== h.location || now.health !== h.health || now.energy !== h.energy || now.actions !== h.actions || s.heroes.some(a => faction(p, a.id) === side && (orders[a.id] || independent.includes(a.id)))) return own(h, free);
   if (!settled.has(side)) settled.set(side, settle(side));
   return settled.get(side)!.get(h.id);
  };
  const settle = (side: Faction) => {
   const team = s.heroes.filter(a => faction(p, a.id) === side && a.health > 0), raw = new Map(team.map(a => [a.id, own(a)] as const)), final = new Map<string, Plan | undefined>();
   // A fight to be had by a party: a War's posts and Kazzak's tokens stand as they are.
   const fight = (t?: Plan): t is Plan => !!t && !t.objective.war && !t.objective.escort && !t.objective.clue && !t.following && !t.pinned;
   // Blue creatures are fought by whoever stands with them, this turn: nobody is called to them from elsewhere (see `relief`).
   const open = (t: Plan, x: Hero) => t.objective.enemies[0]?.color !== 'blue' || t.objective.region === x.location;
   const after = (t: Plan, x: Hero, lead: string): Plan => ({ ...t, party: [...new Set([...t.party, x.id])], travelActions: Math.ceil(distance(x.location, t.objective.region, side) / 2), after: lead });
   const order = [...team].sort((a, b) => (raw.get(b.id)?.score ?? -Infinity) - (raw.get(a.id)?.score ?? -Infinity) || a.id.localeCompare(b.id));
   for (const x of order) {
    if (final.has(x.id)) continue;
    const t = raw.get(x.id);
    if (!fight(t) || t.party.length < 2) { if (t) final.set(x.id, t); continue; }
    // Who of the party it counted on comes: one who stands there, one already going there, one still free to be called.
    const comes = t.party.filter(id => id !== x.id).map(id => team.find(a => a.id === id)).filter((a): a is Hero => !!a && (a.location === t.objective.region || (final.has(a.id) ? final.get(a.id)?.objective.region === t.objective.region : open(t, a) && (fight(raw.get(a.id)) || !raw.get(a.id)))));
    if (!comes.length) continue;
    final.set(x.id, t);
    for (const a of comes) if (!final.has(a.id)) final.set(a.id, raw.get(a.id)?.objective.region === t.objective.region ? raw.get(a.id) : after(t, a, x.id));
   }
   // Left without the party it counted on: the best fight it can win by itself, or else its nearest ally's.
   for (const x of order) {
    if (final.has(x.id)) continue;
    const solo = solos.get(JSON.stringify([x.id, x.location, x.health, x.energy, x.actions, false]));
    const near = [...team].filter(a => a.id !== x.id && fight(final.get(a.id)) && open(final.get(a.id)!, x)).sort((a, b) => distance(x.location, a.location, side) - distance(x.location, b.location, side) || a.id.localeCompare(b.id))[0];
    final.set(x.id, solo && solo.score > WORTH_WALKING ? solo : near ? after(final.get(near.id)!, x, near.id) : raw.get(x.id));
   }
   return final;
  };
  /** Whether one of Kazzak's tokens that this side has not looked at lies in a region. */
 const clueAt = (region: string, side: Faction) => targets(side).some(o => o.clue && o.region === region);
 return { distance, targets, forecast, rewardValue, value, plan, own, lastStand, clueAt, guardFight, GUARD_ODDS };
}
