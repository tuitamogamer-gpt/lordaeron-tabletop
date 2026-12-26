import type { CSSProperties } from 'react';
import type { Die } from '../rules/model';
import sheet from '../data/dice-sheet.json';

/** A card name under a die: the first word on one line, the rest on the next, each cut with an ellipsis if it is too long. */
const sourceLines = (name: string) => { const [first, ...rest] = name.split(' '); return <><i>{first}</i>{rest.length > 0 && <> <i>{rest.join(' ')}</i></>}</>; };

/** A frame of a colour's sheet as a background position: its column and its row (scripts/prepare-dice.py lays the sheet out). */
export const frameAt = (column: number, row: number) => `${+(column / (sheet.columns - 1) * 100).toFixed(4)}% ${row / (sheet.rows - 1) * 100}%`;
/** The frame of a die at rest: the one with its result on top, or the die that has not been rolled. */
export const restFrame = (value: number) => value >= 1 && value <= 8 ? value - 1 : sheet.ready;
const SHEET_SIZE = `${sheet.columns * 100}% ${sheet.rows * 100}%`;

/** Deterministic, cosmetic throw. The result is never used to choose the trajectory.
 * The spin row tiles horizontally. Count whole Blender frames between impacts,
 * including when the die crosses either end of the sheet. */
function throwStyle(seed: number) {
 const direction = seed % 2 ? -1 : 1;
 const start = seed * 5 % sheet.spin, turns = 18 + seed % 5, rebound = 6 + seed % 3;
 const strike = start + direction * turns;
 return {
  '--d8-rise': (37 + seed % 18) / 100,
  '--d8-drift': direction * (14 + seed % 8) / 100,
  '--d8-tilt': `${direction * (13 + seed % 9)}deg`,
  '--d8-launch-frame': frameAt(start, 1), '--d8-strike-frame': frameAt(strike, 1),
  '--d8-final-frame': frameAt(strike + direction * rebound, 1),
  '--d8-turn-steps': turns, '--d8-rebound-steps': rebound,
 };
}

/**
 * An eight-sided die, as a picture of a real one: the die is modelled and rendered in Blender (scripts/render-dice.py), once
 * for each result as it lies on the table, once before it is rolled, and in twelve steps of a turn in the air. A die at rest
 * shows the frame of its result, on which the number on top is the bright one. A die that is thrown shows the turning frames
 * while it is in the air and its result when it lands (dice.css); a die that was not thrown lies still. Under a rolled die
 * stands whether it hit. A die that missed is dull, one that hit keeps its full colour and stands in a glow.
 *
 * (Until 21 Nov 2026 the die was drawn from eight flat triangles turned in the browser. It was an octahedron, but it never
 * looked like a die: no rounded edges, no gloss, no shadow of its own.)
 */
export default function D8({ die, hit = false, selected = false, selectionOrder, disabled = true, animate = true, index = 0, delay, source, omitted, highlighted, onSelect }: {
 die: Die; hit?: boolean; selected?: boolean; selectionOrder?: number; disabled?: boolean; index?: number; onSelect?: () => void;
 /** Pool preview only, before the player confirms the roll. */
 omitted?: 'Omitted' | 'Equipment';
 highlighted?: boolean;
 /** Whether this die is in the throw that is now in the air: only then does it turn and land. */
 animate?: boolean;
 /** When this die comes to rest after the first of its throw (ms): dice dropped on a table do not land together. */
 delay?: number;
 /** The card this die was taken for: named under the die until it is rolled, as each die on the table lies by its card. */
 source?: string;
}) {
 const result = die.removed ? 'removed' : omitted ? 'omitted' : die.value ? hit ? 'hit' : 'miss' : 'ready';
 const label = omitted ? `${die.color} D8 ${omitted === 'Equipment' ? 'removed by equipment' : 'omitted from roll'}`
  : disabled && animate && die.value > 0 && !die.removed ? `${die.color} D8 rolling` : `${die.color} D8 ${die.value || 'prepared'}, ${result}${die.rerolled ? ', rerolled' : ''}${die.spotted ? ', spotted' : ''}`;
 const named = !die.removed && !omitted && !die.value && !!source, rolling = animate && !die.removed && die.value > 0;
 // Leave a slightly different angle on the felt, independent of the face and of later selections.
 const seed = die.id * 7 + index * 2 + (die.rerolled ? 11 : 0);
 const style = {
  '--die-delay': `${delay ?? index % 7 * 20}ms`,
  '--d8-cx': sheet.centre[0], '--d8-cy': sheet.centre[1], '--d8-fill': sheet.body[1],
  '--d8-angle': `${die.value ? (seed + 2) % 13 - 6 : 0}deg`,
  ...(rolling && throwStyle(seed)),
 } as CSSProperties;
 return <button type="button" className={`combat-d8 physical-d8 ${die.color} ${result} ${named ? 'named' : ''} ${selected ? 'selected' : ''}`} style={style}
  data-highlighted={highlighted || undefined}
  aria-label={label} aria-description={`Die #${die.id}${source ? ` · from ${source}` : ''}${selected && selectionOrder ? ` · selection ${selectionOrder}` : ''}`} aria-pressed={selected} disabled={disabled || die.removed} onClick={onSelect} title={`${label}${source ? ` · from ${source}` : ''}`}>
  <span key={`${die.value}:${die.rerolled}`} className={`d8-tumble ${rolling ? 'rolling' : ''}`} aria-hidden="true">
   {rolling && <span className="d8-contact" />}
   <span className="d8-body">
    <span className="d8-sprite d8-rest" data-face={die.value || 'ready'} style={{ backgroundPosition: frameAt(restFrame(die.value), 0), backgroundSize: SHEET_SIZE }} />
    {rolling && <span className="d8-sprite d8-air" style={{ backgroundSize: SHEET_SIZE }} />}
   </span>
  </span>
  <span className={`d8-result ${named ? 'd8-source' : ''}`} aria-hidden="true">{die.removed ? <span>Removed</span> : omitted ?? (die.value ? hit ? 'HIT' : 'MISS' : source ? sourceLines(source) : 'D8')}</span>
  {(die.spotted || die.rerolled) && <span className="d8-mark" aria-hidden="true">{die.spotted ? '✦' : '↻'}</span>}
  {selected && selectionOrder && <span className="d8-selection-order" aria-hidden="true">{selectionOrder}</span>}
 </button>;
}
