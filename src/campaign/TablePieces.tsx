import { GameIcon } from './GameIcon';
import type { Faction } from '../rules/model';
import { SCANS } from './scan-assets';

/** The backs stay in their wells. A change of character remounts the pair without a flip. */
export function ActionDiscs({ actions, side }: { actions:number; side:Faction }) {
 const face = SCANS.tokens[side];
 return <span className="action-pips action-discs" aria-label={`${actions} ${actions === 1 ? 'action' : 'actions'} remaining`}>
  {[0, 1].map(slot => <span className="disc-well" key={slot} aria-hidden="true">
   <span className="turn-disc" data-spent={slot >= actions}>
    <span className="disc-front">{face ? <img src={face} alt="" draggable={false}/> : <GameIcon name="actions" size={22}/>}</span>
    <span className="disc-back">×</span>
   </span>
  </span>)}
 </span>;
}

/** The printed count stays exact even when a pile gets too tall to display. */
export function ResourcePile({ name, count }: { name:'health'|'energy'|'gold'; count:number }) {
 const height = Math.min(3, Math.max(1, count));
 return <span className="resource-pile" data-empty={count === 0} aria-hidden="true">
  {Array.from({length:height}, (_, i) => <GameIcon key={i} name={name} size={25}/>)}
 </span>;
}
