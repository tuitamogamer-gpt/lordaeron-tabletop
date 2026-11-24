import { character, faction } from '../rules/common.js';
import type { ContentPack, Hero } from '../rules/model.js';
import type { GameView } from '../rules/view.js';

/**
 * What a bot and the player beside it agree on before their faction's turn.
 *
 * Until 19. 11. 2026 a bot counted on a player's character wherever that character stood: three characters forecast better
 * than two, so the bots walked to whatever region the player was in, turn after turn, without his having agreed to anything.
 * Now the party agrees first, and the bot keeps to it:
 *
 * - `alone`: the bot goes its own way. It never counts on a player's character, never asks one to join, and leaves alone
 *   what stands in the region where a player's character is. While it can win nothing alone (a lone character of level 1
 *   or 2 often cannot), it joins the player's character like a bot told to come with him: until 20. 11. 2026 it stood in
 *   town instead, visiting the market for nothing, turn after turn.
 * - `follow` ("come with me"): the bot stays with the player's character. It walks to him once he has moved, keeps its
 *   actions while he still has his (so that he can take it along on a Challenge), and fights only at his side.
 * - `lead` ("I go with you"): the bot chooses an objective for itself and the player's characters together, sets off
 *   first so that the player sees where, and waits there: it does not begin that fight without him.
 *
 * A bot without an order (the other faction's, a table with no player on that side) plans as before.
 *
 * From 21. 11. 2026 the party can agree more than who goes with whom:
 *
 * - `target`: what the bot goes for. A bot going its own way or leading can be told which of the faction's objectives it
 *   takes (`id@region`, see targetKey), or to take none this turn and rest, train and shop instead (PREPARE). It walks to a
 *   named objective though it would have chosen another; whether it starts the fight there is still its own judgement, by
 *   its stance. An objective that is gone (the quest was completed) is no longer named, and the bot chooses again.
 * - `stance`: how ready the bot is to take a fight: careful, steady or bold. It is the planner's own weight of a lost fight
 *   and of lost health, for this bot alone: a careful bot rests sooner and declines fights a bold one takes.
 * - `energy`: how freely the bot pays for powers in a fight: it saves its energy, spends it as it judges, or spends freely.
 *
 * From 24. 11. 2026 a target can also be one of the things the table itself puts up: a region to hold for a War (warPost), the
 * bounty on an opposing character, or one of Lord Kazzak's tokens to look at.
 */
export type OrderMode = 'alone' | 'follow' | 'lead';
export type Stance = 'careful' | 'steady' | 'bold';
export type EnergyUse = 'save' | 'normal' | 'spend';
/** What the party agreed for one bot beyond its mode. Nothing named means the bot's own choice, a steady stance, energy as it judges. */
export interface Tactics { target?: string; stance?: Stance; energy?: EnergyUse }
export interface PartyOrder extends Tactics { mode: OrderMode; /** The player's characters of the bot's faction: whom it follows, or who comes along. */ partners: string[] }
export type Orders = Record<string, PartyOrder>;
export const ORDER_MODES: OrderMode[] = ['alone', 'follow', 'lead'], STANCES: Stance[] = ['careful', 'steady', 'bold'], ENERGY_USES: EnergyUse[] = ['save', 'normal', 'spend'];
/** The target that names no objective: this turn the bot takes no fight, and rests, trains and shops. */
export const PREPARE = 'prepare';
/**
 * An objective as an order names it: what it is and where. A bounty is on a character, who moves: it is named by him alone, so
 * that the agreement holds from turn to turn.
 */
export const targetKey = (o: { id: string; region: string }) => o.id.startsWith(BOUNTY) ? o.id : `${o.id}@${o.region}`;
/**
 * What the table offers a party to do together beyond its quests (24. 11. 2026.): a War's two regions to hold, the bounty on
 * an opposing character, one of Lord Kazzak's tokens to look at. The party names them for a bot like any other objective.
 * A War's post is no fight and has no objective of its own: its target says which War and which of its two regions.
 */
export const BOUNTY = 'bounty:';
export const warPost = (war: string, region: string) => `war:${war}@${region}`;
export const postOf = (target?: string) => { const m = /^war:(.+)@(.+)$/.exec(target ?? ''); return m ? { war: m[1], region: m[2] } : undefined; };
/** The planner's weight of a lost fight and of lost health under a stance (the same weights as the table's AI difficulty). */
export const stanceRisk = (order?: Tactics) => order?.stance === 'careful' ? 1.5 : order?.stance === 'bold' ? .65 : 1;
/** What a point of energy is worth to a bot in a fight, against what it is worth to one that spends as it judges. */
export const energyWorth = (order?: Tactics) => order?.energy === 'save' ? 2.5 : order?.energy === 'spend' ? .35 : 1;
/** Whether a bot was told to take no fight this turn. A bot that comes with the player's character fights where he fights. */
export const preparing = (order?: PartyOrder) => !!order && order.target === PREPARE && order.mode !== 'follow';

/** A bot under `follow` or `lead` is spoken for this turn: no other bot counts on it for a plan of its own. */
export const committed = (orders: Orders, id: string) => !!orders[id] && orders[id].mode !== 'alone';

/**
 * The orders of every bot that has a player's character on its side; `chosen` holds what the party agreed, `alone` otherwise,
 * and `tactics` what else it agreed for each bot.
 */
export function partyOrders(p: ContentPack, heroes: Pick<Hero, 'id'>[], bots: string[], chosen: Partial<Record<string, OrderMode>>, tactics: Partial<Record<string, Tactics>> = {}): Orders {
 const out: Orders = {};
 for (const h of heroes) {
  if (!bots.includes(h.id)) continue;
  const partners = heroes.filter(a => !bots.includes(a.id) && faction(p, a.id) === faction(p, h.id)).map(a => a.id);
  if (!partners.length) continue;
  const t = tactics[h.id] ?? {};
  out[h.id] = { mode: chosen[h.id] ?? 'alone', partners, ...(t.target ? { target: t.target } : {}), ...(t.stance && t.stance !== 'steady' ? { stance: t.stance } : {}), ...(t.energy && t.energy !== 'normal' ? { energy: t.energy } : {}) };
 }
 return out;
}

const first = (p: ContentPack, id: string) => character(p, id).name.split(' ')[0];
/** The partner a follower walks to: the nearest of the player's characters still standing. */
export function leaderOf(s: Pick<GameView, 'heroes'>, h: Hero, order: PartyOrder, distance: (from: string, to: string) => number): Hero | undefined {
 return s.heroes.filter(a => order.partners.includes(a.id) && a.id !== h.id && a.health > 0)
  .sort((a, b) => distance(h.location, a.location) - distance(h.location, b.location) || a.id.localeCompare(b.id))[0];
}
/** "Grumbaz", "Grumbaz and Zowka": the player's characters an order names, as a sentence says them. */
export function partnerNames(p: ContentPack, s: Pick<GameView, 'heroes'>, order: PartyOrder): string {
 const names = order.partners.filter(id => s.heroes.some(h => h.id === id)).map(id => first(p, id));
 return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
