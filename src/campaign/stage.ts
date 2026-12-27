import { capacity, card, character, faction } from '../rules/common';
import { questPrize } from '../rules/encounters';
import { canLeaveBlue } from '../rules/movement';
import type { Card, Command, ContentPack, Faction } from '../rules/model';
import type { GameView } from '../rules/view';

/** What the stage reads of a game: public fields only, so the engine's state and a player's view both fit. */
export type StageView = Pick<GameView, 'pack' | 'revision' | 'phase' | 'faction' | 'turn' | 'lap' | 'variants' | 'winner' | 'heroes' | 'enemies' | 'log' | 'completed' | 'quests' | 'eventDiscard' | 'overlord' | 'wars' | 'merchant'> & { eventFlow?: { event?: string; steps: unknown[] }; auction?: { item?: string }; reward?: { offered: string[]; quest?: string; faction?: Faction; replacementFaction?: Faction } };
import { eventVoice, taunt, warWinner, type Cue, type Voice } from './audio';
import { eventText, regionName, rewardText } from './event-text';
import { foeName } from './hints';
import { questReceipt } from './quest-activity';
import { thinkMs, walkMs } from './table-time';
import { questOf, takenQuest, theSide } from './taken-quest';

/** Short sounds made in the browser for the steps that have no recording: see audio.tsx › stinger. */
export type Stinger = 'horn' | 'drum' | 'page' | 'thud' | 'tokens' | 'volley' | 'triumph' | 'defeat' | 'wings' | 'portal' | 'wardrums' | 'equip';
export type BeatArt = { kind: 'event' | 'quest' | 'hero' | 'overlord' | 'faction' | 'card'; id: string };
/**
 * One thing that happened at the table, shown by itself before the next one: an Event card turned over, a character's
 * journey, a new quest, the hand-over of the turn. `card` beats stand in the middle with the printed card; `banner`
 * beats run along the top of the board and leave the map visible.
 */
export interface Beat {
 id: string;
 kind: 'deploy' | 'event' | 'war' | 'new-quest' | 'quest-done' | 'level' | 'fallen' | 'overlord' | 'turn' | 'travel' | 'pass' | 'rest' | 'train' | 'town' | 'challenge' | 'power' | 'talent' | 'loot' | 'merchant' | 'choice' | 'think';
 size: 'card' | 'banner';
 eyebrow: string; title: string; lines: string[];
 art?: BeatArt;
 /** A scene describes the actual result. Trade and battle loot share a kind but only loot reveals spoils. */
 scene?: 'study' | 'camp' | 'town' | 'spoils' | 'quest' | 'level' | 'horde' | 'alliance';
 /** Where on the map it happened, and for a journey the way there. */
 region?: string; from?: string; path?: string[];
 /** The quest whose figures this beat lays on the board (setupBeats): until it is reached they are not shown there. */
 quest?: string;
 cue: Cue;
 /** Milliseconds on screen at the normal pace. */
 hold: number;
}

export type Pace = 'step' | 'relaxed' | 'normal' | 'brisk' | 'off';
export const PACES: { id: Pace; label: string; note: string; factor: number }[] = [
 // Nothing moves on by itself: each step stays until a click, Space or Enter, and the bots' own fights wait to be closed.
 { id: 'step', label: 'Step by step', note: 'Each step waits for your click', factor: 1 },
 { id: 'relaxed', label: 'Relaxed', note: 'Every step stays longer', factor: 1.5 },
 { id: 'normal', label: 'Normal', note: 'Quick setup and short pauses between moves', factor: 1 },
 { id: 'brisk', label: 'Brisk', note: 'Short notices', factor: 0.55 },
 { id: 'off', label: 'Off', note: 'Nothing is announced', factor: 0 },
];
export const paceFactor = (pace: Pace) => PACES.find(v => v.id === pace)?.factor ?? 1;
const PACE_KEY = 'lordaeron-pace-v1';
// Tests of the rest of the table run without announcements unless they ask for them, as they run without the scans.
const DEFAULT_PACE: Pace = import.meta.env?.MODE === 'test' ? 'off' : 'normal';
export function loadPace(): Pace { try { const saved = localStorage.getItem(PACE_KEY); return PACES.some(v => v.id === saved) ? saved as Pace : DEFAULT_PACE; } catch { return DEFAULT_PACE; } }
export function savePace(pace: Pace) { try { localStorage.setItem(PACE_KEY, pace); } catch { /* the choice lasts until the tab closes */ } }

