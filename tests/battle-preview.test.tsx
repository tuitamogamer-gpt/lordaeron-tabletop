// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BattlePreview from '../src/campaign/BattlePreview';
import { diceSettleMs, LIVE_BEATS } from '../src/campaign/table-time';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
function stage() {
 const { move, beat } = document.querySelector<HTMLElement>('.duel-stage')!.dataset;
 return `${move}/${beat}`;
}

describe('combat practice', () => {
 it('lets the player require several hits and updates the chances from the exact reroll selection', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const random = vi.spyOn(Math, 'random').mockReturnValueOnce(.75).mockReturnValue(0);
  render(<BattlePreview />);
  const goal = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Hits needed' });
  fireEvent.change(goal, { target: { value: '2' } });
  expect(screen.getByText('68.8%')).toBeTruthy();
  click('Roll 4 dice');
  expect(goal.disabled).toBe(true);
  expect(screen.getByText('87.5%')).toBeTruthy();
  click('red D8 7, hit');
  expect(screen.getByRole('status').textContent).toContain('1 hit at risk');
  expect(screen.getByText('68.8%')).toBeTruthy();
  click('red D8 7, hit');
  expect(random).toHaveBeenCalledTimes(4);
  click('Reroll (3)');
  expect(screen.getByText('Below goal')).toBeTruthy();
  click('Resolve');
  expect(screen.getByRole('status').textContent).toContain('Enemy strike');
  expect(goal.disabled).toBe(false);
  expect(random).toHaveBeenCalledTimes(7);
 });
 it('shows per-die odds and locks the chosen target until the roll is resolved', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.spyOn(Math, 'random').mockReturnValue(.75);
  render(<BattlePreview />);
  const target = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Practice hit target' });
  expect(screen.getByText('50% per die')).toBeTruthy();
  fireEvent.change(target, { target: { value: '8' } });
  expect(screen.getByText('12.5% per die')).toBeTruthy();
  click('Roll 4 dice');
  expect(target.disabled).toBe(true);
  expect(screen.getAllByRole('button', { name: 'red D8 7, miss' })).toHaveLength(4);
  click('Resolve');
  expect(target.disabled).toBe(false);
  fireEvent.change(target, { target: { value: '6' } });
  expect(screen.getAllByRole('button', { name: 'red D8 prepared, ready' })).toHaveLength(4);
  click('Roll 4 dice');
  expect(screen.getAllByRole('button', { name: 'red D8 7, hit' })).toHaveLength(4);
 });
 it('lets the player choose a move and watch a full exchange without rolling', () => {
  render(<BattlePreview />);
  expect(screen.getByRole('link', { name: 'Back to game' }).getAttribute('href')).toBe('./');
  click('Ranged');
  expect(screen.getAllByRole('button', { name: 'blue D8 prepared, ready' })).toHaveLength(4);
  click('Preview move');
  expect(stage()).toBe('ranged/anticipation');
  expect(button('Melee').disabled).toBe(true);
  advance(LIVE_BEATS.action);
  expect(stage()).toBe('ranged/action');
  expect(document.querySelector('.duel-contact')).toBeNull();
  advance(LIVE_BEATS.impact - LIVE_BEATS.action);
  expect(stage()).toBe('ranged/impact');
  expect(document.querySelector('.duel-contact')).toBeTruthy();
  advance(LIVE_BEATS.recovery - LIVE_BEATS.impact);
  expect(stage()).toBe('ranged/recovery');
  expect(document.querySelector('.duel-contact')).toBeNull();
  advance(LIVE_BEATS.complete - LIVE_BEATS.recovery);
  expect(button('Roll 4 dice').disabled).toBe(false);
  click('Replay');
  expect(stage()).toBe('ranged/anticipation');
 });

 it('plays whole frames on both sheets and cancels them when the beat ends', () => {
  const { container } = render(<BattlePreview />);
  const cancel = vi.fn();
  const animate = vi.fn((_frames: Keyframe[], _timing: KeyframeAnimationOptions) => ({ cancel }));
  container.querySelectorAll('.duel-piece span').forEach(piece => Object.defineProperty(piece, 'animate', { value: animate }));
  click('Preview move');
  expect(animate).toHaveBeenCalledTimes(2);
  advance(LIVE_BEATS.action);
  expect(cancel).toHaveBeenCalledTimes(2);
  const [swing, timing] = animate.mock.calls[2];
  expect(timing.duration).toBe(LIVE_BEATS.impact - LIVE_BEATS.action);
  expect(swing.every(frame => frame.easing === 'steps(1, end)')).toBe(true);
  advance(LIVE_BEATS.impact - LIVE_BEATS.action);
  expect(animate.mock.calls[4][0][0]).toEqual(swing.at(-1));
  advance(LIVE_BEATS.complete - LIVE_BEATS.impact);
  expect(cancel.mock.calls.length).toBe(animate.mock.calls.length);
 });

 it('waits until all dice land, rerolls just the chosen dice once and resolves the new result', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  const { container } = render(<BattlePreview />);
  click('Roll 4 dice');
  expect(stage()).toBe('rolling/idle');
  expect(container.querySelectorAll('.rolling')).toHaveLength(4);
  const inFlight = screen.getAllByRole('button', { name: 'red D8 rolling' });
  expect(inFlight).toHaveLength(4);
  expect(inFlight.every(die => die.title === 'red D8 rolling')).toBe(true);
  advance(diceSettleMs(4) - 1);
  expect(button('Reroll').disabled).toBe(true);
  advance(1);
  expect(button('Reroll (4)').disabled).toBe(false);
  const dice = screen.getAllByRole('button', { name: 'red D8 1, miss' });
  for (const d of dice.slice(1)) fireEvent.click(d);
  random.mockReturnValue(.999);
  click('Reroll (1)');
  expect(container.querySelectorAll('.rolling')).toHaveLength(1);
  expect(dice[0].querySelector('.rolling')).toBeTruthy();
  advance(diceSettleMs(1));
  expect(button('red D8 8, hit, rerolled')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'red D8 1, miss' })).toHaveLength(3);
  expect(button('Reroll used').disabled).toBe(true);
  click('Strike');
  expect(stage()).toBe('melee/anticipation');
  advance(LIVE_BEATS.complete);
  expect(screen.getByRole('status').textContent).toContain('1 hit out of 4');
  click('Roll again');
  advance(diceSettleMs(4));
  expect(screen.getAllByRole('button', { name: 'red D8 8, hit' })).toHaveLength(4);
  expect(button('Reroll').disabled).toBe(true);
 });

 it('plays the counterstrike when the player keeps four misses and cancels timers on exit', () => {
  vi.spyOn(Math, 'random').mockReturnValue(.49);
  const { unmount } = render(<BattlePreview />);
  click('Roll 4 dice');
  advance(diceSettleMs(4));
  click('Resolve');
  expect(stage()).toBe('hurt/anticipation');
  advance(LIVE_BEATS.impact);
  expect(screen.getByRole('status').textContent).toContain('Enemy strike');
  unmount();
  expect(vi.getTimerCount()).toBe(0);
 });

 it('gives immediate results with reduced motion and clears the tray when changing moves', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.spyOn(Math, 'random').mockReturnValue(.5);
  const { container } = render(<BattlePreview />);
  click('Guard');
  click('Roll 4 dice');
  expect(container.querySelector('.rolling, video')).toBeNull();
  expect(screen.getAllByRole('button', { name: 'green D8 5, hit' })).toHaveLength(4);
  click('Block');
  expect(stage()).toBe('defend/idle');
  expect(screen.getByRole('status').textContent).toContain('Attack blocked');
  click('Melee');
  expect(screen.getAllByRole('button', { name: 'red D8 prepared, ready' })).toHaveLength(4);
  expect(vi.getTimerCount()).toBe(0);
 });
});
