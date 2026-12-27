import type { Die } from '../rules/model';

/** The same check applies to real dice, a fixed die and each face considered in the odds. */
export function dieHits(die: Die, threat: number, greenEightOnly = false) {
 return !die.removed && die.value >= threat && (!greenEightOnly || die.color !== 'green' || die.value === 8);
}

/** Distribution of raw tray hits. No roll, random seed, simulated combat or unrevealed card is used.
 * A fixed die keeps its face on the first throw. Only explicitly selected dice change on a reroll. */
export function diceOdds(dice: Die[], threat: number, greenEightOnly = false, reroll?: number[]) {
 let chances = [1], kept = 0, risked = 0, thrown = 0;
 for (const die of dice) {
  if (die.removed) continue;
  const hit = dieHits(die, threat, greenEightOnly);
  if (reroll ? !reroll.includes(die.id) : die.fixed) {
   if (hit) kept++;
   continue;
  }
  if (reroll && hit) risked++;
  thrown++;
  let faces = 0;
  for (let value = 1; value <= 8; value++) {
   if (dieHits({ ...die, value }, threat, greenEightOnly)) faces++;
  }
  const chance = faces / 8;
  const next = Array<number>(chances.length + 1).fill(0);
  chances.forEach((n, i) => {
   next[i] += n * (1 - chance);
   next[i+1] += n * chance;
  });
  chances = next;
 }
 const totals = [...Array<number>(kept).fill(0), ...chances];
 const atLeast = (n: number) => totals.slice(Math.max(0, n)).reduce((a, b) => a + b, 0);
 return { totals, kept, risked, thrown, atLeast, reroll: !!reroll };
}

export const hitCount = (n: number) => n + (n === 1 ? ' hit' : ' hits');
export function percent(chance: number) {
 if (chance > 0 && chance < .001) return '<0.1%';
 if (chance < 1 && chance > .999) return '>99.9%';
 return Number((chance * 100).toFixed(1)) + '%';
}
