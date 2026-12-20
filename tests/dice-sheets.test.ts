import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import sheet from '../src/data/dice-sheet.json';

/**
 * The dice are pictures of a die modelled in Blender (scripts/render-dice.py), laid out as one sheet per colour
 * (scripts/prepare-dice.py). These checks look at the sheets themselves: that every frame the game shows is there, that the die
 * lies in its frame where src/data/dice-sheet.json says, and that the frames are what the game takes them for.
 */
const COLOURS = ['red', 'blue', 'green'] as const, F = sheet.frame, file = (c: string) => `public/assets/dice/${c}.webp`;
type Frame = { rgb: Uint8Array; alpha: Uint8Array };
async function frames(colour: string) {
 const { data, info } = await sharp(file(colour)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
 const at = (column: number, row: number): Frame => {
  const rgb = new Uint8Array(F * F * 3), alpha = new Uint8Array(F * F);
  for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) { const i = ((row * F + y) * info.width + column * F + x) * 4, o = y * F + x; rgb.set(data.subarray(i, i + 3), o * 3); alpha[o] = data[i + 3]; }
  return { rgb, alpha };
 };
 return { info, at };
}
/** The box of the die in a frame: the columns and rows with several fully opaque pixels (the shadow is never opaque). */
function box({ alpha }: Frame) {
 const columns = Array.from({ length: F }, (_, x) => Array.from({ length: F }, (_, y) => alpha[y * F + x] >= 250).filter(Boolean).length), rows = Array.from({ length: F }, (_, y) => Array.from({ length: F }, (_, x) => alpha[y * F + x] >= 250).filter(Boolean).length);
 const xs = columns.flatMap((n, i) => n >= 4 ? [i] : []), ys = rows.flatMap((n, i) => n >= 4 ? [i] : []);
 return { left: xs[0], right: xs.at(-1)! + 1, top: ys[0], bottom: ys.at(-1)! + 1 };
}
/** The average colour of the die itself. */
function colourOf({ rgb, alpha }: Frame) {
 const sum = [0, 0, 0]; let n = 0;
 for (let i = 0; i < F * F; i++) if (alpha[i] >= 250) { n++; for (let k = 0; k < 3; k++) sum[k] += rgb[i * 3 + k]; }
 return sum.map(v => v / n);
}
/** How many pixels of the die are white ink. */
const ink = ({ rgb, alpha }: Frame) => Array.from({ length: F * F }, (_, i) => alpha[i] >= 250 && Math.min(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) > 170).filter(Boolean).length;
const differ = (a: Frame, b: Frame) => Array.from({ length: F * F }, (_, i) => Math.abs(a.rgb[i * 3] - b.rgb[i * 3]) + Math.abs(a.rgb[i * 3 + 1] - b.rgb[i * 3 + 1]) + Math.abs(a.rgb[i * 3 + 2] - b.rgb[i * 3 + 2]) > 90).filter(Boolean).length;

