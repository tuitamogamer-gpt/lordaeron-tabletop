import { useId, useState } from 'react';
import { ArrowUpRight, BookOpen, ChevronLeft, ChevronRight, Dices, FolderOpen, Map, ScrollText, Settings2, Swords, Users } from 'lucide-react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../data/base';
import { character, RULES_REVISION } from '../rules/common';
import type { Hero, Setup } from '../rules/model';
import type { GameView } from '../rules/view';
import { Modal } from '../components';
import { counterOf } from './scan-assets';
import { regionName } from './event-text';
import { factionLabel } from './parts';
import { SoundToggle } from './audio';
import KingdomScene from './KingdomScene';
import FullscreenButton from './FullscreenButton';

const party = DEFAULT_SETUP.roster.map(id => character(p, id));
const overlords = p.overlords.map(o => o.name);
const named = `${overlords.slice(0, -1).join(', ')} or ${overlords.at(-1)}`;
const boss = p.overlords.find(o => o.id === DEFAULT_SETUP.overlord)!;

interface WelcomeProps {
 onSetup: () => void;
 onRules: () => void;
 onSaves: () => void;
 onOnline?: () => void;
 startingHero?: string;
 onChooseHero?: (id: string) => void;
 onStart?: (setup: Setup, human: string, bots: string[]) => void;
 onResume?: () => void;
 resume?: { state: GameView; hero: Hero };
 onLibrary?: () => void;
 onHeroes?: () => void;
 covered?: boolean;
}

function QuickStart({ onStart, startingHero, onChooseHero }: Pick<WelcomeProps, 'startingHero' | 'onChooseHero'> & { onStart: NonNullable<WelcomeProps['onStart']> }) {
 const id = useId();
 const [seat, setSeat] = useState(() => Math.max(0, party.findIndex(hero => hero.id === startingHero)));
 const hero = party[seat];
 function choose(offset: number) {
  const next = (seat + offset + party.length) % party.length;
  setSeat(next);
  onChooseHero?.(party[next].id);
 }
 function play() {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  const setup = { ...DEFAULT_SETUP, seed, variants: { rules: RULES_REVISION, overlordOnly: false } };
  onStart(setup, hero.id, setup.roster.filter(id => id !== hero.id));
 }
 return <div className="realm-quick">
  <button className="realm-start" onClick={play} aria-describedby={id}><Swords aria-hidden="true" size={23}/>Quick start</button>
  <div className="realm-hero" role="group" aria-label="Quick start hero" onKeyDown={e => {
   if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
   e.preventDefault();
   choose(e.key === 'ArrowRight' ? 1 : -1);
  }}>
   <button aria-label="Previous hero" onClick={() => choose(-1)}><ChevronLeft size={18}/></button>
   <div id={id} aria-live="polite" aria-atomic="true">
    <img key={hero.id} src={counterOf(hero.id)} alt="" width="38" height="38"/>
    <div><strong>{hero.name}</strong><small><span>{hero.faction} {hero.classId}</span> <i/> 3 vs 3</small></div>
    <span className="setup-sr">Five AI heroes. Defeat {boss.name} before the final battle after turn 30. Horde moves first.</span>
   </div>
   <button aria-label="Next hero" onClick={() => choose(1)}><ChevronRight size={18}/></button>
  </div>
 </div>;
}

function ResumeCampaign({ onResume, resume }: Pick<WelcomeProps, 'onResume' | 'resume'>) {
 const id = useId();
 const state = resume?.state;
 const hero = resume?.hero;
 const enemy = p.overlords.find(o => o.id === state?.overlord.id);
 const lead = p.characters.find(c => c.id === hero?.id);
 const summary = state && hero && enemy && lead && <div className="realm-resume" id={id}>
  <img src={counterOf(lead.id)} alt="" width="38" height="38"/>
  <div>
   <strong>Turn {state.turn}{!!state.lap && ` · Lap ${state.lap}`} · {state.winner
    ? state.winner === 'draw' ? 'Draw' : `${factionLabel(state.winner)} won`
    : factionLabel(state.faction)} · {enemy.name}</strong>
   <small>{lead.name.split(' ')[0]} · Level {hero.level} · {regionName(hero.location)}</small>
  </div>
 </div>;
 return <>
  <button className="realm-start" onClick={onResume} aria-describedby={summary ? id : undefined}><Map aria-hidden="true" size={22}/>Resume campaign</button>
  {summary}
 </>;
}

