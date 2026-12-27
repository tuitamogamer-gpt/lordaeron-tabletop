import { useState } from 'react';
import { ChartNoAxesColumn, ChevronRight } from 'lucide-react';
import { Modal } from '../components';
import { hitCount, percent, type diceOdds } from './dice-odds';

type Odds = ReturnType<typeof diceOdds>;

/** Keep the tray compact. The breakdown is available by mouse, touch and keyboard. */
export default function RollOdds({ odds, threat, greenEightOnly }: { odds: Odds; threat: number; greenEightOnly: boolean }) {
 const [open, setOpen] = useState(false);
 const { totals, thrown, kept, risked, reroll, atLeast } = odds;
 const title = reroll ? 'Reroll odds' : 'Roll odds';
 const current = kept + risked;
 const canGain = risked < thrown;
 const rate = canGain ? atLeast(current + 1) : 1 - atLeast(current);
 const label = !canGain ? 'to lose hits' : reroll ? 'to gain hits' : kept ? 'to add hits' : 'for 1+ hit';
 const mostLikely = Math.max(...totals);
 return <>
  <button type="button" className="tray-odds-button" aria-haspopup="dialog" aria-label={title + ' · ' + percent(rate) + ' ' + label} onClick={() => setOpen(true)}>
   <ChartNoAxesColumn size={14} aria-hidden/><b>{percent(rate)}</b> {label}<ChevronRight size={13} aria-hidden/>
  </button>
  {open && <Modal title={title} className="roll-odds-modal" onClose={() => setOpen(false)}>
   <div className="odds-content">
    <div className="odds-pool">
     <strong>{thrown} D8 · {threat}+ to hit</strong>
     {greenEightOnly && <span>Green dice need an 8</span>}
    </div>
    {(reroll || kept > 0) && <p>{hitCount(kept)} kept{reroll && <> · <b>{hitCount(risked)} at risk</b></>}</p>}
    {risked > 0 && canGain ? <dl className="odds-comparison" aria-label="Compared with keeping this roll">
     <div><dt>Fewer hits</dt><dd>{percent(1 - atLeast(current))}</dd></div>
     <div><dt>Same total</dt><dd>{percent(totals[current] ?? 0)}</dd></div>
     <div><dt>More hits</dt><dd>{percent(rate)}</dd></div>
    </dl> : <div className="odds-main" data-loss={!canGain || undefined}><strong>{percent(rate)}</strong>
     <span>{canGain ? 'chance of at least ' + hitCount(current + 1) : 'chance of losing hits'}</span>
    </div>}
    <ol className="odds-distribution" aria-label="Chance of each hit total">
     {totals.map((chance, hits) => chance > 0 && <li key={hits} data-likely={chance === mostLikely || undefined}>
      <span>{hitCount(hits)}</span>
      <span className="odds-track" aria-hidden><i style={{ width: chance * 100 + '%' }} /></span>
      <b>{percent(chance)}</b>
     </li>)}
    </ol>
    <p>Counts all dice that meet their target, including armor. Powers and enemy effects can change the final result.</p>
    <button type="button" className="quiet-button" onClick={() => setOpen(false)}>Back to dice</button>
   </div>
  </Modal>}
 </>;
}