describe('the sheets of the rendered dice', () => {
 it('describes a sheet of two rows: eight results and the die before the roll, then the twelve steps of a turn', () => {
  expect(sheet).toMatchObject({ rows: 2, ready: 8, spin: 12 });
  expect(sheet.columns).toBeGreaterThanOrEqual(Math.max(sheet.ready + 1, sheet.spin));
  // The turn fills one row so that wrapping in either direction always shows a complete frame.
  expect(sheet.spin).toBe(sheet.columns);
  const css = readFileSync('src/campaign/dice.css', 'utf8').replace(/\s/g, '');
  expect(css).toContain('background-repeat:repeat-x');
  expect(css).toContain('steps(var(--d8-turn-steps),end)');
  expect(css).toContain('steps(var(--d8-rebound-steps),end)');
 });

 it('shows the result immediately without a moving die or shadow under reduced motion', () => {
  const reduced = readFileSync('src/campaign/dice.css', 'utf8').replace(/\s/g, '').split('@media(prefers-reduced-motion:reduce)')[1];
  for (const part of ['d8-tumble', 'd8-body', 'd8-sprite']) expect(reduced).toMatch(new RegExp(`\\.${part}[^{}]*\\{animation:none`));
  for (const part of ['d8-air', 'd8-contact']) expect(reduced).toMatch(new RegExp(`\\.${part}[^{}]*\\{display:none`));
 });

 it.each(COLOURS)('%s: every frame the game shows is there, and the die lies where the sheet says', async colour => {
  expect(existsSync(file(colour))).toBe(true);
  const { info, at } = await frames(colour);
  expect([info.width, info.height]).toEqual([sheet.columns * F, sheet.rows * F]);
  const rest = Array.from({ length: 8 }, (_, i) => at(i, 0));
  for (const [i, frame] of rest.entries()) {
   const b = box(frame), where = `${colour} ${i + 1}`;
   // The middle and the size of the die, as shares of the frame, within one pixel in a hundred.
   expect((b.left + b.right) / 2 / F, where).toBeCloseTo(sheet.centre[0], 1.7);
   expect((b.top + b.bottom) / 2 / F, where).toBeCloseTo(sheet.centre[1], 1.7);
   expect((b.right - b.left) / F, where).toBeCloseTo(sheet.body[0], 1.7);
   expect((b.bottom - b.top) / F, where).toBeCloseTo(sheet.body[1], 1.7);
   // A die at rest is a diamond: taller than wide, and upright.
   expect(b.bottom - b.top, where).toBeGreaterThan((b.right - b.left) * 1.15);
  }
  // The die before the roll and the twelve steps of the turn are all there, and stay inside their frames.
  for (const frame of [at(sheet.ready, 0), ...Array.from({ length: sheet.spin }, (_, k) => at(k, 1))]) {
   const b = box(frame);
   expect(b.right - b.left).toBeGreaterThan(F * 0.4);
   expect(b.left).toBeGreaterThan(2); expect(b.top).toBeGreaterThan(2); expect(b.right).toBeLessThan(F - 2); expect(b.bottom).toBeLessThan(F - 2);
  }
  // The cells of the first row after the die before the roll are empty.
  for (let c = sheet.ready + 1; c < sheet.columns; c++) expect(Math.max(...at(c, 0).alpha)).toBe(0);
 });

 it.each(COLOURS)('%s: each frame is the die of that colour with its own number, and ends in nothing at its edge', async colour => {
  const { at } = await frames(colour), rest = Array.from({ length: 8 }, (_, i) => at(i, 0));
  for (const frame of rest) {
   const [r, g, b] = colourOf(frame), strongest = Math.max(r, g, b);
   expect({ red: r, green: g, blue: b }[colour]).toBe(strongest);
   // Every frame has a number in white on it.
   expect(ink(frame)).toBeGreaterThan(60);
   // The picture fades out before the edge of its frame: the shadow does not end in a line.
   for (let i = 0; i < F; i++) for (const edge of [i, (F - 1) * F + i, i * F, i * F + F - 1]) expect(frame.alpha[edge]).toBeLessThanOrEqual(2);
  }
  // No two results are the same picture, and the die before the roll and the die in the air are other pictures again.
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) expect(differ(rest[i], rest[j]), `${colour} ${i + 1} and ${j + 1}`).toBeGreaterThan(40);
  expect(differ(at(sheet.ready, 0), rest[0])).toBeGreaterThan(400);
  const spin = Array.from({ length: sheet.spin }, (_, k) => at(k, 1));
  for (let k = 0; k < spin.length; k++) expect(differ(spin[k], spin[(k + 1) % spin.length]), `${colour} turn ${k}`).toBeGreaterThan(200);
 });

 it('keeps the three sheets small enough to load with the fight', () => {
  const total = COLOURS.reduce((sum, c) => sum + readFileSync(file(c)).length, 0);
  expect(total).toBeLessThan(700_000);
 });
});
