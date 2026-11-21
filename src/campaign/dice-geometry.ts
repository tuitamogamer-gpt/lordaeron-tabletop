import type { Color } from '../rules/model';

/**
 * The die as the small icon in a rules sentence draws it: the two faces a player sees of an eight-sided die at rest, the result
 * face as an upright triangle over the darker face under it. The dice of a combat are pictures of a modelled die (D8.tsx,
 * scripts/render-dice.py); this is what is left of the drawing they replaced, for an icon the size of a letter.
 */
type Vec = [number, number, number];
const r = 34, side = r * Math.SQRT2, height = side * Math.sqrt(3) / 2;
const equator: Vec[] = [[-r, 0, 0], [0, 0, r], [r, 0, 0], [0, 0, -r]];
// Eight triangular planes form a regular octahedron. Opposite faces sum to nine.
export const faces = [1, 2, 3, 4, 6, 5, 8, 7].map((value, i) => {
 const a: Vec = [0, i < 4 ? -r : r, 0], j = i % 4;
 const b = equator[i < 4 ? j : (j + 1) % 4], c = equator[i < 4 ? (j + 1) % 4 : j];
 const u = c.map((n, k) => (n - b[k]) / side) as Vec;
 const v = a.map((n, k) => ((b[k] + c[k]) / 2 - n) / height) as Vec;
 const w: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
 return { value, u, v, normal: w, origin: a.map((n, k) => n - side / 2 * u[k]) as Vec, vertices: [a, b, c] };
});
export type Face = typeof faces[number];

const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The die lies on a face and is seen from 53 degrees above the table, one edge of its result face toward the reader. */
export const pitch = 37;
/** A direction or a point of the die as the reader sees it, the face `up` toward him. X is to the right, y down, z toward the reader. */
export function seen(vector: readonly number[], up: Face): Vec {
 const x = dot(vector, up.u), y = dot(vector, up.v), z = dot(vector, up.normal), turn = pitch * Math.PI / 180;
 return [x, y * Math.cos(turn) - z * Math.sin(turn), y * Math.sin(turn) + z * Math.cos(turn)];
}

const resin: Record<Color, Vec> = { blue: [30, 124, 214], red: [200, 40, 48], green: [38, 160, 66] }, plain: Vec = [161, 169, 170];
/** The colour of a face under a light from the upper left: the result face, which looks up, is lit fully, the face under it at about three fifths. */
export function facetColor(normal: Vec, up: Face, color?: Color) {
 const light = .5 + .52 * Math.max(0, dot(seen(normal, up), [-.35, -.6, .72]));
 return `rgb(${(color ? resin[color] : plain).map(n => Math.round(Math.min(255, n * light))).join(' ')})`;
}

// The inline rules icon is the same die at rest, square to the reader: the result face and the face under it.
const glyphUp = faces.find(f => f.value === 8)!;
export const glyphFaces = faces.filter(f => seen(f.normal, glyphUp)[2] > .1).map(f => {
 const u = seen(f.u, glyphUp), v = seen(f.v, glyphUp), origin = seen(f.origin, glyphUp);
 return {
  value: f.value,
  points: f.vertices.map(point => { const p = seen(point, glyphUp); return `${+(p[0] + 36).toFixed(2)},${+(p[1] + 38).toFixed(2)}`; }).join(' '),
  plane: `matrix(${u[0]},${u[1]},${v[0]},${v[1]},${origin[0] + 36},${origin[1] + 38})`,
  fill: (color?: Color) => facetColor(f.normal, glyphUp, color),
 };
});
