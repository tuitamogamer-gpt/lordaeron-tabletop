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
export default function D8({ die, hit = false, selected = false, selectionOrder, disabled = true, animate = true, index = 0, delay, source, onSelect }: {
 die: Die; hit?: boolean; selected?: boolean; selectionOrder?: number; disabled?: boolean; index?: number; onSelect?: () => void;
 /** Whether this die is in the throw that is now in the air: only then does it turn and land. */
 animate?: boolean;
 /** When this die comes to rest after the first of its throw (ms): dice dropped on a table do not land together. */
 delay?: number;
 /** The card this die was taken for: named under the die until it is rolled, as each die on the table lies by its card. */
 source?: string;
}) {
 const result = die.removed ? 'removed' : die.value ? hit ? 'hit' : 'miss' : 'ready';
 const label = `${die.color} D8 ${die.value || 'prepared'}, ${result}${die.rerolled ? ', rerolled' : ''}${die.spotted ? ', spotted' : ''}`;
 const named = !die.removed && !die.value && !!source, rolling = animate && die.value > 0;
 // Where the die lies in its frame, for the stylesheet to place and size it by.
 // and by the die's number where in its turn it begins and which way it turns, so that dice thrown together differ.
 const style = { '--die-delay': `${delay ?? index % 7 * 20}ms`, '--d8-cx': sheet.centre[0], '--d8-cy': sheet.centre[1], '--d8-fill': sheet.body[1], '--d8-phase': -(die.id * 5 % sheet.spin) / sheet.spin, '--d8-way': die.id % 2 ? 'reverse' : 'normal' } as CSSProperties;
 return <button type="button" className={`combat-d8 physical-d8 ${die.color} ${result} ${named ? 'named' : ''} ${selected ? 'selected' : ''}`} style={style}
  aria-label={label} aria-description={`Die #${die.id}${source ? ` · from ${source}` : ''}${selected && selectionOrder ? ` · selection ${selectionOrder}` : ''}`} aria-pressed={selected} disabled={disabled || die.removed} onClick={onSelect} title={`${label} · #${die.id}${source ? ` · from ${source}` : ''}`}>
  <span key={`${die.value}:${die.rerolled}`} className={`d8-tumble ${rolling ? 'rolling' : ''}`} aria-hidden="true">
   <span className="d8-sprite d8-rest" data-face={die.value || 'ready'} style={{ backgroundPosition: frameAt(restFrame(die.value), 0), backgroundSize: SHEET_SIZE }} />
   {rolling && <span className="d8-sprite d8-air" style={{ backgroundSize: SHEET_SIZE }} />}
  </span>
  <span className={`d8-result ${named ? 'd8-source' : ''}`} aria-hidden="true">{die.removed ? 'Removed' : die.value ? hit ? 'HIT' : 'MISS' : source ? sourceLines(source) : 'D8'}</span>
  {(die.spotted || die.rerolled) && <span className="d8-mark" aria-hidden="true">{die.spotted ? '✦' : '↻'}</span>}
  {selected && selectionOrder && <span className="d8-selection-order" aria-hidden="true">{selectionOrder}</span>}
 </button>;
}
