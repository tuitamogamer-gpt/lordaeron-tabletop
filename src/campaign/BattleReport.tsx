import { Flag, Footprints, ShieldCheck, Skull } from 'lucide-react';
import { BASE_PACK as p } from '../data/base';
import { capacity, character, faction } from '../rules/common';
import type { GameView } from '../rules/view';
import { regionName } from './event-text';
import { GameIcon } from './GameIcon';
import { HeroPortrait } from './parts';

/** Show the actual characters at the end of the fight, including anyone who left it.
 * Rewards and combat-end powers have not yet been applied. No local roll history is required. */
export default function BattleReport({ state }: { state: GameView }) {
 const b = state.battle!;
 const escaped = b.report.filter(line => line.startsWith('escaped:')).map(line => line.slice('escaped:'.length));
 const party = [...new Set([...b.participants, ...escaped])].flatMap(id => state.heroes.filter(h => h.id === id));
 return <section className="combat-dice-table battle-report" aria-label="Battle report">
  <header><Flag size={15} aria-hidden/><h4>Battle report</h4>
   <span>{b.round} {b.round === 1 ? 'round' : 'rounds'}</span>
  </header>
  <ul>{party.map(h => {
   const fell = b.defeated.includes(h.id), left = escaped.includes(h.id), lost = b.damageTaken?.[h.id] ?? 0;
   const cap = capacity(p, h), active = faction(p, h.id) === state.faction && !state.winner;
   const status = fell ? 'Returned to ' + regionName(h.location) : left ? 'Escaped' : lost ? lost + ' health lost' : 'No health lost';
   const Condition = fell ? Skull : left ? Footprints : ShieldCheck;
   return <li key={h.id} data-state={fell ? 'fallen' : left ? 'escaped' : 'standing'}>
    <HeroPortrait id={h.id} small/>
    <div className="report-character"><strong>{character(p,h.id).name}</strong>
     <small><Condition size={12} aria-hidden/>{status}</small>
    </div>
    <div className="report-resources">
     {(['health', 'energy'] as const).map(type => {
      const extra = h[type] - cap[type];
      const note = extra > 0 ? `${extra} ${type} above capacity until combat ends` : undefined;
      return <span key={type} title={note} aria-label={`${h[type]} of ${cap[type]} ${type}` + (note ? ', ' + note : '')}>
       <GameIcon name={type} size={18}/><b>{h[type]}</b>/{cap[type]}
      </span>;
     })}
     {active && <small>{!h.actions ? 'No actions left' : h.actions + (h.actions === 1 ? ' action left' : ' actions left')}</small>}
    </div>
   </li>;
  })}</ul>
 </section>;
}
