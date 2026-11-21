import { BASE_PACK as p } from '../data/base';
import type { Faction } from '../rules/model';

/** "Horde", "Alliance": a faction as an adjective. */
export const sideName = (f: string) => f === 'horde' ? 'Horde' : 'Alliance';
/** "the Horde", "the Alliance": a faction inside a sentence. */
export const theSide = (f: string) => `the ${sideName(f)}`;
/** "a Horde quest", "an Alliance quest". */
export const questOf = (f: string) => `${f === 'alliance' ? 'an' : 'a'} ${sideName(f)} quest`;

/**
 * A quest that the other faction completed, which only the Subterfuge card allows: who completed it and took its reward, and
 * whose quest it was. The card says "the faction owning the Quest must then replace it with a new Quest card from a Quest deck
 * of their choice", so the next decision belongs to the owners, not to the party that fought. Until 21 Nov 2026 nothing on the
 * screen said so: the owners were shown the other faction's reward under "Applied to your party" and asked for "the next
 * quest", which read as choosing a quest for their opponents.
 */
export function takenQuest(state: { reward?: { quest?: string; faction?: Faction; replacementFaction?: Faction } }) {
 const r = state.reward, quest = r?.quest ? p.quests.find(q => q.id === r.quest) : undefined;
 return r?.replacementFaction && r.faction && quest && r.replacementFaction !== r.faction ? { quest, by: r.faction, owner: r.replacementFaction } : undefined;
}
