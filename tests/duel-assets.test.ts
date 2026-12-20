import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';

const asset = (name: string) => readFileSync('public/assets/combat-motion/' + name);

it('has a complete transparent sheet for each movement and the dice sparks', async () => {
 for (const fighter of ['knight', 'opponent']) {
  for (const [move, columns, rows] of [['Slash', 6, 6], ['Guard', 4, 3]] as const) {
   const file = asset(fighter + move + '.webp');
   expect(await sharp(file).metadata()).toMatchObject({ width: 448 * columns, height: 256 * rows, hasAlpha: true });
   const alpha = await sharp(file).extractChannel('alpha').raw().toBuffer();
   for (let frame = 0; frame < columns * rows; frame++) {
    const row = Math.floor(frame / columns) * 256 + 128;
    const start = row * 448 * columns + (frame % columns) * 448;
    const middle = alpha.subarray(start, start + 448);
    expect(middle.some(pixel => pixel > 240)).toBe(true);
    expect(middle[0]).toBe(0);
    expect(middle.at(-1)).toBe(0);
   }
  }
 }
 expect(await sharp(asset('impact.webp')).metadata()).toMatchObject({ width: 164 * 12, height: 164, hasAlpha: true });
 expect(await sharp(asset('arena.webp')).metadata()).toMatchObject({ width: 1008, height: 432 });
 expect(asset('arena.mp4').toString('ascii', 4, 8)).toBe('ftyp');
});
