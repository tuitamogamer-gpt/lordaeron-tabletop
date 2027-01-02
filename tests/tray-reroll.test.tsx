// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Combat from '../src/campaign/Combat';
import CombatAbilities, { type AbilityCommand } from '../src/campaign/CombatAbilities';
import { trayChoice, trayLimit, trayRerolls } from '../src/campaign/tray-reroll';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { beginBattle, chooseAttacker } from '../src/rules/combat';
import { hero } from '../src/rules/common';
import { settleAutomatic } from '../src/rules/effects';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { view } from '../src/rules/view';
import type { BattleStage, Color, State } from '../src/rules/model';

beforeEach(() => {
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }); HTMLElement.prototype.scrollIntoView = vi.fn();
 // jsdom has no modal dialogs: an open one is one with the attribute.
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/**
 * Talents that roll chosen dice again by themselves. Until 21 Nov 2026 the power's row listed every combination of dice
 * ("Dice: blue 2 (#0), blue 5 (#3)") beside a checkbox "Use selected tray dice". They are played as the step's own reroll is:
 * the dice are selected in the tray and a button rolls them.
 */
const MAGE = 'sofeea-icecall', FOCUS = 'mage-arcane-focus';
function fight(id: string, talent: string, level: number, stage: BattleStage, rows: [Color, number][], rerolls = 1) {
 const s = createGame(p, DEFAULT_SETUP), h = hero(s, id);
 h.level = level; h.talents = [talent];
 s.enemies = [{ id: 'enemy', creature: 'murloc', color: 'green', region: 'brill' }];
 beginBattle(s, 'pve', [id], ['enemy'], 'horde', 'brill'); chooseAttacker(p, s, id); settleAutomatic(p, s);
 const a = s.battle!.active!; a.threat = 5; a.reroll = rerolls;
 a.dice = rows.map(([color, value], n) => ({ id: n, color, value, removed: false, rerolled: false, spotted: false }));
 s.battle!.stage = stage;
 return s;
}
const skills = (s: State) => legalActions(p, s).filter((c): c is AbilityCommand => c.type === 'ability');
const room = (s: State) => ({ state: view(s), legal: legalActions(p, s), send: vi.fn(), busy: false, botReady: false, botStep: vi.fn(), auto: false, toggleBots: vi.fn() });
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('which powers are rerolls of chosen dice', () => {
 it('are the three talents whose whole effect is that reroll', () => {
  const found = p.cards.filter(c => c.abilities.some(a => a.effects.some(e => e.op === 'reroll-selected')));
  expect(found.map(c => c.name).sort()).toEqual(['Arcane Focus', "Nature's Grasp", 'Opportunity']);
  // Each has nothing else to choose, so the dice selected in the tray say everything.
  for (const c of found) for (const a of c.abilities) expect(a.effects.map(e => e.op), c.name).toEqual(['reroll-selected']);
 });

 it('Arcane Focus takes as many blue dice as the mage has levels, and no more than lie on the table', () => {
  const two = trayRerolls(p, skills(fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['blue', 5], ['blue', 7], ['red', 1]])));
  expect(two).toHaveLength(1);
  expect(two[0]).toMatchObject({ hero: MAGE, card: FOCUS, name: 'Arcane Focus', max: 2, colors: ['blue'] });
  expect(trayLimit(two[0])).toBe('up to 2 blue dice');
  // Three blue dice taken one or two at a time.
  expect(two[0].commands).toHaveLength(6);
  const five = trayRerolls(p, skills(fight(MAGE, FOCUS, 5, 'reroll', [['blue', 2], ['blue', 5], ['blue', 7], ['red', 1]])));
  expect(five[0].max).toBe(3);
  const one = trayRerolls(p, skills(fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['red', 1]])));
  expect(trayLimit(one[0])).toBe('1 blue die');
 });

 it('finds the command for exactly the selected dice, in any order, and none for dice the talent may not take', () => {
  const s = fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['red', 1], ['blue', 5], ['blue', 7]]), [focus] = trayRerolls(p, skills(s));
  expect(trayChoice(focus, [2, 0])?.args?.dice?.slice().sort()).toEqual([0, 2]);
  expect(trayChoice(focus, [3])?.args?.dice).toEqual([3]);
  expect(trayChoice(focus, [])).toBeUndefined();
  expect(trayChoice(focus, [1])).toBeUndefined();            // a red die
  expect(trayChoice(focus, [0, 1])).toBeUndefined();         // a blue and a red
  expect(trayChoice(focus, [0, 2, 3])).toBeUndefined();      // more than her level
 });

 it('Nature’s Grasp is one too, before the rerolls, for green dice', () => {
  // The druid of the standard roster stands with the Alliance in Southshore.
  const druid = DEFAULT_SETUP.roster.find(id => p.characters.find(c => c.id === id)!.classId === 'druid')!;
  const s = createGame(p, DEFAULT_SETUP), h = hero(s, druid);
  h.level = 3; h.talents = ['druid-natures-grasp']; s.faction = 'alliance';
  s.enemies = [{ id: 'enemy', creature: 'murloc', color: 'green', region: 'southshore' }];
  beginBattle(s, 'pve', [druid], ['enemy'], 'alliance', 'southshore'); chooseAttacker(p, s, druid); settleAutomatic(p, s);
  s.battle!.active!.dice = ([['green', 2], ['green', 3], ['red', 1]] as [Color, number][]).map(([color, value], id) => ({ id, color, value, removed: false, rerolled: false, spotted: false }));
  s.battle!.stage = 'after-pool';
  const [grasp] = trayRerolls(p, skills(s));
  expect(grasp).toMatchObject({ name: "Nature's Grasp", max: 2, colors: ['green'] });
  expect(trayChoice(grasp, [0, 1])).toBeDefined();
  expect(trayChoice(grasp, [2])).toBeUndefined();
 });

 it('a power that changes or removes chosen dice is not: it keeps its own choices', () => {
  const s = fight(MAGE, 'mage-winters-chill', 5, 'pool', [['red', 4], ['blue', 2]]);
  expect(skills(s).some(c => c.card === 'mage-winters-chill' && c.args?.dice)).toBe(true);
  expect(trayRerolls(p, skills(s))).toEqual([]);
 });
});

