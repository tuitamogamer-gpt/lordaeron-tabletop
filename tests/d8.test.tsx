// @vitest-environment jsdom
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import D8, { frameAt, restFrame } from '../src/campaign/D8';
import RulesText from '../src/campaign/RulesText';
import { faces, glyphFaces } from '../src/campaign/dice-geometry';
import sheet from '../src/data/dice-sheet.json';
import type { Die } from '../src/rules/model';

afterEach(cleanup);
const die: Die = { id: 1, color: 'blue', value: 8, removed: false, rerolled: false, spotted: false };
const rest = (container: HTMLElement) => container.querySelector<HTMLElement>('.d8-rest')!;

/**
 * The die is a picture of a modelled one (docs/DICE-BLENDER-2026-11-21.md): scripts/render-dice.py models it in Blender and
 * renders every result, scripts/prepare-dice.py lays the renders out as one sheet per colour, and D8.tsx shows the frame of
 * the die's result. tests/dice-sheets.test.ts looks at the sheets themselves.
 */
describe('the die is a picture of its result', () => {
 it('shows the frame with its result on top: the first eight of the first row', () => {
  for (let value = 1; value <= 8; value++) {
   const { container, unmount } = render(<D8 die={{ ...die, value }} animate={false} />);
   expect(rest(container).getAttribute('data-face')).toBe(String(value));
   expect(rest(container).style.backgroundPosition).toBe(frameAt(value - 1, 0));
   expect(rest(container).style.backgroundSize).toBe(`${sheet.columns * 100}% ${sheet.rows * 100}%`);
   unmount();
  }
  // Eight different frames, evenly spaced across the sheet.
  expect(new Set(Array.from({ length: 8 }, (_, i) => frameAt(restFrame(i + 1), 0))).size).toBe(8);
  expect(frameAt(0, 0)).toBe('0% 0%');
  expect(frameAt(sheet.columns - 1, 1)).toBe('100% 100%');
 });

 it('shows a die that has not been rolled as the frame after them, and never as a result', () => {
  const { container } = render(<D8 die={{ ...die, value: 0 }} />);
  expect(restFrame(0)).toBe(sheet.ready);
  expect(sheet.ready).toBe(8);
  expect(rest(container).getAttribute('data-face')).toBe('ready');
  expect(rest(container).style.backgroundPosition).toBe(frameAt(sheet.ready, 0));
  expect(container.querySelector('.d8-result')?.textContent).toBe('D8');
  expect(screen.getByRole('button', { name: 'blue D8 prepared, ready' })).toBeTruthy();
  // Nothing is thrown before the roll, whatever the table is doing.
  expect(container.querySelector('.rolling')).toBeNull();
  expect(container.querySelector('.d8-air')).toBeNull();
 });

 it('tells the stylesheet where in its frame the die lies', () => {
  render(<D8 die={die} />);
  const style = screen.getByRole('button').style;
  expect(Number(style.getPropertyValue('--d8-cx'))).toBe(sheet.centre[0]);
  expect(Number(style.getPropertyValue('--d8-cy'))).toBe(sheet.centre[1]);
  expect(Number(style.getPropertyValue('--d8-fill'))).toBe(sheet.body[1]);
 });

 it('says under the die whether it hit, and carries the state for the stylesheet', () => {
  const { container, rerender } = render(<D8 die={die} hit animate={false} />);
  expect(container.querySelector('.d8-result')?.textContent).toBe('HIT');
  expect(screen.getByRole('button').className).toContain('hit');
  rerender(<D8 die={die} animate={false} />);
  expect(container.querySelector('.d8-result')?.textContent).toBe('MISS');
  expect(screen.getByRole('button').className).toContain('miss');
  rerender(<D8 die={{ ...die, removed: true }} animate={false} />);
  expect(container.querySelector('.d8-result')?.textContent).toBe('Removed');
  expect(screen.getByRole('button').className).toContain('removed');
  for (const colour of ['red', 'blue', 'green'] as const) { rerender(<D8 die={{ ...die, color: colour }} animate={false} />); expect(screen.getByRole('button').className).toContain(colour); }
 });
});

