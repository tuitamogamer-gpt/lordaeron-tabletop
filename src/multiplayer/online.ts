/**
 * Online tables: what the server and the browsers say to each other, and the rules of a room that both must agree on.
 *
 * A campaign is its setup and the list of commands played (rules/session.ts), and the engine is deterministic. An online
 * table therefore shares exactly that: the server keeps the one list, checks that each command is legal and comes from the
 * player (or the bots' driver) who may give it, and sends it on in order. Every browser replays the same list and shows the
 * table from its own seats (rules/view.ts). A browser holds the whole state in memory, as a saved game does, so this is a table
 * for people who invite each other, not a competitive ladder.
 */
import { z } from 'zod';
import { commandSchema, id } from './protocol.js';
import { character, faction, RULES_REVISION } from '../rules/common.js';
import type { Command, ContentPack, Faction, Setup, Variants } from '../rules/model.js';

/** Players against players; or two (three) players of one faction against two (three) bots of the other. */
export type Mode = 'pvp' | 'coop2' | 'coop3';
export const MODES: { id: Mode; title: string; tag: string; note: string }[] = [
 { id: 'pvp', title: 'Players vs players', tag: 'Horde against Alliance', note: 'Players sit on both sides. Seats nobody takes are played by the AI.' },
 { id: 'coop2', title: '2 players vs 2 bots', tag: 'Co-op · 4 characters', note: 'Two players share one faction; the AI plays the other.' },
 { id: 'coop3', title: '3 players vs 3 bots', tag: 'Co-op · 6 characters', note: 'Three players share one faction; the AI plays the other.' },
];
export interface TableConfig { mode: Mode; roster: string[]; overlord: string; variants?: Variants; /** In a co-op mode, the faction the players share. */ side: Faction; }
export interface MemberView { id: string; name: string; seats: string[]; online: boolean; }
export interface RoomView {
 id: string; config: TableConfig; host: string; started: boolean; members: MemberView[];
 /** Seats the AI plays now: those nobody took, and those of an absent player the host handed to the AI. */
 bots: string[];
 /** Members whose seats the AI plays while they are away. */
 standins: string[];
 /** The host runs the bots. A seated player takes over if the host is away. */
 driver?: string;
 /** How many commands the campaign has. */
 count: number;
}
/** A command that takes another player's character along waits for that player's answer. */
export interface Proposal { id: number; index: number; command: Command; by: string; required: string[]; approvals: string[]; note?: string; }

export const MAX_MEMBERS = 8, ROOM_CODE = /^[A-HJ-NP-Z2-9]{6}$/;
export const sizeOf = (config: Pick<TableConfig, 'mode' | 'roster'>) => config.mode === 'coop2' ? 4 : config.mode === 'coop3' ? 6 : config.roster.length === 4 ? 4 : 6;
/** The seats players may take: every seat, or in a co-op mode the seats of the players' faction. */
export const playerSeats = (p: ContentPack, config: TableConfig) => config.mode === 'pvp' ? config.roster : config.roster.filter(id => faction(p, id) === config.side);
const known = (p: ContentPack, id: string) => p.characters.some(c => c.id === id);
export function configErrors(p: ContentPack, config: TableConfig): string[] {
 const errors: string[] = [], count = sizeOf(config);
 if (config.roster.length !== count || new Set(config.roster).size !== count || !config.roster.every(id => known(p, id))) return [`Choose ${count} different characters.`];
 const defs = config.roster.map(id => character(p, id));
 if (new Set(defs.map(c => c.classId)).size !== defs.length) errors.push('Each class may appear only once across both factions.');
 for (const side of ['horde', 'alliance'] as const) if (defs.filter(c => c.faction === side).length !== count / 2) errors.push(`${side === 'horde' ? 'Horde' : 'Alliance'} needs ${count / 2} characters.`);
 if (!p.overlords.some(o => o.id === config.overlord)) errors.push('Choose an Overlord.');
 return errors;
}
/** Why the host cannot begin yet. */
export function startErrors(p: ContentPack, config: TableConfig, members: (Pick<MemberView, 'seats'> & Partial<Pick<MemberView, 'online' | 'name'>>)[]): string[] {
 const errors = configErrors(p, config); if (errors.length) return errors;
 const away = members.find(m => m.seats.length && m.online === false);
 if (away) errors.push(`${away.name ?? 'A player'} is away. Wait for them to return or remove them to free their seat.`);
 const taken = new Set(members.flatMap(m => m.seats));
 if (config.mode === 'pvp') { for (const side of ['horde', 'alliance'] as const) if (!config.roster.some(id => faction(p, id) === side && taken.has(id))) errors.push(`Nobody plays the ${side === 'horde' ? 'Horde' : 'Alliance'} yet.`); }
 else { const open = playerSeats(p, config).filter(id => !taken.has(id)); if (open.length) errors.push(`${open.length === 1 ? 'One seat is' : `${open.length} seats are`} still open: ${open.map(id => character(p, id).name.split(' ')[0]).join(', ')}.`); }
 return errors;
}
/** Whether a member may hold exactly these seats: free seats players may take, all of one faction. */
export function seatErrors(p: ContentPack, config: TableConfig, seats: string[], others: Pick<MemberView, 'seats'>[]): string | undefined {
 const open = playerSeats(p, config);
 if (new Set(seats).size !== seats.length || !seats.every(id => open.includes(id))) return 'That seat is not open to players.';
 if (seats.some(id => others.some(m => m.seats.includes(id)))) return 'That seat is already taken.';
 if (new Set(seats.map(id => faction(p, id))).size > 1) return 'One player plays for one faction.';
}
/**
 * The characters a command takes along, deals with or hands something to: their players are asked first. A reward is the party's
 * to hand out (ownership.ts), so a player may name an ally's character for an item, and that ally's player says whether to take it.
 */