const side = (f: Faction | string) => f === 'horde' ? 'Horde' : 'Alliance';
const first = (p: ContentPack, id: string) => character(p, id).name.split(' ')[0];
const listed = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** What kind of card it is, in a few words: "Wand · ranged weapon", "Leather · armor". The printed face beside it has the rest. */
const ITEM_KINDS: Record<string, string> = { melee: 'melee weapon', ranged: 'ranged weapon', armor: 'armor', bag: 'bag item', general: 'item' };
const cardKind = (c: Card) => [c.trait, c.kind === 'item' ? ITEM_KINDS[c.type] ?? 'item' : c.kind === 'talent' ? `level ${c.level} talent` : `level ${c.level} power`].filter(Boolean).join(' · ');

/** Whether a journey used a flight path: one of its legs joins two regions that share no border. */
const flew = (p: ContentPack, from: string, path: string[]) => [from, ...path].some((id, i, all) => i > 0 && !p.regions.find(r => r.id === all[i - 1])?.neighbors.includes(id));
/**
 * What a character's own action sounds like, whoever took it: steps or wings for a journey, a moment by the fire for a rest, a page and
 * the trainer's word for training, the town's bell (with coins and the merchant's word when something was bought or sold),
 * a portal, a buckle for changed equipment. A bot's action is heard with its announcement, a player's own at once.
 */
export function actionCue(p: ContentPack, prev: StageView, next: StageView, c: Command): Cue | undefined {
 if (!('hero' in c)) return;
 const before = prev.heroes.find(h => h.id === c.hero), after = next.heroes.find(h => h.id === c.hero);
 if (!before || !after) return;
 switch (c.type) {
  case 'travel':
   if (!c.path.length) return;
   if (c.power && card(p, c.power).actionPower === 'teleport') return { stinger: 'portal' };
   return flew(p, before.location, c.path) ? { stinger: 'wings' } : { sfx: 'steps' };
  case 'rest': return { sfx: 'camp' };
  case 'train': return { stinger: 'page', voice: 'train' };
  case 'town': return c.operations.length ? { sfx: ['bell', 'coins'], voice: 'town' } : { sfx: 'bell' };
  case 'power-action': return { sfx: 'chime' };
  case 'portal': case 'summon': return { stinger: 'portal' };
  case 'talent': return { stinger: 'page' };
  case 'reward': return { stinger: 'page', voice: 'spoils' };
  case 'trade': return c.items.length || c.receiveItems.length || c.gold || c.receiveGold ? { sfx: 'coins', voice: 'trade' } : undefined;
  case 'manage': return JSON.stringify(before.slots) !== JSON.stringify(after.slots) ? { stinger: 'equip' } : undefined;
 }
}