describe('a die turns in the air only when it is thrown', () => {
 it('shows the turning frames over its result while it is thrown', () => {
  const { container } = render(<D8 die={die} animate />);
  expect(container.querySelector('.d8-tumble')!.className).toContain('rolling');
  expect(container.querySelector('.d8-contact + .d8-body .d8-air')).toBeTruthy();
  // The result lies under them from the start: the stylesheet shows it when the die lands.
  expect(rest(container).getAttribute('data-face')).toBe('8');
 });

 it('steps through whole frames in either direction and loses spin on the first bounce', () => {
  const { rerender } = render(<D8 die={die} />);
  const style = screen.getByRole('button').style;
  const column = (name: string) => parseFloat(style.getPropertyValue(name)) * (sheet.columns - 1) / 100;
  const directions = new Set<number>(), heights = new Set<string>();
  for (let id = 0; id < 8; id++) {
   rerender(<D8 die={{ ...die, id }} index={id} />);
   const start = column('--d8-launch-frame'), strike = column('--d8-strike-frame'), end = column('--d8-final-frame');
   const turns = Number(style.getPropertyValue('--d8-turn-steps')), rebound = Number(style.getPropertyValue('--d8-rebound-steps'));
   expect(start).toBeCloseTo(Math.round(start), 4);
   expect(Number.isInteger(turns) && Number.isInteger(rebound)).toBe(true);
   expect(Math.abs(strike - start)).toBeCloseTo(turns, 4);
   expect(Math.abs(end - strike)).toBeCloseTo(rebound, 4);
   expect((end - strike) * (strike - start)).toBeGreaterThan(0);
   expect(turns / .50).toBeGreaterThan(rebound / .28);
   directions.add(Math.sign(strike - start));
   heights.add(style.getPropertyValue('--d8-rise'));
  }
  expect(directions.size).toBe(2);
  expect(heights.size).toBeGreaterThan(1);
 });

 it('keeps the throw independent of the result and lands on the face supplied by the rules', () => {
  const { container, rerender } = render(<D8 die={die} hit />);
  const button = screen.getByRole('button'), flight = button.style.cssText;
  for (let value = 1; value <= 8; value++) {
   rerender(<D8 die={{ ...die, value }} hit={value >= 5} />);
   expect(button.style.cssText).toBe(flight);
   expect(rest(container).style.backgroundPosition).toBe(frameAt(value - 1, 0));
  }
  rerender(<D8 die={{ ...die, removed: true }} />);
  expect(container.querySelector('.rolling,.d8-air,.d8-contact')).toBeNull();
  expect(button.style.getPropertyValue('--d8-rise')).toBe('');
 });

 it('lies still when it is not in the throw', () => {
  const { container } = render(<D8 die={die} animate={false} />);
  expect(container.querySelector('.rolling')).toBeNull();
  expect(container.querySelector('.d8-air')).toBeNull();
 });

 it('preserves selection, a new throw on a reroll, removal and accessible labels', () => {
  const onSelect = vi.fn();
  const { container, rerender } = render(<D8 die={die} hit disabled={false} onSelect={onSelect} selected selectionOrder={2} />);
  const button = screen.getByRole('button', { name: 'blue D8 8, hit' });
  expect(button.getAttribute('aria-description')).toBe('Die #1 · selection 2');
  expect(container.querySelector('.d8-selection-order')?.textContent).toBe('2');
  fireEvent.click(button); expect(onSelect).toHaveBeenCalledOnce();
  // A reroll is a new throw: the turning die is a new element, so its motion begins again.
  const firstTumble = container.querySelector('.d8-tumble');
  rerender(<D8 die={{ ...die, rerolled: true }} disabled={false} onSelect={onSelect} />);
  expect(container.querySelector('.d8-tumble')).not.toBe(firstTumble);
  expect(container.querySelector('.rolling')).toBeTruthy();
  expect(container.querySelector('.d8-mark')?.textContent).toBe('↻');
  rerender(<D8 die={{ ...die, removed: true }} disabled={false} onSelect={onSelect} animate={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'blue D8 8, removed' }));
  expect(onSelect).toHaveBeenCalledOnce();
  expect(container.querySelector('.rolling')).toBeNull();
 });

 it('names the card a prepared die was taken for', () => {
  const { container } = render(<D8 die={{ ...die, value: 0 }} source="Rusty Sword" />);
  expect(container.querySelector('.d8-source')?.textContent).toBe('Rusty Sword');
  expect(screen.getByRole('button').className).toContain('named');
 });
});

describe('the die icon in a rules sentence', () => {
 it('uses matching triangular dice icons without adding numbers to the rules sentence', () => {
  const { container } = render(<RulesText>Roll 2 red/blue dice and remove one die of any color.</RulesText>);
  expect(screen.getByRole('img', { name: 'red/blue dice' })).toBeTruthy();
  expect(container.textContent).toBe('Roll 2 /dice and remove one die of any color.');
  const icons = [...container.querySelectorAll('.rule-die')];
  expect(icons.map(icon => icon.getAttribute('data-die-color'))).toEqual(['red', 'blue']);
  expect(container.querySelector('.rule-die image')).toBeNull();
  for (const icon of icons) {
   // The icon is the die at rest, square to the reader: its result face and the face under it.
   expect(icon.querySelectorAll('.die-facet')).toHaveLength(2);
   for (const face of icon.querySelectorAll('polygon')) expect(face.getAttribute('points')?.split(' ')).toHaveLength(3);
   expect(icon.querySelectorAll('.die-numeral')).toHaveLength(1);
  }
 });

 it('draws the two faces a reader sees of a die at rest: an upright triangle over one that points down', () => {
  expect(faces.map(f => f.value).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(glyphFaces.map(f => f.value)).toContain(8);
  expect(glyphFaces).toHaveLength(2);
  const [top, under] = [glyphFaces.find(f => f.value === 8)!, glyphFaces.find(f => f.value !== 8)!].map(f => f.points.split(' ').map(pair => pair.split(',').map(Number)));
  // Sharing the middle line of a 72 by 76 box.
  expect(Math.min(...top.map(p => p[1]))).toBeCloseTo(4, 0);
  expect(Math.max(...under.map(p => p[1]))).toBeCloseTo(72, 0);
  expect(top.filter(p => Math.abs(p[1] - 38) < 2)).toHaveLength(2);
  expect(under.filter(p => Math.abs(p[1] - 38) < 2)).toHaveLength(2);
  expect(glyphFaces[0].fill('red')).toMatch(/^rgb\(/);
 });
});