describe('the talent’s reroll is apart from the rerolls of the step', () => {
 it('does not spend a reroll, and leaves the die free to be rerolled', () => {
  const s = fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['red', 1]], 1), [focus] = trayRerolls(p, skills(s));
  const after = apply(p, s, trayChoice(focus, [0])!), a = after.battle!.active!;
  expect(after.battle!.stage).toBe('reroll');
  expect(a.reroll).toBe(1);
  expect(a.dice[0].rerolled).toBe(false);
  expect(legalActions(p, after)).toContainEqual({ type: 'reroll', dice: [0] });
  // The talent itself is used once in the attack.
  expect(trayRerolls(p, skills(after))).toEqual([]);
 });

 it('may still take a die that the step’s reroll has already rolled again', () => {
  const s = fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['red', 1]], 1), after = apply(p, s, { type: 'reroll', dice: [0] });
  expect(after.battle!.active!.dice[0].rerolled).toBe(true);
  expect(legalActions(p, after).some(c => c.type === 'reroll' && c.dice.includes(0))).toBe(false);
  expect(trayChoice(trayRerolls(p, skills(after))[0], [0])).toBeDefined();
 });
});

describe('the talent’s own row', () => {
 const row = (s: State, dice: number[], send = vi.fn()) => { const r = render(<CombatAbilities commands={skills(s).filter(c => c.card === FOCUS)} state={view(s)} dice={dice} send={send} busy={false}/>); return { send, ...r }; };
 const s = () => fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['red', 1], ['blue', 5]]);

 it('has no list of combinations and no checkbox: it asks for dice in the tray', () => {
  row(s(), []);
  const power = screen.getByRole('region', { name: 'Arcane Focus power' });
  expect(within(power).queryByRole('radiogroup')).toBeNull();
  expect(within(power).queryByRole('combobox')).toBeNull();
  expect(within(power).queryByRole('checkbox')).toBeNull();
  expect(within(power).getByText('Select up to 2 blue dice in the tray, then press Use.')).toBeTruthy();
  expect(within(power).getByText(/This is apart from your rerolls: a die may be rolled again by both\./)).toBeTruthy();
  expect(button('Use Arcane Focus · 0 energy').disabled).toBe(true);
 });

 it('plays with the dice selected in the tray', () => {
  const { send } = row(s(), [2, 0]);
  expect(screen.getByText('2 selected: blue 5, blue 2. Use rolls them again.')).toBeTruthy();
  fireEvent.click(button('Use Arcane Focus · 0 energy'));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toMatchObject({ type: 'ability', hero: MAGE, card: FOCUS });
  expect(send.mock.calls[0][0].args.dice.slice().sort()).toEqual([0, 2]);
 });

 it('does not play with dice it may not take, and says what it takes', () => {
  const { send } = row(s(), [1]);
  expect(screen.getByText('Arcane Focus takes up to 2 blue dice. Change the selection in the tray.')).toBeTruthy();
  expect(button('Use Arcane Focus · 0 energy').disabled).toBe(true);
  fireEvent.click(button('Use Arcane Focus · 0 energy'));
  expect(send).not.toHaveBeenCalled();
 });
});

