import { BASE_PACK as p } from '../data/base';
import { Icon } from '../components';
import { FactionCrest } from './Art';
import { counterOf } from './scan-assets';

const SIDES = ['horde', 'alliance'] as const;
/** "Lord Kazzak, Nefarian or Kel’Thuzad": the Overlords of the box, as a sentence names them. */
const overlords = p.overlords.map(o => o.name), named = `${overlords.slice(0, -1).join(', ')} or ${overlords.at(-1)}`;

/**
 * The page a player lands on while no campaign is laid out: what setting one up asks, where to begin, and who is in the box.
 * The setup itself opens over it on a first visit; this is what stays when that is closed.
 */
export function Welcome({ onSetup, onRules, onSaves, onOnline }: { onSetup: () => void; onRules: () => void; onSaves: () => void; /** Open a table for friends, or join one: the multiplayer game. */ onOnline?: () => void }) {
 return <section className="campaign-welcome" aria-labelledby="welcome-title">
  <div className="welcome-intro">
   <div className="welcome-crests" aria-hidden="true"><FactionCrest faction="horde"/><i/><FactionCrest faction="alliance"/></div>
   <span className="sheet-eyebrow">A WAR OF TWO FACTIONS</span>
   <h2 id="welcome-title">Your adventure begins here.</h2>
   <p>Lead the Horde or the Alliance. Complete quests, grow stronger and hunt down the Overlord.</p>
   <div className="welcome-actions">
    <button className="gold-button" onClick={onSetup}>Set up a campaign <Icon name="arrow"/></button>
    {onOnline && <button className="quiet-button welcome-online" onClick={onOnline}><Icon name="users" size={16}/>Play online with friends</button>}
   </div>
   <div className="welcome-tools">
    <button onClick={onRules}><Icon name="book" size={15}/>Read the rules</button>
    <button onClick={onSaves}><Icon name="upload" size={15}/>Open a saved game</button>
   </div>
  </div>
  <ol className="welcome-steps" aria-label="Setting up a campaign">
   <li><b>1</b><strong>Set the table</strong><span>Choose four or six characters. Play a hero, a faction or the whole table.</span></li>
   <li><b>2</b><strong>Gather your party</strong><span>Two or three heroes for each faction, every one of a different class.</span></li>
   <li><b>3</b><strong>Choose the Overlord</strong><span>{named}: the first faction to defeat him wins.</span></li>
  </ol>
  <div className="welcome-roster">
   <div className="welcome-cast" aria-hidden="true">{SIDES.map(side => <span key={side} className={side}>{p.characters.filter(c => c.faction === side).map(c => <img key={c.id} src={counterOf(c.id)} alt="" draggable={false}/>)}</span>)}</div>
   <small className="welcome-count">{p.characters.length} characters · {new Set(p.characters.map(c => c.classId)).size} classes · {p.overlords.length} Overlords · 30 turns</small>
  </div>
 </section>;
}
