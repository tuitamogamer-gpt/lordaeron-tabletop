import type { Attack, Command } from '../rules/model';

/**
 * Nefarian's limit on hits, in words (25. 11. 2026.). The report: "it labels the dice strangely where attrition is concerned;
 * against Nefarian, when hits go from damage to attrition, it writes out some dice, and I just click through." The choice was
 * a row of buttons that all read "Bank successful hits", told apart by "To attrition: #2, #5, #9", the numbers the dice have
 * inside the program. Nothing said why hits go to attrition at all.
 *
 * A division is said by what it does: how many ranged and how many melee hits strike, and what becomes attrition.
 */
export interface HitDivision {
 /** Red and blue dice showing 8: as many ranged and melee hits may strike. */
 eights: number;
 /** Every ranged or melee hit rolled. */
 hits: number;
 strike: { ranged: number; melee: number };
 attrition: { ranged: number; melee: number };
}
type Tokens = Extract<Command, { type: 'tokens' }>;
const boxOf = (d: Attack['dice'][number]) => d.hitBox ?? (d.color === 'blue' ? 'damage' : 'defense');

/** What a way of placing the hits does, when it gives some of them up to attrition. */
export function hitDivision(a: Attack | undefined, c: Command): HitDivision | undefined {
 if (!a || c.type !== 'tokens' || !(c as Tokens).toAttrition?.length) return undefined;
 const given = new Set((c as Tokens).toAttrition), hits = a.dice.filter(d => !d.removed && d.color !== 'green' && d.value >= a.threat);
 const count = (kept: boolean, box: 'damage' | 'defense') => hits.filter(d => given.has(d.id) !== kept && boxOf(d) === box).length;
 return {
  eights: a.dice.filter(d => !d.removed && d.color !== 'green' && d.value === 8).length, hits: hits.length,
  strike: { ranged: count(true, 'damage'), melee: count(true, 'defense') }, attrition: { ranged: count(false, 'damage'), melee: count(false, 'defense') },
 };
}
const kinds = (n: { ranged: number; melee: number }) => [n.ranged ? `${n.ranged} ranged` : '', n.melee ? `${n.melee} melee` : ''].filter(Boolean).join(' + ');
const total = (n: { ranged: number; melee: number }) => n.ranged + n.melee;
/** The button: what strikes, and under it what becomes attrition. */
export function divisionWords(d: HitDivision): { label: string; detail: string } {
 const strikes = total(d.strike), given = total(d.attrition);
 return {
  label: strikes ? `${kinds(d.strike)} ${strikes === 1 ? 'hit strikes' : 'hits strike'}` : 'No hit strikes',
  detail: `${kinds(d.attrition)} ${given === 1 ? 'hit becomes' : 'hits become'} attrition`,
 };
}
/** Why hits are given up, said once above the choices. `choice` is whether there is more than one way to do it. */
export function limitNote(d: HitDivision, boss: string, choice: boolean): string {
 const strikes = total(d.strike), given = total(d.attrition);
 return `${boss} lets through one ranged or melee hit for each red or blue die showing 8: ${strikes} of these ${d.hits}. ${given === 1 ? 'The other hit becomes' : `The other ${given} become`} attrition, which strikes with the melee hits.${choice ? ` Choose which ${strikes === 1 ? 'hit strikes' : 'hits strike'}.` : ''}`;
}