describe('the combat room', () => {
 const s = () => fight(MAGE, FOCUS, 2, 'reroll', [['blue', 2], ['red', 1], ['blue', 5]], 1);

 it('keeps Arcane Focus available against a Ghoul without promising a normal reroll', () => {
  const state = s(); state.enemies[0].creature = 'ghoul';
  const pr = room(state); render(<Combat {...pr} />);
  expect(screen.queryByRole('button', { name: /^Reroll selected/ })).toBeNull();
  expect(screen.queryByText(/a die may be rolled again by both/)).toBeNull();
  expect(screen.getByText(/Arcane Focus can still roll up to 2 blue dice again/)).toBeTruthy();
  fireEvent.click(button('blue D8 2, miss'));
  fireEvent.click(button(/^Arcane Focus · reroll selected \(1\)/));
  expect(pr.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'ability', card: FOCUS, args: { dice: [0] } }));
  const after = apply(p, state, pr.send.mock.calls[0][0]);
  expect(after.battle!.active!.reroll).toBe(1);
  expect(legalActions(p, after).some(c => c.type === 'reroll')).toBe(false);
 });

 it('puts the talent’s reroll beside the step’s own, and both take the dice selected in the tray', () => {
  const pr = room(s()); render(<Combat {...pr} />);
  expect(button('Reroll selected (0)').disabled).toBe(true);
  expect(button(/^Arcane Focus · reroll selected \(0\)/).disabled).toBe(true);
  expect(button(/^Arcane Focus · reroll selected/).textContent).toContain('does not spend a reroll');
  expect(screen.getByText(/Arcane Focus rolls up to 2 blue dice again, apart from your rerolls\./)).toBeTruthy();
  fireEvent.click(button('blue D8 2, miss'));
  expect(button('Reroll selected (1)').disabled).toBe(false);
  expect(button(/^Arcane Focus · reroll selected \(1\)/).disabled).toBe(false);
  fireEvent.click(button(/^Arcane Focus · reroll selected \(1\)/));
  expect(pr.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'ability', card: FOCUS, args: { dice: [0] } }));
  // The selection is spent with the roll.
  expect(button('Reroll selected (0)').disabled).toBe(true);
 });

 it('keeps the talent’s button off for dice that are not its to roll, while the step’s reroll takes them', () => {
  const pr = room(s()); render(<Combat {...pr} />);
  fireEvent.click(button('red D8 1, miss'));
  expect(button(/^Arcane Focus · reroll selected \(1\)/).disabled).toBe(true);
  expect(button('Reroll selected (1)').disabled).toBe(false);
  fireEvent.click(button('Reroll selected (1)'));
  expect(pr.send).toHaveBeenCalledExactlyOnceWith({ type: 'reroll', dice: [1] });
 });

 it('lets the talent take two dice when the step has only one reroll', () => {
  const pr = room(s()); render(<Combat {...pr} />);
  fireEvent.click(button('blue D8 2, miss')); fireEvent.click(button('blue D8 5, hit'));
  expect(button('Reroll selected (2)').disabled).toBe(true);
  expect(button(/^Arcane Focus · reroll selected \(2\)/).disabled).toBe(false);
  // Two dice are more than the one reroll, but not more than the talent takes: nothing asks the player to deselect.
  expect(screen.queryByText(/Choose at most 1 die/)).toBeNull();
 });

 it('shows no such button to a character without the talent', () => {
  const plain = s(); hero(plain, MAGE).talents = [];
  render(<Combat {...room(plain)} />);
  expect(screen.queryByRole('button', { name: /Arcane Focus/ })).toBeNull();
  expect(button('Reroll selected (0)')).toBeTruthy();
 });
});