/** A step that is about one card stands in the middle with that card's printed face; without a card it is a banner with the character. */
const shown = (id: string | undefined, fallback: BeatArt): Pick<Beat, 'size' | 'art'> => id ? { size: 'card', art: { kind: 'card', id } } : { size: 'banner', art: fallback };
/** Both immediate feedback and staged announcements use the outcome of the same committed command. */
export function actionBeat(p: ContentPack, prev: StageView, next: StageView, c: Command): Omit<Beat, 'id'> | undefined {
 if (!('hero' in c)) return;
 const name = first(p, c.hero), before = prev.heroes.find(h => h.id === c.hero), after = next.heroes.find(h => h.id === c.hero);
 if (!before || !after) return;
 const art: BeatArt = { kind: 'hero', id: c.hero }, eyebrow = `${side(faction(p, c.hero))} · ${name}’s action`, cue = actionCue(p, prev, next, c) ?? {};
 switch (c.type) {
  case 'travel': {
   if (!c.path.length) return { kind: 'pass', size: 'banner', eyebrow, title: `${name} passes`, lines: [`${plural(after.actions, 'action')} remaining.`], art, region: before.location, cue: {}, hold: 1600 };
   const to = c.path.at(-1)!, flown = flew(p, before.location, c.path);
   const blue = next.enemies.some(e => e.region === to && e.color === 'blue') && !canLeaveBlue(p, after);
   return { kind: 'travel', size: 'banner', eyebrow, title: `${name} travels to ${regionName(to)}`, art, region: to, from: before.location, path: c.path, cue, hold: 1400 + walkMs(c.path.length),
    lines: [c.power ? `With ${card(p, c.power).name}.` : flown ? 'By flight path.' : c.path.length > 1 ? `Through ${regionName(c.path[0])}.` : `From ${regionName(before.location)}.`, ...(blue ? ['Blue creatures stop the journey: the next action must be a Challenge.'] : [])] };
  }
  case 'rest': {
   const health = after.health - before.health, energy = after.energy - before.energy, cleared = before.curse - after.curse;
   return { kind: 'rest', scene: 'camp', size: 'banner', eyebrow, title: `${name} rests`, art, region: after.location, cue, hold: 2600,
    lines: [[health > 0 ? `+${health} health` : '', energy > 0 ? `+${energy} energy` : '', cleared > 0 ? `−${cleared} Curse` : '', c.food ? `eats ${card(p, c.food).name}` : ''].filter(Boolean).join(' · ') || 'Nothing to recover.'] };
  }
  // What a bot learns or buys is shown as the card itself, so that the people watching can read it.
  case 'train': return { kind: 'train', scene: 'study', ...shown(c.cards[0], art), eyebrow, title: `${name} trains`, region: after.location, cue, hold: c.cards.length ? 4400 : 2600,
   lines: [`Learns ${listed(c.cards.map(id => card(p, id).name))}${before.gold > after.gold ? ` for ${before.gold - after.gold} gold` : ''}.`] };
  case 'town': {
   const done = c.operations.map(o => `${o.op === 'buy' ? 'buys' : o.op === 'sell' ? 'sells' : 'learns'} ${card(p, o.card).name}`), health = after.health - before.health, energy = after.energy - before.energy;
   const got = c.operations.find(o => o.op !== 'sell')?.card, gold = after.gold - before.gold;
   return { kind: 'town', scene: 'town', ...shown(got, art), eyebrow, title: `${name} visits the town`, region: after.location, cue, hold: got ? 4400 : 2800,
    lines: [[...done, gold ? `${gold > 0 ? '+' : '−'}${Math.abs(gold)} gold` : '', health > 0 ? `recovers ${health} health` : '', energy > 0 ? `recovers ${energy} energy` : ''].filter(Boolean).join(' · ') || 'Looks around and leaves.'] };
  }
  case 'challenge': {
   // An Intercept moves the challenger first. A discarded false clue spends the action without starting combat.
   const region = after.location, party = listed([c.hero, ...c.allies].map(id => first(p, id)));
   const title = next.phase !== 'combat' && c.target === 'kazzak'
    ? `${party} ${c.allies.length ? 'uncover' : 'uncovers'} a false clue`
    : `${party} ${c.allies.length ? 'challenge' : 'challenges'} ${foeName(p, prev, c)}`;
   return { kind: 'challenge', size: 'banner', eyebrow: `${side(faction(p, c.hero))} · Challenge`, art, region, cue: {}, hold: 3000, title, lines: [`In ${regionName(region)}.`] };
  }
  case 'power-action': return { kind: 'power', size: 'banner', eyebrow, title: `${name} uses ${card(p, c.card).name}`, lines: [], art, region: after.location, cue, hold: 2400 };
  case 'portal': {
   const travellers = c.self === false ? c.allies : [c.hero, ...c.allies];
   const region = next.heroes.find(h => h.id === travellers[0])!.location;
   const who = listed(travellers.map(id => first(p, id)));
   return { kind: 'power', size: 'banner', eyebrow, title: `${name} opens a Portal`, lines: [`${who} ${travellers.length > 1 ? 'return' : 'returns'} to ${regionName(region)}.`], art, region, from: before.location, cue, hold: 2600 };
  }
  case 'summon': return { kind: 'power', size: 'banner', eyebrow, title: `${name} summons ${first(p, c.target)}`, lines: [`To ${regionName(after.location)}.`], art, region: after.location, cue, hold: 2600 };
  case 'talent': return { kind: 'talent', scene: 'study', size: 'card', eyebrow: `${side(faction(p, c.hero))} · New talent`, title: `${name} learns ${card(p, c.card).name}`, lines: [`${cardKind(card(p, c.card))}, kept for the rest of the campaign.`], art: { kind: 'card', id: c.card }, cue, hold: 4600 };
  case 'reward': {
   // The cards the party could choose from lay face up until this choice: say which were left.
   const others = (prev.reward?.offered ?? []).filter(id => id !== c.card).map(id => card(p, id).name);
   return { kind: 'loot', scene: 'spoils', size: 'card', eyebrow: `${side(faction(p, c.hero))} · Quest reward`, title: `${name} takes ${card(p, c.card).name}`, art: { kind: 'card', id: c.card }, cue, hold: 5000,
    lines: [`${cardKind(card(p, c.card))}.`, ...(others.length ? [`Also offered: ${listed(others)}, returned to ${others.length > 1 ? 'their' : 'its'} deck.`] : []), ...(c.discard ? [`${card(p, c.discard).name} is discarded to make room in the bag.`] : [])] };
  }
  case 'event-choice': {
   // What a bot answers to an Event card that asks each character in turn: in a few words, with what it brought him.
   const a = c.choice, quest = p.quests.find(q => q.id === a.quest), moved = next.enemies.find(e => e.id === a.enemy), creature = moved && p.creatures.find(v => v.id === moved.creature);
   const what = a.mode === 'skip' ? 'declines' : a.mode === 'gold' ? 'takes the gold' : a.mode === 'recover' ? 'recovers' : a.mode === 'talents' ? 'replaces talents'
    : quest ? `replaces ${quest.name} with a ${a.tier} quest` : creature && a.region ? `moves the ${creature.name} to ${regionName(a.region)}` : a.card ? `chooses ${card(p, a.card).name}` : a.region ? `chooses ${regionName(a.region)}` : 'decides';
   const gains = [[after.gold - before.gold, 'gold'], [after.health - before.health, 'health'], [after.energy - before.energy, 'energy']] as const;
   // A choice about a place is shown at that place: the group that was moved with the way it went, the flight with its arc.
   // The character who chose may stand far from it.
   const origin = prev.enemies.find(e => e.id === a.enemy)?.region;
   const place = creature && a.region ? { region: a.region, ...(origin && origin !== a.region ? { from: origin, path: [a.region] } : {}) }
    : a.region && before.location !== after.location ? { region: after.location, from: before.location, path: [after.location] } : { region: a.region ?? after.location };
   return { kind: 'choice', size: 'banner', eyebrow: `${side(faction(p, c.hero))} · ${p.events.find(e => e.id === prev.eventFlow?.event)?.name ?? 'Event'}`, title: `${name} ${what}`, art, ...place, cue: {}, hold: creature ? 3400 : 2400,
    lines: [gains.filter(([n]) => n).map(([n, word]) => `${n > 0 ? '+' : '−'}${Math.abs(n)} ${word}`).join(' · ')].filter(Boolean) };
  }
  // What two bots hand each other: the card itself, and who can now use it.
  case 'trade': {
   const moved = (ids: string[], gold: number) => [...ids.map(id => card(p, id).name), ...(gold ? [`${gold} gold`] : [])], given = moved(c.items, c.gold), taken = moved(c.receiveItems, c.receiveGold);
   if (!given.length && !taken.length) return;
   return { kind: 'loot', ...shown(c.items[0] ?? c.receiveItems[0], art), eyebrow: `${side(faction(p, c.hero))} · Trade`, title: `${name} trades with ${first(p, c.to)}`, region: after.location, cue, hold: 3800,
    lines: [given.length ? `Gives ${listed(given)}.` : '', taken.length ? `Receives ${listed(taken)}.` : ''].filter(Boolean) };
  }
  case 'loot': return { kind: 'loot', scene: 'spoils', size: 'card', eyebrow: `${side(faction(p, c.hero))} · Spoils of the battle`, title: `${name} takes ${card(p, c.card).name} from ${first(p, c.from)}`, art: { kind: 'card', id: c.card }, cue: { stinger: 'equip' }, hold: 4600,
   lines: [`${cardKind(card(p, c.card))}.`, ...(c.discard ? [`${card(p, c.discard).name} is discarded to make room in the bag.`] : [])] };
 }
}

