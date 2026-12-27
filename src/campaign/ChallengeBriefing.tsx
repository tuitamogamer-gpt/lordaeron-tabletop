import { Flag, ScrollText, ShieldAlert, Swords } from 'lucide-react';
import { BASE_PACK as p } from '../data/base';
import type { GameView } from '../rules/view';
import { encounterBrief } from './encounter-goals';
import type { Challenge } from './invitations';

/** The player and a player invited by a bot see the same stakes before committing an action. */
export default function ChallengeBriefing({ state, command }: { state: GameView; command: Challenge }) {
 const { kind, goals, rule } = encounterBrief(p, state, command);
 const Mark = kind === 'quest' ? ScrollText : kind === 'independent' ? ShieldAlert : kind === 'pvp' ? Swords : Flag;
 return <div className="challenge-brief" data-kind={kind}>
  {goals.map(goal => <div key={goal.title}><Mark size={17} aria-hidden />
   <span><strong>{goal.title}</strong><span>{goal.detail}</span></span>
  </div>)}
  {rule && <p>{rule}</p>}
 </div>;
}
