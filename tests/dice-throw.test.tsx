// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import Combat from '../src/campaign/Combat';
import { thrownDice } from '../src/campaign/combat-flow';
import { DICE_STAGGER_MS, DICE_TOSS_MS } from '../src/campaign/table-time';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { beginBattle, chooseAttacker } from '../src/rules/combat';
import { hero } from '../src/rules/common';
import { settleAutomatic } from '../src/rules/effects';
import { apply, createGame } from '../src/rules/game';
import { legalActions } from '../src/rules/legal';
import { view } from '../src/rules/view';
import type { Color, Command, State } from '../src/rules/model';

beforeEach(() => {
 vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }); HTMLElement.prototype.scrollIntoView = vi.fn();
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/**
 * A reported fault (21 Nov 2026): "dice that are not rerolled should not turn again, even if the same number comes up". Every
 * die on the table tumbled with each throw, so a die that had not been touched looked as if it had been rolled again and had
 * landed on the number it already showed. Only the dice a command threw turn now.
 */
const MAGE = 'sofeea-icecall', FOCUS = 'mage-arcane-focus';
function fight(rows: [Color, number][], rerolls = 2) {
 const s = createGame(p, DEFAULT_SETUP), h = hero(s, MAGE);
 h.level = 2; h.talents = [FOCUS];
 s.enemies = [{ id: 'enemy', creature: 'murloc', color: 'green', region: 'brill' }];
 beginBattle(s, 'pve', [MAGE], ['enemy'], 'horde', 'brill'); chooseAttacker(p, s, MAGE); settleAutomatic(p, s);
 const a = s.battle!.active!; a.threat = 5; a.reroll = rerolls;
 a.dice = rows.map(([color, value], id) => ({ id, color, value, removed: false, rerolled: false, spotted: false }));
 s.battle!.stage = 'reroll';
 return s;
}
const rows: [Color, number][] = [['blue', 2], ['red', 1], ['blue', 5], ['green', 6]];
/** Whether each die is turning, in the order of the dice's numbers (the tray lays them out by colour). */
const turning = () => screen.getAllByRole('button').filter(b => / D8 /.test(b.getAttribute('aria-label') ?? '')).map(b => [Number(b.getAttribute('aria-description')!.match(/#(\d+)/)![1]), !!b.querySelector('.d8-tumble.rolling')] as const).sort((a, b) => a[0] - b[0]).map(v => v[1]);
const room = (s: State, extra: { busy: boolean; thrown?: number[] }) => ({ state: view(s), legal: legalActions(p, s), send: vi.fn(), botReady: false, botStep: vi.fn(), auto: false, toggleBots: vi.fn(), ...extra });

describe('which dice a command threw', () => {
 it('is every die on the roll of an attack', () => {
  const before = fight(rows.map(([c]) => [c, 0])), after = fight(rows);
  expect(thrownDice(p, before, after, { type: 'roll' })).toEqual([0, 1, 2, 3]);
  // The first attack of a fight, with nothing before it.
  expect(thrownDice(p, undefined, after)).toEqual([0, 1, 2, 3]);
 });

 it('is only the die that was rerolled', () => {
  const before = fight(rows), after = apply(p, before, { type: 'reroll', dice: [1] });
  expect(thrownDice(p, before, after, { type: 'reroll', dice: [1] })).toEqual([1]);
 });

 it('is that die also where it lands on the number it showed, and no other', () => {
  // The same table before and after: the reroll came up with the same result.
  const before = fight(rows), after = structuredClone(before); after.battle!.active!.dice[1].rerolled = true;
  expect(thrownDice(p, before, after, { type: 'reroll', dice: [1] })).toEqual([1]);
  // A talent's reroll does not even mark the die: the command says which dice it took.
  const focus: Command = { type: 'ability', hero: MAGE, card: FOCUS, ability: p.cards.find(c => c.id === FOCUS)!.abilities[0].id, args: { dice: [0, 2] } };
  expect(thrownDice(p, before, structuredClone(before), focus)).toEqual([0, 2]);
 });

 it('is the dice a talent rolled again, through the rules', () => {
  const before = fight(rows), focus = legalActions(p, before).find(c => c.type === 'ability' && c.card === FOCUS && c.args?.dice?.length === 2)!;
  const after = apply(p, before, focus);
  expect(thrownDice(p, before, after, focus).sort()).toEqual([0, 2]);
 });

 it('is nothing for a die that was only removed, and nothing outside a fight', () => {
  const before = fight(rows), after = structuredClone(before); after.battle!.active!.dice[3].removed = true;
  expect(thrownDice(p, before, after)).toEqual([]);
  expect(thrownDice(p, before, { ...after, phase: 'actions' })).toEqual([]);
 });

 it('is every die of the next attacker: those are other dice', () => {
  const before = fight(rows), after = structuredClone(before); after.battle!.active!.heroId = 'grumbaz-crowsblood';
  expect(thrownDice(p, before, after)).toEqual([0, 1, 2, 3]);
 });
});

describe('the dice on the table', () => {
 it('turn only where they were thrown: a reroll of one die leaves the others lying', () => {
  const s = apply(p, fight(rows), { type: 'reroll', dice: [1] });
  render(<Combat {...room(s, { busy: true, thrown: [1] })} />);
  expect(turning()).toEqual([false, true, false, false]);
 });

 it('turn only where a talent took them, though none of them is marked as rerolled', () => {
  const before = fight(rows), s = apply(p, before, legalActions(p, before).find(c => c.type === 'ability' && c.card === FOCUS && c.args?.dice?.length === 2)!);
  expect(s.battle!.active!.dice.some(d => d.rerolled)).toBe(false);
  render(<Combat {...room(s, { busy: true, thrown: [0, 2] })} />);
  expect(turning()).toEqual([true, false, true, false]);
 });

 it('all turn on the roll of an attack', () => {
  render(<Combat {...room(fight(rows), { busy: true, thrown: [0, 1, 2, 3] })} />);
  expect(turning()).toEqual([true, true, true, true]);
 });

 it('uses the table pace and throw order for the motion and the contact shadows', () => {
  const pace = .5;
  const { container } = render(<Combat {...room(fight(rows), { busy: true, thrown: [2, 0] })} live={pace} />);
  const duration = container.querySelector<HTMLElement>('.combat-workbench')!.style.getPropertyValue('--die-toss');
  expect(duration).toBe(`${Math.round(DICE_TOSS_MS * pace)}ms`);
  expect(container.querySelectorAll('.d8-contact')).toHaveLength(2);
  const delay = (id: number) => container.querySelector<HTMLElement>(`[aria-description="Die #${id}"]`)!.style.getPropertyValue('--die-delay');
  expect(delay(2)).toBe('0ms');
  expect(delay(0)).toBe(`${DICE_STAGGER_MS * pace}ms`);
 });

 it('lie still once the throw has come to rest', () => {
  render(<Combat {...room(fight(rows), { busy: false, thrown: [0, 1, 2, 3] })} />);
  expect(turning()).toEqual([false, false, false, false]);
 });

 it('where the throw was not seen being made (a game loaded in the middle of one), turn where the dice are marked as rerolled', () => {
  const s = apply(p, fight(rows), { type: 'reroll', dice: [1] });
  render(<Combat {...room(s, { busy: true })} />);
  expect(turning()).toEqual([false, true, false, false]);
 });
});