export function drafted(c: Command): string[] {
 return c.type === 'challenge' || c.type === 'portal' ? c.allies : c.type === 'trade' ? [c.to] : c.type === 'summon' ? [c.target] : c.type === 'reward' || c.type === 'claim-relic' ? [c.hero] : [];
}
/** Whether two commands are the same decision, whatever order their fields were written in (the server's copy has passed through its schema). */
const canon = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
export const sameCommand = (a: Command | undefined, b: Command | undefined) => canon(a) === canon(b);
export const setupOf = (config: TableConfig, seed: number): Setup => ({ seed, roster: config.roster, overlord: config.overlord, variants: { ...config.variants, rules: RULES_REVISION } });
/** The party a table size begins with, as in the local setup: two or three per faction, every class once. */
export const defaultRoster = (roster: string[], size: 4 | 6) => size === 6 ? roster : [...roster.slice(0, 2), ...roster.slice(3, 5)];

const name = z.string().trim().min(1).max(24), room = z.string().regex(ROOM_CODE), index = z.number().int().min(0).max(20000);
const config = z.object({ mode: z.enum(['pvp', 'coop2', 'coop3']), roster: z.array(id).min(4).max(6), overlord: id, side: z.enum(['horde', 'alliance']), variants: z.object({ deadlyPvp: z.boolean().optional(), overlordOnly: z.boolean().optional() }).strict().optional() }).strict();
/**
 * What a faction's players agreed with the bots beside them (campaign/party-plan.ts), for the bots named in `heroes`: their
 * entries are replaced whole, so that an agreement taken back is taken back for everyone. The server passes it to the whole
 * table in one order, and every browser shows and uses the same plan.
 */
const plan = z.object({
 heroes: z.array(id).max(3),
 modes: z.record(id, z.enum(['alone', 'follow', 'lead'])),
 tactics: z.record(id, z.object({ stance: z.enum(['careful', 'steady', 'bold']).optional(), energy: z.enum(['save', 'normal', 'spend']).optional() }).strict()),
 targets: z.record(id, z.object({ key: z.string().min(1).max(200), turn: z.string().max(40) }).strict()),
}).strict();
export type SharedPlan = z.infer<typeof plan>;
/**
 * What one player asks of the browser that plays the bots, so that every player can do what the host can: let the bots go on
 * past a reaction of his own (`pass`), let his AI allies act before him this turn (`ahead`), ask the bots for a move (`step`).
 */
export type Ask = 'pass' | 'ahead' | 'step';
export const clientMessage = z.discriminatedUnion('t', [
 z.object({ t: z.literal('create'), name, config }).strict(),
 z.object({ t: z.literal('join'), room, name }).strict(),
 z.object({ t: z.literal('resume'), room, token: z.string().min(20).max(128) }).strict(),
 z.object({ t: z.literal('seats'), seats: z.array(id).max(3) }).strict(),
 z.object({ t: z.literal('configure'), config }).strict(),
 z.object({ t: z.literal('kick'), member: id }).strict(),
 z.object({ t: z.literal('start') }).strict(),
 z.object({ t: z.literal('command'), index, command: commandSchema, note: z.string().max(400).optional() }).strict(),
 z.object({ t: z.literal('answer'), id: z.number().int(), accept: z.boolean() }).strict(),
 z.object({ t: z.literal('cancel'), id: z.number().int() }).strict(),
 z.object({ t: z.literal('standin'), member: id, on: z.boolean() }).strict(),
 z.object({ t: z.literal('signal'), kind: z.enum(['pass', 'ahead', 'step']), index }).strict(),
 z.object({ t: z.literal('think'), index, command: commandSchema }).strict(),
 z.object({ t: z.literal('plan'), plan }).strict(),
]);
export type ClientMessage = z.infer<typeof clientMessage>;
export type ServerMessage =
 /** `build` names the game the server serves (its main script): a page running another one reloads itself. */
 | { t: 'welcome'; me: string; token?: string; room: RoomView; build?: string; heartbeat?: number }
 | { t: 'pulse' }
 | { t: 'room'; room: RoomView }
 | { t: 'sync'; setup: Setup; commands: Command[] }
 | { t: 'command'; index: number; command: Command; note?: string }
 | { t: 'reject'; index: number; stale: boolean; message: string }
 | { t: 'proposal'; proposal?: Proposal; declined?: { by: string; command: Command }; cancelled?: { away: string; command: Command } }
 | { t: 'signal'; kind: Ask; index: number; from: string }
 /** A bot is about to move: every table shows it thinking, as the driver's does. */
 | { t: 'think'; index: number; command: Command }
 | { t: 'plan'; from: string; plan: SharedPlan }
 | { t: 'error'; message: string; gone?: boolean; replaced?: boolean };