/** The moves an ally explains: what it does on the map. What it takes or learns is a card, and the card says it. */
const SPOKEN: Beat['kind'][] = ['travel', 'rest', 'challenge', 'pass', 'train', 'town'];
/**
 * The moment before a bot's move: who is about to act, and where that character stands, so that the people watching look at
 * the right figure before it moves. A player at a table does the same: he looks at the board, then reaches for his figure.
 * Nothing is given away: the move itself is announced when it is made. Bookkeeping (equipment, the end of a phase) has no
 * such moment.
 */
export function thinking(p: ContentPack, s: StageView, c: Command): Beat | undefined {
 const hold = thinkMs(c, s.revision);
 if (hold === undefined || !('hero' in c)) return;
 const h = s.heroes.find(v => v.id === c.hero); if (!h) return;
 const name = first(p, c.hero), what = c.type === 'reward' ? 'looks over the rewards' : c.type === 'talent' ? 'weighs the talents' : c.type === 'event-choice' ? 'considers the Event' : c.type === 'respawn' ? 'chooses where to return' : 'is thinking';
 return { id: `${s.revision}:think`, kind: 'think', size: 'banner', eyebrow: `${side(faction(p, c.hero))} · ${name}’s move`, title: `${name} ${what}…`, lines: [], art: { kind: 'hero', id: c.hero }, region: h.location, cue: {}, hold };
}

