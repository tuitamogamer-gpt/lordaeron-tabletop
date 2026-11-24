import { character, contentFor, faction } from '../rules/common.js';
import type { ContentPack } from '../rules/model.js';
import type { GameView } from '../rules/view.js';
import { ORDER_MODES, PREPARE, targetKey, warPost, type OrderMode, type Orders } from './orders.js';
import type { Difficulty } from './planner.js';
import { createStrategy, routeDistance, type Objective, type Plan } from './strategy.js';

/** What a bot would do under one agreement, in a line the council can show, and where on the map that is. */
export interface Proposal { mode: OrderMode; text: string; region?: string; risk?: 'low' | 'moderate' | 'high'; party: string[]; score: number;
 /** Under this agreement the bot found nothing to do by it and stays with the player's character instead. */
 joined?: boolean }
/**
 * An objective the party can name for a bot that goes its own way or leads: `key` is what the order then holds (ai/orders.ts).
 * `own` is the one the bot chooses when nothing is named; `prepare` is to take no fight this turn.
 */
export interface TargetOption { key: string; text: string; region?: string; risk?: 'low' | 'moderate' | 'high'; own?: boolean; prepare?: boolean;
 /** Something the table itself puts up (24. 11. 2026.): a War's region to hold, the bounty on an opposing character, one of Kazzak's tokens to look at. */
 table?: 'war' | 'bounty' | 'token';
 /** For those: how many Travel actions away it is, so that the council can say who is best placed for it. */
 travel?: number;
 /** What stands in the way of it: blue creatures in the region that the bot would likely lose to alone. */
 warning?: string }
/** How many objectives besides the bot's own the council offers under one agreement. */
export const TARGET_CHOICES = 3;
/**
 * One bot's side of the council: its plan under each agreement, the one it would choose itself, and for the agreements under
 * which it has an objective of its own (alone, lead) the objectives the party can name instead. A proposal says what the bot does
 * under what is agreed now: for the agreement in force that includes the objective named for it.
 */
export interface Counsel { hero: string; proposals: Proposal[]; suggested: OrderMode; targets: Partial<Record<OrderMode, TargetOption[]>> }

const first = (p: ContentPack, id: string) => character(p, id).name.split(' ')[0];
const listed = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** How far in Travel actions: each moves a character up to two regions. */
const away = (n: number) => n ? `${n} Travel away` : 'already there';
const riskOf = (win: number) => win > .8 ? 'low' : win > .5 ? 'moderate' : 'high';
/** An objective at the head of a line: the quest by its name, a creature or a boss as it is called. */
const titled = (o: Objective) => o.quest ? `Quest “${o.label}”` : o.clue ? 'A clue to Kazzak' : o.bounty ? `${o.label[0].toUpperCase()}${o.label.slice(1)}` : o.label;
const fought = (plan: Plan) => !plan.objective.war && !plan.objective.escort && !plan.objective.clue;

/**
 * The council before a faction's turn: for each bot beside the player, what it would do if it went alone, if it came with
 * the player's character, and if the player came with it. The plans are the planner's own, made under each agreement in turn
 * (the other bots keep the agreement they have), so what the council says is what the bot then does.
 */
