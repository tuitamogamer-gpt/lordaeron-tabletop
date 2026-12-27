import { describe, expect, it } from 'vitest';
import { diceOdds, dieHits, percent } from '../src/campaign/dice-odds';
import type { Die } from '../src/rules/model';

const d = (id: number, value = 0, props?: Partial<Die>): Die =>
 ({ id, value, color: 'red', removed: false, spotted: false, rerolled: false, ...props });

describe('public dice odds', () => {
 it('counts the full distribution, with no chance of an impossible outcome', () => {
  const pool = [d(0), d(1), d(2), d(3)];
  const rolls = diceOdds(pool, 5);
  expect(rolls.totals).toEqual([1, 4, 6, 4, 1].map(n => n / 16));
  expect(rolls.atLeast(0)).toBe(1);
  expect(rolls.atLeast(2)).toBe(11/16);
  expect(rolls.atLeast(5)).toBe(0);
  expect(diceOdds(pool, 9).atLeast(1)).toBe(0);
  expect(diceOdds(pool, 1).atLeast(4)).toBe(1);
  expect(diceOdds([], 5).totals).toEqual([1]);
 });

 it('respects fixed dice, removed dice and an 8-only green lane', () => {
  const pool = [d(1, 7, { fixed: true }), d(2), d(3, 0, { color: 'green' }), d(4, 8, { removed: true })];
  const saved = structuredClone(pool);
  const odds = diceOdds(pool, 5, true);
  expect(odds.totals).toEqual([0, 7/16, 8/16, 1/16]);
  expect(odds.kept).toBe(1);
  expect(odds.thrown).toBe(2);
  expect(pool).toEqual(saved);
  expect(dieHits(d(1, 7, { color: 'green' }), 5, true)).toBe(false);
  expect(dieHits(d(1, 8, { color: 'green' }), 5, true)).toBe(true);
 });

 it('holds unselected hits and quantifies what a reroll risks', () => {
  const pool = [d(5, 6), d(9, 7), d(12, 3), d(22, 1)];
  const safe = diceOdds(pool, 5, false, [12, 22]);
  expect(safe.atLeast(2)).toBe(1);
  expect(safe.atLeast(3)).toBe(.75);
  expect(safe.risked).toBe(0);
  const mixed = diceOdds(pool, 5, false, [9, 22]);
  expect(mixed).toMatchObject({ risked: 1, kept: 1, thrown: 2 });
  expect(mixed.atLeast(2)).toBe(.75);
  expect(mixed.atLeast(3)).toBe(.25);
  expect(diceOdds(pool, 5, false, []).totals).toEqual([0, 0, 1]);
 });

 it('preserves rare outcomes when displaying rounded probabilities', () => {
  expect([0, .00001, .125, .6875, .99999, 1].map(percent)).toEqual(['0%', '<0.1%', '12.5%', '68.8%', '>99.9%', '100%']);
 });
});