/**
 * The steps to show for one change of the game, in the order they happened. Nothing for a change that is not a step
 * forward (a new or loaded campaign, an undo), and nothing inside a combat: the combat window has its own staging.
 * `watching` is false for the player's own command: his action is not announced back to him, its consequences are.
 */
export function beats(p: ContentPack, prev: StageView | undefined, next: StageView, command: Command | undefined, watching: boolean, note?: string): Beat[] {
 if (!prev || prev === next || next.pack !== prev.pack || next.revision <= prev.revision || next.revision - prev.revision > 30) return [];
 const out: Omit<Beat, 'id'>[] = [], was = (id: string) => prev.heroes.find(h => h.id === id);
 // Inside a combat only the spoils a bot takes from a defeated character are announced here; the rest is the combat window's.
 if (prev.phase === 'combat' && next.phase === 'combat') {
  const spoils = command?.type === 'loot' && watching ? actionBeat(p, prev, next, command) : undefined;
  return spoils ? [{ ...spoils, id: `${next.revision}:0` }] : [];
 }
 // An ally says why: the planner's reason for the move stands under it, as a partner at the table would explain his.
 // A false clue is public once discarded. The challenger also needs the result because no combat window opens.
 const decoy = command?.type === 'challenge' && command.target === 'kazzak' && next.phase === 'actions';
 if (command && (watching || decoy) && prev.phase !== 'combat') { const done = actionBeat(p, prev, next, command); if (done) out.push(note && SPOKEN.includes(done.kind) ? { ...done, lines: [...done.lines, `— ${note}`], hold: done.hold + 900 } : done); }

 // What the chronicle recorded since: a defeat on the way, a War won.
 const since = prev.log.at(-1)?.id ?? 0, notes = next.log.filter(entry => entry.id > since).map(entry => entry.text);
 for (const h of next.heroes) {
  if (!notes.some(text => text.startsWith(`${character(p, h.id).name} is defeated`))) continue;
  out.push({ kind: 'fallen', size: 'banner', eyebrow: `${side(faction(p, h.id))} · Defeat`, title: `${first(p, h.id)} is defeated`, lines: [`Returns to ${regionName(h.location)} with 1 health and 1 energy.`], art: { kind: 'hero', id: h.id }, region: h.location, cue: { voice: 'fallen', stinger: 'thud' }, hold: 3400 });
 }
 for (const id of next.completed.filter(id => !prev.completed.includes(id))) {
  const q = p.quests.find(q => q.id === id); if (!q) continue;
  // Under Subterfuge a faction may complete its enemy's quest: it takes the reward with 1 XP less, and the owners draw the next.
  const taken = next.reward?.quest === id ? takenQuest(next) : undefined;
  if (taken) out.push({ kind: 'quest-done', scene: 'quest', size: 'card', eyebrow: `Subterfuge · ${side(taken.by)} completes ${questOf(taken.owner)}`, title: q.name, lines: [`Reward for ${theSide(taken.by)}: ${rewardText(questPrize(q, taken.by))}.`, `The ${side(taken.owner)} draws the replacement from a deck of its choice.`], art: { kind: 'quest', id }, cue: { voice: 'quest', sfx: 'chime' }, hold: 5200 });
  else out.push({ kind: 'quest-done', scene: 'quest', size: 'card', eyebrow: `${side(q.faction)} quest complete`, title: q.name, lines: [`Reward: ${rewardText(q.reward)}.`], art: { kind: 'quest', id }, cue: { voice: 'quest', sfx: 'chime' }, hold: 4200 });
 }
 // Event cards turned over in this step, each with what it set in motion.
 const drawn = next.eventDiscard.slice(prev.eventDiscard.length), moved = next.overlord.region !== prev.overlord.region, boss = p.overlords.find(o => o.id === next.overlord.id);
 drawn.forEach((id, i) => {
  const e = p.events.find(e => e.id === id); if (!e) return;
  const last = i === drawn.length - 1, waiting = last && (!!next.eventFlow?.steps.length || !!next.auction);
  out.push({ kind: 'event', size: 'card', eyebrow: `Event card · end of the ${side(prev.faction)}’s turn`, title: e.name, art: { kind: 'event', id }, region: e.boss?.region ?? e.effects.flatMap(f => f.op === 'war' ? [f.regions[0]] : [])[0], hold: 7200,
   // The card is announced by the line of its kind, a War by its drums.
   cue: { sfx: 'card', voice: eventVoice(p, id, [...prev.eventDiscard, ...drawn.slice(0, i)]), stinger: e.script === 'war' ? 'wardrums' : 'drum' },
   lines: [eventText(e), ...(e.bonus && !last ? ['Bonus card: another Event follows.'] : []), ...(last && moved && boss ? [`${boss.name} moves to ${regionName(next.overlord.region)}.`] : []), ...(waiting ? ['A decision follows.'] : [])] });
 });
 if (moved && boss && !drawn.length) out.push({ kind: 'overlord', size: 'banner', eyebrow: 'The Overlord', title: `${boss.name} moves to ${regionName(next.overlord.region)}`, lines: [], art: { kind: 'overlord', id: boss.id }, region: next.overlord.region, cue: { sfx: 'omen', voice: taunt(p, boss.id) }, hold: 3400 });
 for (const text of notes) {
  const f = warWinner(text); if (!f) continue;
  // A turn can settle more than one War, including a War drawn and won in this very step.
  const war = p.events.find(e => e.script === 'war' && text.includes(` wins ${e.name},`));
  const region = war?.effects.find(effect => effect.op === 'war')?.regions[0];
  out.push({ kind: 'war', scene: f, size: 'card', eyebrow: `${side(f)} wins a War`, title: war?.name ?? 'The War', lines: [text.replace(/^.*?, holding /, 'Holding ')], art: war ? { kind: 'event', id: war.id } : { kind: 'faction', id: f }, region, cue: { sfx: ['fanfare', 'coins'], voice: `war-won-${f}` }, hold: 5400 });
 }

 // Show the quest or War that awarded the XP before the level it earned.
 for (const h of next.heroes) {
  const old = was(h.id); if (!old || h.level <= old.level) continue;
  const cap = capacity(p, h);
  out.push({ kind: 'level', scene: 'level', size: 'banner', eyebrow: `${side(faction(p, h.id))} · Level up`, title: `${first(p, h.id)} reaches level ${h.level}`, lines: [`Capacity ${cap.health} health and ${cap.energy} energy, restored in full. A talent follows.`], art: { kind: 'hero', id: h.id }, region: h.location, cue: { sfx: 'levelup', voice: h.level === 5 ? 'level-5' : 'level' }, hold: 3600 });
 }

 // The auction's end: the bids were sealed, so who won, and for how much, is news to everyone.
 const sold = notes.map(text => /^(.+) wins the auction for .+ with (\d+) gold\.$/.exec(text)).find(Boolean), lot = prev.auction?.item, winner = sold && next.heroes.find(h => character(p, h.id).name === sold[1]);
 if (sold && lot && winner) out.push({ kind: 'loot', scene: 'spoils', size: 'card', eyebrow: 'Auction house', title: `${first(p, winner.id)} wins ${card(p, lot).name}`, lines: [`For ${sold[2]} gold. The other bidders pay nothing.`], art: { kind: 'card', id: lot }, region: winner.location, cue: { sfx: 'coins' }, hold: 5000 });

 const fresh = next.merchant.filter(id => !prev.merchant.includes(id));
 if (fresh.length && next.turn !== prev.turn) out.push({ kind: 'merchant', scene: 'town', size: 'banner', eyebrow: 'The merchant', title: `${plural(fresh.length, 'new item')} at the merchant`, lines: [listed(fresh.slice(0, 4).map(id => card(p, id).name)) + (fresh.length > 4 ? ` and ${fresh.length - 4} more` : '') + '.'], art: { kind: 'card', id: fresh[0] }, cue: { sfx: 'coins', voice: 'merchant' }, hold: 3200 });
 for (const id of next.quests.filter(id => !prev.quests.includes(id))) {
  const q = p.quests.find(q => q.id === id); if (!q) continue;
  const rows = questReceipt(next, 'draw', [id], prev).placements[id], placed = rows.filter(r => r.placed);
  const where = [...new Set(placed.map(s => regionName(s.region)))];
  const figures = rows.map(s => `${s.placed} × ${p.creatures.find(c => c.id === s.creature)?.name ?? s.creature} (${s.color})${s.placed < s.requested ? ` · ${s.requested - s.placed} unavailable` : ''}`);
  out.push({ kind: 'new-quest', size: 'card', eyebrow: `New ${side(q.faction)} quest · ${q.tier}`, title: q.name, art: { kind: 'quest', id }, region: placed.find(s => s.color !== 'blue')?.region ?? placed[0]?.region, cue: { sfx: 'card', voice: 'new-quest' }, hold: 5200,
   lines: [figures.join(' · '), where.length ? `Creatures appear in ${listed(where)}.` : 'Creatures appear in the listed regions only when figures are available.', `Reward: ${rewardText(q.reward)}.`] });
 }

 // Turn 30 has ended with the Overlord standing (standard rules): the campaign is decided by one last battle between the factions.
 if (next.phase === 'final-management' && prev.phase !== 'final-management') out.push({ kind: 'turn', size: 'banner', eyebrow: 'Turn 30 is over', title: 'The final battle', art: { kind: 'faction', id: next.faction }, cue: { sfx: 'fanfare', voice: 'final-prep' }, hold: 5600,
  lines: ['The Overlord still stands. Every character is restored to full health and energy.', `${side(next.faction)} prepares first, then attacks.`] });
 if (next.phase === 'actions' && !next.winner && (next.faction !== prev.faction || next.turn !== prev.turn)) {
  const lap = (next.lap ?? 1) > (prev.lap ?? 1);
  out.push({ kind: 'turn', scene: next.faction, size: 'banner', eyebrow: lap ? `Campaign lap ${next.lap}` : 'Faction turn', title: `${side(next.faction)} · turn ${next.turn}${next.variants?.overlordOnly ? '' : ' of 30'}`, lines: ['Each character takes two actions.'], art: { kind: 'faction', id: next.faction }, cue: { voice: lap ? 'lap' : `turn-${next.faction}` as Voice, stinger: 'horn' }, hold: 3200 });
 }
 return out.map((beat, i) => ({ ...beat, id: `${next.revision}:${i}` }));
}