export function Welcome({ onSetup, onRules, onSaves, onOnline, onStart, onLibrary, onHeroes, onResume, resume, startingHero, onChooseHero, covered = false }: WelcomeProps) {
 const [guide, setGuide] = useState(false);
 return <section className="realm" aria-labelledby="realm-title">
  <KingdomScene covered={covered || guide}/>
  <div className="realm-utilities">
   <SoundToggle/>
   <FullscreenButton/>
   <button className="realm-icon" onClick={onSaves} aria-label="Settings" title="Settings and saves"><Settings2 size={19}/></button>
  </div>
  <div className="realm-menu">
   <header className="realm-insignia">
    <img src="/icons/kingdom.svg" alt="" draggable={false}/>
    <h1 id="realm-title">Lordaeron</h1>
    <p><i/>A war of two factions<i/></p>
   </header>
   <nav className="realm-options" aria-label="Play">
    {onResume ? <ResumeCampaign onResume={onResume} resume={resume}/> : onStart && <QuickStart onStart={onStart} startingHero={startingHero} onChooseHero={onChooseHero}/>}
    <div className="realm-modes">
     <button onClick={onSetup}><ScrollText aria-hidden="true"/>Set up a campaign</button>
     {onOnline && <button onClick={onOnline}><Users aria-hidden="true"/>Play online</button>}
     <a href="?preview=combat" target="_blank" rel="noopener"><Dices aria-hidden="true"/>Combat practice<ArrowUpRight aria-hidden="true"/></a>
    </div>
   </nav>
  </div>
  <nav className="realm-tools" aria-label="Game reference and saves">
   <button onClick={onSaves}><FolderOpen size={17} aria-hidden="true"/>Open a saved game</button>
   <button onClick={() => setGuide(true)}><BookOpen size={17} aria-hidden="true"/>How to play</button>
   {onLibrary && <button onClick={onLibrary}>Card library</button>}
   {onHeroes && <button onClick={onHeroes}>Heroes</button>}
  </nav>
  {guide && <Modal title="How to play" className="realm-guide" onClose={() => setGuide(false)}>
   <div className="dialog-content">
    <p>Lead the Horde or the Alliance. Complete quests to earn experience, equip your heroes and defeat the Overlord before your rivals do.</p>
    <ol className="welcome-steps" aria-label="Setting up a campaign">
     <li><b>1</b><strong>Set the table</strong><span>Choose four or six characters. Control one hero, one faction or the whole table.</span></li>
     <li><b>2</b><strong>Gather your party</strong><span>Choose two or three heroes per faction. Each class can appear only once.</span></li>
     <li><b>3</b><strong>Choose the Overlord</strong><span>{named}: the first faction to defeat him wins.</span></li>
    </ol>
    <div className="welcome-roster">
     <div className="welcome-cast" aria-hidden="true">{['horde', 'alliance'].map(side => <span key={side} className={side}>{p.characters.filter(c => c.faction === side).map(c => <img key={c.id} src={counterOf(c.id)} alt="" draggable={false}/>)}</span>)}</div>
     <small className="welcome-count">{p.characters.length} characters · {new Set(p.characters.map(c => c.classId)).size} classes · {p.overlords.length} Overlords · 30 turns</small>
    </div>
    <p><strong>Your first turn</strong> · Each hero has two actions. Pick a nearby quest from your journal and travel to its region. Use Challenge there to fight, or choose Hint for advice. After turn 30, surviving factions face each other if the Overlord still stands.</p>
    <button className="gold-button" onClick={() => { setGuide(false); onRules(); }}>Read the rules</button>
   </div>
  </Modal>}
 </section>;
}
