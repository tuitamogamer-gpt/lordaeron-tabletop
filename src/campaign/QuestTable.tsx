import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../components';
import { BASE_PACK as p } from '../data/base';
import type { Faction, Quest } from '../rules/model';
import type { GameView } from '../rules/view';
import { FactionCrest } from './Art';
import { regionName, rewardText } from './event-text';
import { questLabel, questMarkers } from './map-state';
import { factionLabel } from './parts';
import QuestLedger, { QuestDecks } from './QuestLedger';
import { rasterFace } from './RasterCard';

/** Only the little face lifts a card for reading. The map stays clear while pointing at a destination. */
export function QuestThumbnail({ quest, onOpen }: { quest:Quest; onOpen:()=>void }) {
 const [anchor, setAnchor] = useState<{left:number; center:number}>();
 const lift = (button:HTMLButtonElement) => {
  const rect = button.getBoundingClientRect();
  const left = button.closest('.rail-quests')?.getBoundingClientRect().left ?? rect.left;
  setAnchor({left, center:rect.top + rect.height / 2});
 };
 const face = rasterFace(quest.id);
 useEffect(() => {
  if (!anchor) return;
  const dismiss = () => setAnchor(undefined);
  const escape = (e:KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
  window.addEventListener('scroll', dismiss, true);
  window.addEventListener('resize', dismiss);
  window.addEventListener('keydown', escape);
  return () => {
   window.removeEventListener('scroll', dismiss, true);
   window.removeEventListener('resize', dismiss);
   window.removeEventListener('keydown', escape);
  };
 }, [anchor]);
 return <button type="button" className="quest-thumbnail" data-paper aria-label={`Open ${quest.name}`}
  onClick={() => { setAnchor(undefined); onOpen(); }}
  onPointerEnter={e => { if (e.pointerType === 'mouse') lift(e.currentTarget); }}
  onPointerLeave={() => setAnchor(undefined)} onBlur={() => setAnchor(undefined)}
  onFocus={e => { if (e.currentTarget.matches(':focus-visible')) lift(e.currentTarget); }}>
  <img src={face.src} alt="" draggable={false}/>
  {anchor && createPortal(<div className="lifted-quest" aria-hidden="true"
   style={{right:window.innerWidth - anchor.left + 19, top:`clamp(38vh, ${anchor.center}px, 62vh)`}}>
   <img src={face.src} width={face.width} height={face.height} alt=""/>
  </div>, document.body)}
 </button>;
}

type Props = {
 state:GameView; side:Faction; selected?:string;
 onQuest:(id:string, region?:string)=>void; onInspect:(id:string)=>void;
};

/** Both views read only the cards already dealt to the table. */
export default function QuestTable({ state, side, selected, onQuest, onInspect }: Props) {
 const [cards, setCards] = useState(true);
 const table = useRef<HTMLElement>(null);
 const markers = questMarkers(p, state);
 const sides:Faction[] = [side, side === 'horde' ? 'alliance' : 'horde'];
 useEffect(() => {
  if (cards && selected) table.current?.querySelector('.quest-hand .tracked')?.scrollIntoView?.({block:'nearest', inline:'nearest'});
 }, [cards, selected]);
 return <>
  <header className="quest-table-tools">
   <div><h3>The faction journals</h3><p>{cards ? 'Pick up a card to read it. Select a location to find it on the map.' : 'Select a quest to locate it. Open its book for objectives and rewards.'}</p></div>
   <div role="group" aria-label="Quest layout">
    <button type="button" data-paper aria-pressed={cards} onClick={() => setCards(true)}><Icon name="layers" size={15}/>Cards</button>
    <button type="button" aria-pressed={!cards} onClick={() => setCards(false)}><Icon name="book" size={15}/>List</button>
   </div>
  </header>
  {cards ? <aside ref={table} className="quest-spread" aria-label="Active quest journal">
   {sides.map(faction => {
    const quests = state.quests.map(id => p.quests.find(q => q.id === id)!).filter(q => q.faction === faction);
    return <section key={faction} className={`quest-hand ${faction}`} aria-label={`${factionLabel(faction)} cards`}>
     <header>
      <FactionCrest faction={faction}/><h3>{factionLabel(faction)} <small>{quests.length} active</small></h3>
      <QuestDecks state={state} side={faction}/>
     </header>
     <div className="face-up-quests">{quests.map((quest, index) => {
      const active = markers.filter(m => m.quest.id === quest.id);
      const face = rasterFace(quest.id);
      const label = questLabel(p, quest.id);
      const fallback = quest.spawns.find(s => s.color !== 'blue')!;
      return <article className={selected === quest.id ? 'tracked' : ''} key={quest.id}
       style={{'--deal':index} as CSSProperties}>
       <button type="button" className="read-quest" data-paper aria-label={`Quest details: ${quest.name}`} onClick={() => onInspect(quest.id)}>
        <img src={face.src} alt="" width={face.width} height={face.height} draggable={false}/>
        <strong>{quest.name}</strong>
       </button>
       <div className="quest-winnings">{rewardText(quest.reward)}</div>
       <button type="button" className="find-quest" aria-label={`${label} · ${quest.name} · show on map`} onClick={() => onQuest(quest.id, active[0]?.region ?? fallback.region)}>
        <span className={`quest-reference ${faction}`}>{label}</span>
        <span>{active.map(m => `${m.remaining} × ${regionName(m.region)}`).join(' · ') || 'Objectives cleared'}</span>
       </button>
      </article>;
     })}</div>
    </section>;
   })}
  </aside> : <QuestLedger state={state} selected={selected} onQuest={onQuest} onInspect={onInspect}/>}
 </>;
}
