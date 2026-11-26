import { describe, expect, it } from 'vitest';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { card, RULES_REVISION } from '../src/rules/common';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { awardXP } from '../src/rules/reward-engine';
import { contentHash, importSession, newSession } from '../src/rules/session';
import type { ClassId, Setup, State } from '../src/rules/model';

/**
 * The level printed on each talent card (the Roman numeral in its corner), read off the scans in public/assets/scans/cards on
 * 26. 11. 2026. Twenty of them had been entered with another level: a Paladin of level 2 could take Mace Specialization (III).
 */
const PRINTED: Record<ClassId, Record<2 | 3 | 4 | 5, string[]>> = {
 warrior: { 2: ['Improved Heroic Strike', 'Anger Management', 'Cruelty'], 3: ['Piercing Howl', 'Unbridled Wrath', 'Improved Battleshout'], 4: ['Dual Wield Specialization', 'Enrage', 'Impale'], 5: ['Mortal Strike', 'Shield Discipline', 'Blood Thirst'] },
 mage: { 2: ['Ice Block', 'Arcane Focus', 'Winter’s Chill'], 3: ['Piercing Ice', 'Arcane Meditation', 'Impact'], 4: ['Arcane Mind', 'Shatter', 'Incinerate'], 5: ['Ice Barrier', 'Combustion', 'Arcane Power'] },
 hunter: { 2: ['Lightning Reflexes', 'Efficiency', 'Precision'], 3: ['Improved Hunter’s Mark', 'Improved Sting', 'Lethal Shots'], 4: ['Mortal Shots', 'Growl', 'Aimed Shot'], 5: ['Lacerate', 'Frenzy', 'Trueshot'] },
 rogue: { 2: ['Improved Sinister Strike', 'Ruthlessness', 'Opportunity'], 3: ['Improved Backstab', 'Relentless Strikes', 'Improved Ambush'], 4: ['Cold Blood', 'Improved Dual Wield', 'Premeditation'], 5: ['Adrenaline Rush', 'Preparation', 'Seal Fate'] },
 priest: { 2: ['Holy Specialization', 'Improved Pain', 'Improved Healing'], 3: ['Mental Strength', 'Inner Focus', 'Improved Smite'], 4: ['Holy Nova', 'Meditation', 'Darkness'], 5: ['Shadowform', 'Mental Agility', 'Divine Spirit'] },
 warlock: { 2: ['Improved Shadow Bolt', 'Demonic Embrace', 'Fel Stamina'], 3: ['Improved Immolate', 'Shadowburn', 'Sacrifice'], 4: ['Conflagrate', 'Siphon Life', 'Soothing Kiss'], 5: ['Unholy Power', 'Holocaust', 'Nightfall'] },
 druid: { 2: ['Moonfury', 'Ferocity', 'Omen of Clarity'], 3: ['Nature’s Grasp', 'Nature’s Grace', 'Improved Rejuvenation'], 4: ['Hurricane', 'Thick Hide', 'Weapon Balance'], 5: ['Strength of the Wild', 'Vengeance', 'Innervate'] },
 shaman: { 2: ['Elemental Focus', 'Improved Healing Wave', 'Improved Rockbiter'], 3: ['Call of Thunder', 'Thundering Strikes', 'Parry'], 4: ['Stormstrike', 'Elemental Fury', 'Nature’s Swiftness'], 5: ['Improved Windfury', 'Elemental Mastery', 'Mana Tide Totem'] },
 paladin: { 2: ['Improved Devotion', 'Holy Shield', 'Improved Righteousness'], 3: ['Improved Might', 'Reckoning', 'Mace Specialization'], 4: ['Vengeance', 'Benediction', 'Improved Holy Light'], 5: ['Holy Shock', 'Conviction', 'Blessing of Kings'] },
};
const plain = (name: string) => name.replace(/[’']/g, '');
const PALADIN = 'brandon-lightstone', id = (name: string) => p.cards.find(c => c.classId === 'paladin' && c.kind === 'talent' && c.name === name)!.id;
/** A campaign in which the Paladin has just reached `level`, with the talent choices that brings. */
function reached(level: number, rules = RULES_REVISION): State {
 const setup: Setup = { ...DEFAULT_SETUP, variants: { ...DEFAULT_SETUP.variants, rules } }, s = createGame(p, setup);
 awardXP(p, s.heroes.find(h => h.id === PALADIN)!, p.xp[level - 1]);
 return s;
}
const offered = (s: State) => legalActions(p, s).flatMap(c => c.type === 'talent' ? [card(p, c.card).name] : []).sort();

describe('talent levels', () => {
 it('are the levels printed on the cards: three talents of each level for every class', () => {
  for (const [classId, levels] of Object.entries(PRINTED)) for (const [level, names] of Object.entries(levels)) {
   const held = p.cards.filter(c => c.kind === 'talent' && c.classId === classId && c.level === Number(level)).map(c => plain(c.name)).sort();
   expect(held, `${classId} level ${level}`).toEqual(names.map(plain).sort());
  }
  expect(p.cards.filter(c => c.kind === 'talent')).toHaveLength(108);
 });
 it('offer a character of level 2 only talents of level 2', () => {
  const s = reached(2);
  expect(s.heroes.find(h => h.id === PALADIN)).toMatchObject({ level: 2, talentChoices: [2] });
  expect(offered(s)).toEqual(['Holy Shield', 'Improved Devotion', 'Improved Righteousness']);
  // Mace Specialization is a talent of level 3: the one a Paladin of level 2 used to be able to take.
  expect(() => apply(p, s, { type: 'talent', hero: PALADIN, card: id('Mace Specialization') })).toThrow(/unavailable/);
  expect(apply(p, s, { type: 'talent', hero: PALADIN, card: id('Holy Shield') }).heroes.find(h => h.id === PALADIN)!.talents).toEqual([id('Holy Shield')]);
 });
 it('offer levels 2 and 3 at level 3, 2 to 4 at level 4, and 2 to 5 at level 5', () => {
  for (const level of [3, 4, 5]) {
   // The character rose one level at a time: the earlier choices are made, the newest one is open.
   let s = reached(level);
   const hero = () => s.heroes.find(h => h.id === PALADIN)!;
   while (hero().talentChoices.length > 1) s = apply(p, s, legalActions(p, s).find(c => c.type === 'talent')!);
   const levels = [...new Set(legalActions(p, s).flatMap(c => c.type === 'talent' ? [card(p, c.card).level] : []))].sort();
   expect(levels, `level ${level}`).toEqual([2, 3, 4, 5].filter(v => v <= level));
   expect(offered(s).every(name => !hero().talents.includes(id(name)))).toBe(true);
  }
 });
 it('keep a campaign begun before the correction loadable: its choices replay, and it is offered talents by the printed level', () => {
  const old = reached(2, 5), taken = { type: 'talent' as const, hero: PALADIN, card: id('Mace Specialization') };
  // The choice made under the old level is still accepted, so the campaign's list of commands replays…
  expect(apply(p, old, taken).heroes.find(h => h.id === PALADIN)!.talents).toEqual([taken.card]);
  // …but it is no longer offered: from now on the old campaign goes by the printed levels too.
  expect(offered(old)).toEqual(['Holy Shield', 'Improved Devotion', 'Improved Righteousness']);
  // A save written before the correction carries the pack's earlier fingerprint and the rules revision it began with.
  const setup: Setup = { ...DEFAULT_SETUP, variants: { ...DEFAULT_SETUP.variants, rules: 5 } };
  const saved = (rules: number) => JSON.stringify({ ...newSession(p, { ...setup, variants: { ...setup.variants, rules } }), contentHash: '8f982b13' });
  expect(importSession(p, saved(5)).session.contentHash).toBe(contentHash(p));
  expect(contentHash(p)).not.toBe('8f982b13');
  // A campaign of the corrected rules cannot carry the earlier fingerprint.
  expect(() => importSession(p, saved(RULES_REVISION))).toThrow(/different version/);
 });
});