export function counsel(pack: ContentPack, s: GameView, heroes: string[], difficulty: Difficulty, options: { independent?: string[]; orders?: Orders } = {}): Counsel[] {
 const p = contentFor(pack, s), risk = difficulty === 'cautious' ? 1.5 : difficulty === 'aggressive' ? .65 : 1, agreed = options.orders ?? {};
 const place = (id: string) => p.regions.find(r => r.id === id)?.name ?? id;
 /** " in Brill (1 Travel away)": the nearest friendly town, where a character rests, trains and shops. */
 const town = (from: string, side: 'horde' | 'alliance') => {
  const near = p.regions.filter(r => r.town === side || r.town === 'both').map(r => ({ r, d: routeDistance(p, s, from, r.id, side) })).sort((a, b) => a.d - b.d || a.r.id.localeCompare(b.r.id))[0];
  return near && Number.isFinite(near.d) ? ` in ${near.r.name} (${away(Math.ceil(near.d / 2))})` : '';
 };
 return heroes.flatMap(id => {
  const h = s.heroes.find(v => v.id === id), order = agreed[id];
  if (!h || !order) return [];
  const side = faction(p, id), partners = listed(order.partners.map(v => first(p, v)));
  const propose = (mode: OrderMode, target?: string): Proposal => {
   const strategy = createStrategy(p, s, risk, options.independent, { ...agreed, [id]: { ...order, mode, target } }), plan = strategy.plan(h);
   const others = plan ? plan.party.filter(v => v !== id) : [], trip = (who: string) => Math.ceil(strategy.distance(s.heroes.find(v => v.id === who)!.location, plan!.objective.region, side) / 2);
   const odds = plan && fought(plan) ? riskOf(plan.forecast.win) : undefined, base = { mode, party: plan?.party ?? [id], score: plan?.score ?? -Infinity, region: plan?.objective.region, ...(odds ? { risk: odds } : {}), ...(plan?.joined ? { joined: true } : {}) } satisfies Omit<Proposal, 'text'>;
   // Beside the player's character: what the bot does when told to come with him, and when it finds nothing it can win otherwise.
   const joins = () => { const there = plan!.objective.escort ? `fights where ${first(p, plan!.following!)} fights` : `there: ${titled(plan!.objective).replace(/^Quest/, 'quest')}, ${odds} risk together`; return `${plan!.joined ? 'stays with' : 'Joins'} ${first(p, plan!.following!)} in ${place(plan!.objective.region)} (${away(plan!.travelActions)}) · ${there}`; };
   if (target === PREPARE && mode !== 'follow') return { mode, party: [id], score: 0, text: `Takes no fight this turn: rests, trains and shops${town(h.location, side)}.` };
   if (mode === 'follow') {
    if (!plan?.following) return { ...base, text: `${partners} cannot be reached this turn.` };
    return { ...base, text: joins() };
   }
   if (mode === 'lead') {
    if (plan?.joined && plan.following) return { ...base, text: `Sees nothing worth leading the party to: ${joins()}` };
    if (!plan?.leading?.length) return { ...base, text: 'Sees nothing worth leading the party to this turn.' };
    // How far each of the party is: said once when it is the same for all.
    const trips = [id, ...plan.leading].map(v => ({ who: first(p, v), n: trip(v) })), same = trips.every(v => v.n === trips[0].n);
    const far = same ? `${away(trips[0].n)}${trips[0].n ? ` for ${trips.length === 2 ? 'both' : 'all'}` : ''}` : trips.map(v => `${v.who} ${v.n ? v.n : 'there'}`).join(', ') + ' Travel away';
    return { ...base, text: `${titled(plan.objective)} in ${place(plan.objective.region)} with ${listed(plan.leading.map(v => first(p, v)))} · ${far} · ${odds} risk together` };
   }
   if (plan?.joined && plan.following) return { ...base, text: `Nothing it can win alone yet: ${joins()}` };
   if (!plan) return { ...base, text: 'Nothing worth a fight within reach alone: rests, trains or shops.' };
   if (plan.objective.war) return { ...base, text: `Holds ${place(plan.objective.region)} for ${plan.objective.label} (${away(plan.travelActions)}), with ${first(p, plan.objective.war.partner)} in ${place(plan.objective.war.other)}` };
   // Called along by an ally's named objective: said, so that the line does not read as the bot's own idea.
   return { ...base, text: `${titled(plan.objective)} in ${place(plan.objective.region)} · ${others.length ? `with ${listed(others.map(v => first(p, v)))}` : 'alone'}${plan.called ? `, as agreed for ${first(p, plan.called)}` : ''} · ${away(plan.travelActions)}${odds ? ` · ${odds} risk` : ''}` };
  };
  const proposals = ORDER_MODES.map(mode => propose(mode, mode === order.mode && mode !== 'follow' ? order.target : undefined));
  // What the party can name instead, for a bot that goes its own way and for one that leads: its own choice first, then the
  // fights within reach that it rates best, then no fight at all.
  const targets: Counsel['targets'] = {};
  for (const mode of ['alone', 'lead'] as const) {
   const own = propose(mode), free = createStrategy(p, s, risk, options.independent, { ...agreed, [id]: { ...order, mode, target: undefined } });
   const taken = free.plan(h), ownKey = taken && !taken.following ? targetKey(taken.objective) : '';
   // Quests and bosses can be named; a creature that only stands in the way is fought when the road leads through it.
   const named = free.targets(side).filter(o => (o.quest || o.boss) && !o.clue && targetKey(o) !== ownKey && (!o.boss || o.reward || h.level >= 3)).flatMap(o => {
    const key = targetKey(o), pinned = createStrategy(p, s, risk, options.independent, { ...agreed, [id]: { ...order, mode, target: key } }).plan(h);
    return pinned?.pinned ? [{ key, score: pinned.score, said: propose(mode, key) }] : [];
   }).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))
    // The best few, and whatever the party has named already, however the bot rates it.
    .filter((v, i) => i < TARGET_CHOICES || mode === order.mode && v.key === order.target);
   // What the table puts up beside the quests: a War's two regions to hold, the bounty on an opposing character, and the
   // nearest of Kazzak's tokens nobody of the faction has looked at. Each is offered where the bot can go for it at all.
   const offer = (key: string, table: NonNullable<TargetOption['table']>): TargetOption[] => {
    const strategy = createStrategy(p, s, risk, options.independent, { ...agreed, [id]: { ...order, mode, target: key } }), plan = strategy.plan(h);
    if (!plan?.pinned || plan.called) return [];
    const said = propose(mode, key), guard = table === 'war' && h.location !== plan.objective.region ? strategy.guardFight(plan.objective.region, [h]) : undefined;
    const warning = guard && guard.win < strategy.GUARD_ODDS ? `Blue creatures stand in ${place(plan.objective.region)}: ${first(p, id)} alone would likely lose to them, and will not walk in.` : undefined;
    return [{ key, text: said.text, region: said.region, ...(said.risk ? { risk: said.risk } : {}), table, travel: plan.travelActions, ...(warning ? { warning } : {}) }];
   };
   const wars = (s.wars ?? []).flatMap(war => war.regions.flatMap(region => offer(warPost(war.id, region), 'war')));
   const bounties = free.targets(side).filter(o => o.bounty).flatMap(o => offer(targetKey(o), 'bounty'));
   const tokens = free.targets(side).filter(o => o.clue).flatMap(o => offer(targetKey(o), 'token')).sort((a, b) => a.travel! - b.travel! || a.key.localeCompare(b.key))
    .filter((v, i) => i < 2 || mode === order.mode && v.key === order.target);
   targets[mode] = [{ key: '', text: own.text, region: own.region, ...(own.risk ? { risk: own.risk } : {}), own: true },
    ...wars, ...bounties, ...tokens,
    ...named.map(v => ({ key: v.key, text: v.said.text, region: v.said.region, ...(v.said.risk ? { risk: v.said.risk } : {}) })),
    { key: PREPARE, text: propose(mode, PREPARE).text, prepare: true }];
  }
  // What the bot itself would rather do: go together when that is clearly worth more than going alone.
  const alone = proposals.find(v => v.mode === 'alone')!, lead = proposals.find(v => v.mode === 'lead')!;
  // Staying with the player for want of anything to win alone is no plan of the bot's own: against it, any fight worth leading to is the better one.
  const solo = alone.joined ? 0 : alone.score;
  return [{ hero: id, proposals, targets, suggested: !lead.joined && Number.isFinite(lead.score) && lead.score >= Math.max(0, solo) * 1.25 + .5 ? 'lead' : 'alone' }];
 });
}