/**
 * The start of a campaign, as it is done at the table: the starting quests are turned up one after another, first the
 * Horde's, then the Alliance's, and for each its creatures are set down in their regions. While a quest waits its turn its
 * figures are not on the board (Map.tsx > veiled), so that the players see each of them arrive and know where it stands.
 */
export function setupBeats(p: ContentPack, s: Pick<StageView, 'quests' | 'enemies' | 'faction' | 'turn' | 'variants'>, pace: Pace = 'step'): Beat[] {
 if (pace === 'off') return [];
 // The journal lets players inspect every starting quest at their own pace.
 const quick = pace === 'normal' || pace === 'brisk';
 const out: Omit<Beat, 'id'>[] = [];
 if (!quick) for (const f of ['horde', 'alliance'] as const) {
  const quests = s.quests.map(id => p.quests.find(q => q.id === id)).filter((q): q is NonNullable<typeof q> => !!q && q.faction === f);
  if (!quests.length) continue;
  out.push({ kind: 'deploy', size: 'banner', eyebrow: 'Setup · starting quests', title: `The ${side(f)}’s quests are laid out`, lines: [`${plural(quests.length, 'quest')}: their creatures take their places on the map, one quest after another.`], art: { kind: 'faction', id: f }, cue: out.length ? { stinger: 'horn' } : { stinger: 'horn', voice: 'setup' }, hold: 2600 });
  for (const q of quests) {
   // What actually stands on the board for it, region by region: the supply can run short of a figure.
   const placed = new Map<string, { n: number; creature: string; color: string; region: string }>();
   for (const e of s.enemies.filter(e => e.quest === q.id || e.id.startsWith(`${q.id}:`))) { const key = `${e.region}:${e.creature}:${e.color}`, row = placed.get(key); if (row) row.n++; else placed.set(key, { n: 1, creature: e.creature, color: e.color, region: e.region }); }
   const rows = [...placed.values()].sort((a, b) => Number(a.color === 'blue') - Number(b.color === 'blue'));
   out.push({ kind: 'deploy', size: 'banner', quest: q.id, eyebrow: `${side(f)} quest · ${q.tier} · level ${q.level}`, title: q.name, art: { kind: 'quest', id: q.id }, region: rows.find(r => r.color !== 'blue')?.region ?? rows[0]?.region, cue: { sfx: 'card' }, hold: 3600,
    lines: [rows.map(r => `${r.n} × ${p.creatures.find(c => c.id === r.creature)?.name ?? r.creature} (${r.color}) in ${regionName(r.region)}`).join(' · ') || 'No figure could be placed.', `Reward: ${rewardText(q.reward)}.`] });
  }
 }
 if (!out.length && (!quick || !s.quests.length)) return [];
 out.push({ kind: 'turn', scene: s.faction, size: 'banner', eyebrow: 'Faction turn', title: `${side(s.faction)} · turn ${s.turn}${s.variants?.overlordOnly ? '' : ' of 30'}`, lines: ['Each character takes two actions.'], art: { kind: 'faction', id: s.faction }, cue: { voice: `turn-${s.faction}` as Voice, stinger: 'horn' }, hold: quick ? 1700 : 3200 });
 return out.map((beat, i) => ({ ...beat, id: `setup:${i}` }));
}

/**
 * The cues the stage plays with its own beats; the immediate cue of the same change leaves them out. Kazzak's remark is not
 * among them: it also answers a look at one of his clues, which has no beat.
 */
export const STAGED_VOICES: Voice[] = ['event', 'auction', 'event-war', 'event-boss', 'event-bounty', 'event-hatreds', 'event-horizons', 'event-zeppelin', 'event-traders', 'event-beasts',
 'event-professions', 'event-retrain', 'event-subterfuge', 'event-ears', 'event-cleanse', 'event-winds', 'taunt-kelthuzad', 'taunt-nefarian', 'war-won-horde', 'war-won-alliance',
 'merchant', 'lap', 'new-quest', 'quest', 'level', 'level-5', 'fallen', 'turn-horde', 'turn-alliance', 'final-prep'];
