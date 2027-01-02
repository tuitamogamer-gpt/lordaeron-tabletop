import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BASE_PACK as p } from '../data/base';
import { capacity, character } from '../rules/common';
import { commandLabel } from '../rules/legal';
import type { Command, Hero } from '../rules/model';
import { kazzakByElimination, type GameView } from '../rules/view';
import { Icon, Modal } from '../components';
import Map, { type Spotlight } from './Map';
import { landscapeFor } from './landscape';
import type { Journey } from './MapJourney';
import { useTableTravel } from './MapTravel';
import { guideToQuest, QuestOpposition, useQuestPins, type QuestGuide } from './QuestGuide';
import type { MapDecision } from './map-decision';
import { QuestDetails } from './QuestLedger';
import QuestTable, { QuestThumbnail } from './QuestTable';
import { ActionDiscs, ResourcePile } from './TablePieces';
import { questLabel, questMarkers } from './map-state';
import { GameIcon } from './GameIcon';
import { HeroPortrait, factionLabel } from './parts';
import MerchantTable from './MerchantTable';
import { BossPortrait } from './design-system';
import EncounterPanel from './EncounterPanel';
import { regionName, rewardText } from './event-text';
import CharacterSheet from './CharacterSheet';
import ClassDeck from './ClassDeck';
import { AnimatedValue, encounterProfile, ThreatLevel } from './feedback';
import type { Hint } from './hints';
import type { TradeDesk } from './trade';
export type TablePanel='rest'|'train'|'town'|'challenge'|'manage'|'trade';
type Workspace='classes'|'characters'|'quests'|'merchant'|'encounters'|'party';
const panelShort:Record<Workspace,string>={classes:'Decks',characters:'Sheet',quests:'Quests',merchant:'Shop',encounters:'Events',party:'Party'};
const workspaceLabels:Record<Workspace,string>={classes:'Class decks',characters:'Characters',quests:'Quests',merchant:'Merchant',encounters:'Encounter deck',party:'Party controls'};
const actionDefinitions={travel:{short:'Move up to 2 regions',detail:'Move up to two connected regions. A friendly flight costs one step. Select a region, review the route, then confirm Travel.'},rest:{short:'Recover health & energy',detail:'Divide your recovery between health and energy. Friendly towns improve recovery; food can add recovery.'},train:{short:'Learn class powers',detail:'Spend gold to learn eligible powers from your class deck. Equip learned powers during equipment management.'},town:{short:'Shop, rest or train',detail:'In a friendly town, visit the merchant, recover resources or learn class powers.'},challenge:{short:'Fight a local target',detail:'Choose creatures, an enemy character or a boss in this region, then invite eligible allies.'}} as const;
/** The small cards inspect a character or switch to another of the player's heroes. They never change ownership. */
function TableLineup({ state, current, controlled, bots, pick }: {
 state: GameView; current: string; controlled: string[]; bots: string[]; pick: (id:string) => void;
}) {
 return <nav className="table-lineup" aria-label="Characters on the board">
  {(['horde','alliance'] as const).map(side => <div key={side} className={side}>
   {state.heroes.filter(hero => character(p, hero.id).faction === side).map(hero => {
    const name = character(p, hero.id).name, mine = controlled.includes(hero.id);
    const caption = [name, regionName(hero.location), mine ? 'You' : bots.includes(hero.id) ? 'AI' : 'Another player',
     side === state.faction && state.phase === 'actions' ? `${hero.actions} action${hero.actions === 1 ? '' : 's'} left` : ''].filter(Boolean).join(' · ');
    return <button key={hero.id} type="button" aria-label={`Select ${caption}`} title={caption} aria-pressed={current === hero.id}
     onClick={() => pick(hero.id)} style={{backgroundImage:`url(/assets/portraits/${hero.id}.webp)`}}>
     <span>{name.split(' ')[0]}</span>
     {side === state.faction && state.phase === 'actions' && <i aria-hidden="true" data-actions={hero.actions}/>}
    </button>;
   })}
  </div>)}
 </nav>;
}

/** Legal routes already include flight paths, powers and movement restrictions. */
function RailQuests({state,side,selected,onLocate,onOpen,onAll,guide,onChallenge,onPoint,hero,legal}:{
 state:GameView;hero:Hero;legal:Command[];side:'horde'|'alliance';selected?:string;
 onLocate:(id:string)=>void;onOpen:(id:string)=>void;onAll:()=>void;
 onPoint:(id?:string)=>void;
 guide?:QuestGuide;onChallenge?:()=>void;
}){
 const reachable=new Set(legal.flatMap(c=>c.type==='travel'&&c.hero===hero.id&&c.path.length?[c.path.at(-1)!]:[]));
 const stop=guide?.route?.first.path.at(-1);
 const ids=state.quests.filter(id=>p.quests.find(q=>q.id===id)?.faction===side);
 const list=useRef<HTMLUListElement>(null);
 useEffect(()=>{
  const row=list.current?.querySelector<HTMLElement>('li.selected');
  if(row?.getClientRects().length)row.scrollIntoView?.({block:'nearest'});
 },[selected,side]);
 return <section className={`rail-quests ${side}`} aria-label={`${factionLabel(side)} quest journal`}>
  <header><span className="sheet-eyebrow">{factionLabel(side)} journal · {ids.length}</span><button className="quiet-button" onClick={onAll}>All quests</button></header>
  <ul ref={list}>{ids.map(id=>{
   const q=p.quests.find(q=>q.id===id)!,left=state.enemies.filter(e=>e.quest===id&&e.color!=='blue');
   const total=q.spawns.filter(s=>s.color!=='blue').reduce((n,s)=>n+s.count,0),regions=[...new Set(left.map(e=>e.region))];
   const here=regions.includes(hero.location), close=regions.some(region=>reachable.has(region));
   const reward=rewardText(q.reward), enemy=left[0]??q.spawns.find(spawn=>spawn.color!=='blue');
   const scene=enemy?landscapeFor(enemy.region):'/assets/chronicle/spoils.webp';
   return <li key={id} className={selected===id?'selected':''} data-range={here?'here':close?'near':undefined}>
    <button className="rail-quest" title={`Level ${q.level} · ${reward}`} aria-pressed={selected===id} aria-label={`${q.name}: show on map`}
     onPointerEnter={e=>{if(e.pointerType==='mouse')onPoint(id);}} onPointerLeave={()=>onPoint()}
     onFocus={()=>onPoint(id)} onBlur={()=>onPoint()}
     onClick={()=>{onPoint();onLocate(id);}}>
     <i aria-hidden="true" className="quest-scene" style={{backgroundImage:`url(${scene})`}}>
      {enemy&&<i style={{backgroundImage:`url(/assets/tokens/${enemy.creature}.webp)`}}/>}
     </i>
     <span className={`quest-reference ${q.faction}`}>{questLabel(p,id)}</span>
     <span><strong>{q.name}</strong><small>{here?<em>Here</em>:close?<em>In range</em>:null}{regions.map(regionName).join(' · ')||'All objectives defeated'}</small></span>
     <b>{total-left.length}/{total}</b>
    </button>
    <QuestThumbnail quest={q} onOpen={()=>onOpen(id)}/>
    {selected===id&&<div className="quest-payoff">
     Level {q.level} · {reward}
     {guide&&<QuestOpposition state={state} goal={guide.goal}/>}
     {here&&onChallenge&&<button onClick={onChallenge}><Icon name="swords" size={15}/>Challenge here</button>}
     {guide?.plan&&stop&&<button onClick={guide.plan}>
      <Icon name="walk" size={15}/>Plan travel {stop===guide.goal.region?'to':'via'} {regionName(stop)}
     </button>}
    </div>}
   </li>;})}</ul>
 </section>;
}
export default function Tabletop({pinScope,painted=false,online=false,rival,trade,state,h,legal,controlled,bots,auto,holding=false,alliesFirst,botReady,botReason,hint,onHint,onUseHint,onDismissHint,selectHero,selected,selectRegion,inspect,open,send,botStep,toggleBots,focused,toggleFocus,notify,combatOpen=false,toggleCombat,questActivity,takeControl,onWorkspaceChange,spotlight,standing,journey,partyPlan,decision,onDecide,veiled,arriving}:{pinScope?:string;painted?:boolean;online?:boolean;/** At an online table: the players of the faction on turn, when none of its characters is this player's. Their turn is theirs, not the AI's. */rival?:string;/** Whom the selected character can trade with, and whether anything can change hands now (trade.ts). */trade?:TradeDesk;/** The starting quests being laid out (Map.tsx). */veiled?:string[];arriving?:string;/** A decision the player makes on the board itself (map-decision.ts). */decision?:MapDecision;onDecide?:(c:Command)=>void;spotlight?:Spotlight;/** Where a figure on its way is shown meanwhile (Map.tsx). */standing?:Record<string,string>;journey?:Journey;/** What the player and the bots beside him agreed for this turn, in a few words, and the way to change it. */partyPlan?:{words:string;open:()=>void};state:GameView;h:Hero;legal:Command[];controlled:string[];bots:string[];auto:boolean;/** The bots wait for the player's own characters to act first; `alliesFirst` lets them go ahead this turn. */holding?:boolean;alliesFirst?:()=>void;botReady:boolean;botReason:string;hint?:Hint;onHint?:()=>void;onUseHint?:()=>void;onDismissHint?:()=>void;selectHero:(id:string)=>void;selected:string;selectRegion:(id:string)=>void;inspect:(id:string)=>void;open:(p:TablePanel)=>void;send:(c:Command)=>void;botStep:()=>void;toggleBots:()=>void;focused:boolean;toggleFocus:()=>void;notify:(s:string)=>void;combatOpen?:boolean;toggleCombat?:()=>void;questActivity?:ReactNode;takeControl?:(id:string)=>void;onWorkspaceChange?:(open:boolean)=>void}){
 const [workspace,setWorkspace]=useState<Workspace|null>(null),[questInfo,setQuestInfo]=useState<string>(),[merchantPage,setMerchantPage]=useState(0);
 useEffect(()=>{onWorkspaceChange?.(!!workspace||!!questInfo);return()=>onWorkspaceChange?.(false);},[workspace,questInfo,onWorkspaceChange]);
 // On a narrow screen the panel's tabs are one row that scrolls: keep the open one in sight.
 useEffect(()=>{if(workspace)document.querySelector<HTMLElement>('.workspace-toggles.inside [aria-pressed=true]')?.scrollIntoView?.({inline:'center',block:'nearest'});},[workspace]);
 const pendingTalent=state.heroes.some(hero=>hero.talentChoices.length>0);
 useEffect(()=>{if(['combat','event','reward','finished'].includes(state.phase)||state.respawns.length||pendingTalent){setWorkspace(null);setQuestInfo(undefined);}},[state.phase,state.respawns.length,pendingTalent]);
 const { selectedQuest, goal, track } = useQuestPins(state, h.id, pinScope);
 const dealt=veiled?.length?{...state,quests:state.quests.filter(id=>!veiled.includes(id))}:state;
 const [pointedQuest,pointQuest]=useState<string>();
 useEffect(()=>pointQuest(undefined),[h.id,state.revision,focused,workspace]);
 const chooseQuest=(id:string,region?:string)=>{
  // The journal only previews the objective. A pending manual route must not obscure it or commit a move.
  travelPlan?.cancel();
  track(id,region);
  const target=region??questMarkers(p,state).find(m=>m.quest.id===id)?.region;
  if(target)selectRegion(target);
  setWorkspace(null);
 };
 const place=standing?.[h.id]??h.location;
 const d=character(p,h.id),cap=capacity(p,h),boss=p.overlords.find(o=>o.id===state.overlord.id)!;
 const can=(type:Command['type'])=>legal.some(c=>c.type===type&&(!('hero'in c)||c.hero===h.id)&&(c.type!=='travel'||c.path.length>0));
 const travelPlan=useTableTravel(!focused&&!decision&&!workspace&&!questInfo&&!pendingTalent&&!arriving&&!veiled?.length&&state.phase==='actions',h.id,state.revision);
 const planStop=(region:string)=>{
  if(travelPlan)travelPlan.choose(region);
  else {selectRegion(region);if(!focused)toggleFocus();}
 };
 const guide=goal&&goal.quest.faction===d.faction&&controlled.includes(h.id)&&!decision&&!pendingTalent&&!arriving&&!veiled?.length&&state.phase==='actions'
  ?guideToQuest(state,h,legal,goal,planStop,()=>openAction('challenge'),()=>{track();selectRegion(h.location);})
  :undefined;
 const startTravel=()=>{
  if(!travelPlan?.open&&guide?.plan&&(selected===goal?.region||selected===h.location)){guide.plan();return;}
  if(!travelPlan){if(!focused)toggleFocus();else notify('Select a highlighted region, review the route and confirm Travel.');return;}
  if(travelPlan.open){travelPlan.cancel();return;}
  const tracked=legal.some(c=>c.type==='travel'&&c.hero===h.id&&c.path.at(-1)===selected);
  travelPlan.choose(tracked?selected:undefined);
 };
 const actionReason=(type:keyof typeof actionDefinitions)=>can(type)?`${actionDefinitions[type].detail} Costs 1 action.`:!controlled.includes(h.id)?'Select a character you control.':d.faction!==state.faction?'Wait for this character’s faction to act.':state.phase!=='actions'?'Finish the current campaign step before taking actions.':!h.actions?'This character has used both actions.':type!=='challenge'&&state.enemies.some(e=>e.region===h.location&&e.color==='blue')?'Blue creatures are here: your next action must be Challenge.':type==='town'?'Travel to a friendly town to use this action.':type==='challenge'?'There is no eligible target to challenge in this region.':type==='train'?'No eligible powers can be learned with your current gold and level.':'No legal route is available.';
 const openAction=(panel:TablePanel)=>{setWorkspace(null);open(panel);};
 // A Travel that goes nowhere spends an action without doing anything: the way to pass. Beside a blue creature only Challenge is legal.
 const pass=legal.find((c):c is Extract<Command,{type:'travel'}>=>c.type==='travel'&&c.hero===h.id&&!c.path.length&&!c.power);
 const management=state.phase==='management'||state.phase==='final-management',finalPrep=state.phase==='final-management';
 const pendingEquipment=state.heroes.filter(hero=>(state.phase==='final-management'||character(p,hero.id).faction===state.faction)&&!(state.phase==='final-management'?state.finalReady:state.managed).includes(hero.id));
 const nextHuman=pendingEquipment.find(hero=>legal.some(c=>c.type==='manage'&&c.hero===hero.id));
 const phaseCommand=legal.find(c=>c.type==='endActions'||c.type==='endManagement');
 const remainingActions=state.heroes.filter(hero=>character(p,hero.id).faction===state.faction).reduce((sum,hero)=>sum+hero.actions,0);
 const activeSeats=state.heroes.filter(hero=>character(p,hero.id).faction===state.faction),aiSide=activeSeats.length>0&&!activeSeats.some(hero=>controlled.includes(hero.id));
 // A faction played by the AI alone: its actions and its equipment are the bots' business, and the player only watches.
 const aiTurn=aiSide&&(state.phase==='actions'||state.phase==='management'),count=(n:number,word:string)=>`${n} ${word}${n===1?'':'s'}`;
 // Actions left to the bots of the active faction, and to the player's other characters.
 const botActions=activeSeats.filter(hero=>bots.includes(hero.id)).reduce((sum,hero)=>sum+hero.actions,0),ownActions=remainingActions-botActions;
 // What stands between the player and his next step when it is not his own: his AI allies' actions, or their equipment.
 const alliesBusy=management?pendingEquipment.length>0&&!nextHuman&&!phaseCommand:!ownActions&&botActions>0;
 // The player's other characters who can still act this turn. With a whole faction of his own (21. 11. 2026.) the next one is a
 // click away, where the panel used to send him to Party controls to find it.
 const nextOwn=state.phase==='actions'?activeSeats.filter(hero=>hero.id!==h.id&&hero.actions>0&&controlled.includes(hero.id)):[],firstOf=(id:string)=>character(p,id).name.split(' ')[0];
 // The player's characters of the faction on turn, when he plays more than one of them (25. 11. 2026.). The rules let them act
 // in any order, one action at a time; the table offered the next character only once the one in hand had spent both actions:
 // "I move one region and want to bring another to the same region so that we can challenge together, and it does not let me."
 // They now stand beside the actions for the whole turn, each with where it is and what it has left, a click apart.
 const ownSeats=state.phase==='actions'?activeSeats.filter(hero=>controlled.includes(hero.id)):[];
 const bossProfile=encounterProfile(state,boss.id)!;
 const extras=legal.filter(c=>'hero'in c&&c.hero===h.id&&['power-action','portal','summon','purify','peek','ability'].includes(c.type));
 // Lord Kazzak's tokens (21. 11. 2026.). His sheet: "At any time, a character in the same region as a Lord Kazzak Overlord token
 // may reveal the identity of the token to his faction." It was offered only under Characters > Available special actions, where
 // nobody looks. The table now says so as soon as one of the player's characters stands on a token, and says what was found.
 const look=legal.find((c):c is Extract<Command,{type:'peek'}>=>c.type==='peek'&&c.hero===h.id)??legal.find((c):c is Extract<Command,{type:'peek'}>=>c.type==='peek');
 const facedown=state.kazzak?.filter(t=>!t.revealed)??[],worked=kazzakByElimination(facedown),unknown=worked.filter(t=>t.real===undefined).length;
 const tokenAt=look?.region??(controlled.includes(h.id)?h.location:undefined),token=worked.find(t=>t.region===tokenAt),seen=facedown.find(t=>t.region===tokenAt)?.real!==undefined;
 const tokenNote=!token?undefined:look
  ?{icon:'eye',title:`One of Kazzak’s tokens lies in ${regionName(token.region)}`,copy:`${character(p,look.hero).name.split(' ')[0]} can turn it over at any time, at no cost. Only your faction learns what it is.${token.real?' Every other token is known to you as a false position, so this one should be Kazzak himself.':''}`}
  :token.real?{icon:'crown',title:`Lord Kazzak ${seen?'is':'must be'} in ${regionName(token.region)}`,copy:seen?'Your faction knows his true position. A Challenge here reveals him to everyone and begins the fight.':'Every other token is known to your faction as a false position: the one left is Kazzak. A Challenge here reveals him to everyone and begins the fight.'}
  :token.real===false?{icon:'x',title:`A false position in ${regionName(token.region)}`,copy:`Lord Kazzak is not here. ${unknown?`${unknown} of his tokens ${unknown===1?'is':'are'} still unknown to your faction.`:'Your faction knows where he is.'}`}:undefined;

 const nextEvent=Object.entries(p.track).find(([turn,kind])=>Number(turn)>state.turn&&kind==='event')?.[0];
 const tabs=(inside=false)=><nav className={`workspace-toggles ${inside?'inside':''}`} aria-label={inside?'Switch game panel':'Game panels'}>{([['characters','characters',state.heroes.length],['classes','train',state.heroes.length],['quests','quests',state.quests.length],['merchant','bag',state.merchant.length],['encounters','encounters',state.deckCounts.events],['party','armor',bots.length]] as const).map(([id,icon,n])=><button key={id} aria-label={inside?undefined:`${workspaceLabels[id]} ${n}`} data-short={panelShort[id]} title={`${workspaceLabels[id]} · ${n}`} aria-pressed={workspace===id} aria-expanded={workspace===id} onClick={()=>setWorkspace(workspace===id?null:id)}><GameIcon name={icon} size={28}/><span>{workspaceLabels[id]}</span><b>{n}</b></button>)}<button aria-label={inside?undefined:`Combat ${state.phase==='combat'?`R${state.battle?.round}`:'D8'}`} title="Combat" data-short="Combat" className={`combat-nav-toggle ${state.phase==='combat'?'live':''}`} aria-pressed={combatOpen} aria-expanded={combatOpen} disabled={!toggleCombat} onClick={()=>{setWorkspace(null);toggleCombat?.();}}><GameIcon name="melee" size={28}/><span>Combat</span><b>{state.phase==='combat'?`R${state.battle?.round}`:'D8'}</b></button></nav>;
 return <div className="command-table">
  {painted&&<TableLineup state={state} current={h.id} controlled={controlled} bots={bots} pick={selectHero}/>}
  {questInfo&&<QuestDetails quest={p.quests.find(q=>q.id===questInfo)!} state={state} onClose={()=>setQuestInfo(undefined)} onLocate={id=>{if(questMarkers(p,dealt).some(m=>m.quest.id===questInfo&&m.region===id))track(questInfo,id);selectRegion(id);setQuestInfo(undefined);setWorkspace(null);if(!focused)toggleFocus();}}/>}
  <aside className="table-control-rail" aria-label="Campaign controls">
  <div className="table-navigation">{tabs()}{questActivity??<span className="turn-preview">{state.phase==='finished'?'Campaign complete':nextEvent?`Next event · turn ${nextEvent}`:state.variants?.overlordOnly?'Next lap after turn 30':'Final PvP after turn 30'}</span>}</div>
  <div className="map-context"><button className={`active-character-summary ${d.faction}`} onClick={()=>setWorkspace('characters')}>
   <span key={landscapeFor(place)} className="hero-terrain" aria-hidden="true" style={{backgroundImage:`url(${landscapeFor(place)})`}}/>
   <span className="summary-portrait" style={painted?{backgroundImage:`url(/assets/portraits/${h.id}.webp)`}:undefined}><HeroPortrait id={h.id} small/><GameIcon name={d.classId} size={23}/></span>
   <span className="summary-name" title={d.name} data-seat={controlled.includes(h.id)?'You':bots.includes(h.id)?'AI':'Player'}><small>{d.classId} · LEVEL {h.level}</small><strong>{d.name}</strong><span className="summary-place"><Icon name="pin" size={12}/>{regionName(place)}</span></span>
   <span className="compact-vitals" key={h.id}>
    <span className="compact-stat health"><ResourcePile name="health" count={h.health}/><span><small>Health</small><b><AnimatedValue value={h.health}/><em> / {cap.health}</em></b><i className="stat-track" aria-hidden="true"><i style={{transform:`scaleX(${h.health/Math.max(1,cap.health)})`}}/></i></span></span>
    <span className="compact-stat energy"><ResourcePile name="energy" count={h.energy}/><span><small>Energy</small><b><AnimatedValue value={h.energy}/><em> / {cap.energy}</em></b><i className="stat-track" aria-hidden="true"><i style={{transform:`scaleX(${h.energy/Math.max(1,cap.energy)})`}}/></i></span></span>
    <span className="compact-stat gold"><ResourcePile name="gold" count={h.gold}/><span><small>Gold</small><b><AnimatedValue value={h.gold}/></b></span></span>
   </span>
   <span className="summary-actions"><ActionDiscs key={h.id} actions={h.actions} side={d.faction}/><small>Actions</small></span><Icon name="down" size={15}/>
  </button><button className="overlord-summary-button" title={`${boss.name} · Threat level ${bossProfile.threat}+`} style={painted?{backgroundImage:`url(/assets/portraits/${boss.id}.webp)`}:undefined} onClick={()=>setWorkspace('encounters')}><BossPortrait id={boss.id}/><span><small>OVERLORD</small><strong>{boss.name}</strong></span><ThreatLevel value={bossProfile.threat} compact/><Icon name="right" size={15}/></button></div>
  {tokenNote&&<section className={`turn-guidance clue ${look?'open':token?.real?'found':'false'}`} aria-label="Kazzak’s token"><Icon name={tokenNote.icon} size={22}/><div role="status"><strong>{tokenNote.title}</strong><p>{tokenNote.copy}</p></div>{look&&<button className="gold-button" onClick={()=>send(look)}>Look at the token<Icon name="eye" size={15}/></button>}</section>}
  {aiTurn&&rival&&<section className="turn-guidance ai-turn" aria-label="Next campaign step"><Icon name="users" size={22}/><div><strong>{management?`${rival} ${rival.includes(' and ')?'are':'is'} preparing ${factionLabel(state.faction)}’s equipment`:`${rival} ${rival.includes(' and ')?'play':'plays'} ${factionLabel(state.faction)}’s turn`}</strong><p>{management?`${count(pendingEquipment.length,'character')} to go. Your turn follows.`:`${count(remainingActions,'action')} remaining. Your characters act again on the next turn.`}</p></div></section>}
  {aiTurn&&!rival&&<section className="turn-guidance ai-turn" aria-label="Next campaign step"><Icon name="users" size={22}/><div><strong>{auto?management?`The AI is preparing ${factionLabel(state.faction)}’s equipment`:`The AI is playing ${factionLabel(state.faction)}’s turn`:`${factionLabel(state.faction)}’s turn belongs to the AI`}</strong><p>{management?auto?`${count(pendingEquipment.length,'character')} to go. Your turn follows.`:`${count(pendingEquipment.length,'AI character')} still to equip. Run AI to continue.`:auto?`${count(remainingActions,'action')} remaining. Your characters act again on the next turn.`:`${count(activeSeats.length,'AI character')} with ${count(remainingActions,'action')} remaining. Run AI to continue, or take control of a character in Characters.`}</p></div>{!online&&<button className={auto?'quiet-button':'gold-button'} onClick={toggleBots}>{auto?'Pause AI turn':'Play AI turn'}<Icon name="arrow" size={15}/></button>}</section>}
  {!aiTurn&&(management||state.phase==='actions'&&!h.actions)&&<section className="turn-guidance" aria-label="Next campaign step"><Icon name={management?'shield':'check'} size={22}/><div><strong>{finalPrep?'Prepare for the final battle':management?'Prepare your party’s equipment':`${d.name.split(' ')[0]} has finished both actions`}</strong><p>{finalPrep&&!alliesBusy?pendingEquipment.length?`Turn 30 is over and the Overlord still stands. Everyone is restored to full health and energy; ${factionLabel(state.faction)} prepares first. ${count(pendingEquipment.length,'character')} still to equip.`:'Every character is ready. Both factions now meet in one last PvP battle: the winner takes the campaign.':management?alliesBusy?auto?`Your AI allies are choosing their equipment: ${count(pendingEquipment.length,'character')} to go.`:`${count(pendingEquipment.filter(v=>bots.includes(v.id)).length,'AI character')} still to equip. Run AI to go on.`:`${count(pendingEquipment.length,'character')} awaiting confirmation. Active powers spend energy when equipped.`:alliesBusy?auto?`Your AI allies are acting: ${count(botActions,'action')} remaining.`:`Your AI allies have ${count(botActions,'action')} left and wait for you to run them.`:nextOwn.length?`${nextOwn.map(hero=>firstOf(hero.id)).join(' and ')} still ${nextOwn.length===1?'has':'have'} actions${botActions?`, and your AI allies have ${count(botActions,'action')} left`:''}.`:remainingActions?`${count(remainingActions,'allied action')} remaining before equipment management.`:'Your party is ready for equipment management.'}</p></div>{management&&nextHuman?<button className="gold-button" onClick={()=>{selectHero(nextHuman.id);openAction('manage');}}>Equip {character(p,nextHuman.id).name.split(' ')[0]}<Icon name="arrow" size={15}/></button>:phaseCommand?<button className="gold-button" onClick={()=>send(phaseCommand)}>{finalPrep?'Begin the final battle':management?'End turn':'Manage equipment'}<Icon name="arrow" size={15}/></button>:alliesBusy&&!online?<button className={auto?'quiet-button':'gold-button'} onClick={toggleBots}>{auto?'Pause AI':'Run AI'}<Icon name="arrow" size={15}/></button>:nextOwn.length?<button className="gold-button" onClick={()=>selectHero(nextOwn[0].id)}>Play {firstOf(nextOwn[0].id)}<Icon name="arrow" size={15}/></button>:<button className="quiet-button" onClick={()=>setWorkspace('party')}>Party controls<Icon name="users" size={15}/></button>}</section>}
  {!aiTurn&&onHint&&state.phase==='actions'&&h.actions>0&&controlled.includes(h.id)&&<section className={`turn-guidance advisor ${hint?.label?'suggested':hint?.busy||hint?.error?'working':'idle'}`} aria-label="Move advisor" aria-busy={!!hint?.busy}><Icon name="compass" size={22}/><div role="status"><strong>{hint?.label??(hint?.busy?'Weighing your options…':`Need a hint for ${d.name.split(' ')[0]}?`)}</strong><p>{hint?.error??hint?.reason??(hint?.busy?'The advisor is comparing every action this character can take.':'The advisor weighs your actions the way the AI characters do, and says why.')}</p></div><span className="advisor-actions">{hint?.label?<><button className="gold-button" onClick={onUseHint}>Do this<Icon name="arrow" size={15}/></button><button className="quiet-button advisor-dismiss" aria-label="Dismiss the suggestion" onClick={onDismissHint}><Icon name="x" size={14}/></button></>:<><button className="quiet-button" disabled={!!hint?.busy} title="Suggest a move and explain why" onClick={onHint}><Icon name="compass" size={15}/>{hint?.error?'Ask again':'Hint'}<kbd>H</kbd></button>{pass&&<button className="quiet-button advisor-pass" title={`Skip ${d.name.split(' ')[0]}’s remaining ${h.actions===1?'action':`${h.actions} actions`}.${online?'':' Undo brings them back.'}`} onClick={()=>{for(let n=h.actions;n>0;n--)send(pass);}}>Pass{h.actions>1?` ${h.actions} actions`:''}<span aria-hidden="true" className="pass-caption">End {firstOf(h.id)}’s actions this turn</span></button>}</>}</span></section>}
  <RailQuests state={dealt} hero={h} legal={legal} side={d.faction} selected={selectedQuest} onLocate={chooseQuest} onOpen={setQuestInfo} onAll={()=>setWorkspace('quests')}
   onPoint={pointQuest} guide={guide} onChallenge={can('challenge')?()=>openAction('challenge'):undefined}/>
  </aside>
  <Map guide={guide} pointedQuest={pointedQuest} travelPlan={travelPlan} veiled={veiled} arriving={arriving} decision={decision} onDecide={onDecide} spotlight={spotlight} standing={standing} journey={journey} onHero={selectHero} state={state} heroId={h.id} selected={selected} legal={legal} controlled={controlled} focused={focused} onToggleFocus={toggleFocus} onSelect={selectRegion} onMove={command=>{send(command);if(focused)toggleFocus();}} selectedQuest={selectedQuest} onQuest={chooseQuest} onInspectQuest={setQuestInfo}/>
  <div data-phase={state.phase} className={`table-action-footer ${ownSeats.length>1?'with-party-switch':''}`}>{ownSeats.length>1?<nav className="party-switch" aria-label="Your characters this turn: choose who acts next">
   <span className="party-switch-seats">{ownSeats.map(hero=><button key={hero.id} type="button" className={`party-seat ${hero.id===h.id?'active':''} ${hero.actions?'':'spent'}`} aria-pressed={hero.id===h.id} aria-label={`${firstOf(hero.id)}: in ${regionName(hero.location)}, ${hero.actions} of 2 actions remaining`} title={`${character(p,hero.id).name} · ${regionName(hero.location)} · ${hero.actions} of 2 actions remaining`} onClick={()=>selectHero(hero.id)}><HeroPortrait id={hero.id} small/><span className="party-seat-name">{firstOf(hero.id)}<small>{regionName(hero.location)}</small></span><span className="action-pips" aria-hidden="true"><i className={hero.actions>0?'full':''}/><i className={hero.actions>1?'full':''}/></span></button>)}</span>
   <span className="party-switch-now"><span>{controlled.includes(h.id)?<><b>{firstOf(h.id)}</b> · {regionName(h.location)}</>:bots.includes(h.id)?'Inspecting an AI character':'Inspecting another player’s character'}</span><kbd title="Next of your characters with an action left">N</kbd></span>
  </nav>:<div className="current-location"><Icon name="pin" size={17}/><span>{regionName(h.location)}<small>{state.phase==='finished'?'The campaign is over':controlled.includes(h.id)?`${h.actions} of 2 actions remaining`:bots.includes(h.id)?'Inspecting an AI character':'Inspecting another player’s character'}</small></span></div>}{management&&<nav className="equipment-dock" aria-label="Prepare your party">
    <span><Icon name="shield" size={21}/>{finalPrep?'Final preparations':'Equipment'}<small>{pendingEquipment.length?pendingEquipment.length+' remaining':'Party ready'}</small></span>
    {pendingEquipment.filter(v=>legal.some(c=>c.type==='manage'&&c.hero===v.id)).map(v=>
     <button className="quiet-button" key={v.id} onClick={()=>{selectHero(v.id);openAction('manage');}}>
      <HeroPortrait id={v.id} small/><span>{firstOf(v.id)}<small>{v.energy} energy</small></span><Icon name="right" size={15}/>
     </button>)}
    {phaseCommand&&<button className="gold-button" onClick={()=>send(phaseCommand)}>{finalPrep?'Start final battle':'Finish turn'}<Icon name="arrow" size={15}/></button>}
   </nav>}
   <nav className="action-dock" aria-label="Character actions · each costs 1 action">{([['travel','Travel','travel'],['rest','Rest','rest'],['train','Train','train'],['town','Town','town'],['challenge','Challenge','melee']] as const).map(([type,label,icon],i)=><button key={type} data-action={type} aria-pressed={type==='travel'?travelPlan?.open:undefined} disabled={!can(type)} title={actionReason(type)} aria-describedby={`action-help-${type}`} onClick={()=>type==='travel'?startTravel():openAction(type)}><i className="action-value" aria-hidden="true">1</i><GameIcon name={icon} size={28}/><span><strong>{label}</strong><small id={`action-help-${type}`}>{actionDefinitions[type].short}</small></span><kbd>{i+1}</kbd></button>)}</nav>{trade&&trade.partners.length>0&&state.phase!=='finished'&&<button className="trade-dock" disabled={!trade.open} aria-label={`Trade with an ally · free${trade.open?'':` · ${trade.reason}`}`} title={trade.open?'Give and take items and gold with the ally standing here. Free: it costs no action.':trade.reason} onClick={()=>openAction('trade')}><i className="action-value" aria-hidden="true">0</i><span className="trade-dock-faces">{trade.partners.slice(0,2).map(v=><HeroPortrait key={v.id} id={v.id} small/>)}</span><span><strong>Trade</strong><small>{trade.short}</small></span><kbd>T</kbd></button>}{partyPlan&&<button className="quiet-button bot-status party-plan-button" title={`Party plan: ${partyPlan.words}. Agree who goes where.`} onClick={partyPlan.open}><Icon name="flag" size={13}/>Party plan</button>}{state.phase!=='finished'&&bots.length>0&&(holding&&alliesFirst?<button className="quiet-button bot-status waiting" title="Your AI allies act after your own characters. Let them act now instead." onClick={alliesFirst}><Icon name="users" size={13}/>Allies first</button>:!online&&<button className={`quiet-button bot-status ${auto?'running':''}`} onClick={toggleBots}><Icon name={auto?'minus':'arrow'} size={13}/>{auto?'Pause AI':'Run AI'}</button>)}</div>
  {workspace&&<Modal title={workspaceLabels[workspace]} wide className="workspace-modal" onClose={()=>setWorkspace(null)}>{tabs(true)}<div className={`workspace-body workspace-${workspace}`}>
   {(workspace==='characters'||workspace==='classes')&&takeControl&&bots.includes(h.id)&&<div className="character-control-handover"><span><strong>{d.name} is controlled by AI.</strong><small>Take over this character and choose their actions yourself.</small></span><button className="gold-button" onClick={()=>takeControl(h.id)}>Play as {d.name.split(' ')[0]}<Icon name="users" size={15}/></button></div>}
   {(workspace==='characters'||workspace==='classes')&&<><div className="character-roster" aria-label="Select a character">{state.heroes.map(hero=><button key={hero.id} aria-pressed={hero.id===h.id} className={character(p,hero.id).faction} onClick={()=>selectHero(hero.id)}><HeroPortrait id={hero.id} small/><span><strong>{character(p,hero.id).name.split(' ')[0]}</strong><small>{character(p,hero.id).classId} · {bots.includes(hero.id)?'AI':'Player'}</small></span><b>{hero.level}</b></button>)}</div>{workspace==='characters'?<CharacterSheet key={h.id} hero={h} legal={legal} inspect={inspect} open={openAction} trade={trade}/>:<ClassDeck key={h.id} hero={h} inspect={inspect} legal={legal} onLearn={()=>openAction('train')} send={send}/>}{extras.length>0&&<section className="sheet-action-powers"><h3>Available special actions</h3>{extras.map((c,i)=><button className="quiet-button" key={i} onClick={()=>send(c)}>{commandLabel(p,c)}</button>)}</section>}{state.tradeWindow&&state.phase==='actions'&&controlled.includes(h.id)&&d.faction===state.faction&&<button className="quiet-button" onClick={()=>openAction('trade')}>Trade with an ally in this region</button>}</>}
   {workspace==='quests'&&<QuestTable state={dealt} side={d.faction} selected={selectedQuest} onQuest={chooseQuest} onInspect={setQuestInfo}/>}
   {workspace==='merchant'&&<MerchantTable hero={h} stock={state.merchant} decks={state.deckCounts.items}
    page={merchantPage} onPage={setMerchantPage} inspect={inspect} onVisit={()=>openAction('town')}
    unavailable={can('town')?undefined:d.faction!==state.faction?'Wait for your faction’s turn.':!controlled.includes(h.id)?'Select a character you control to shop.':!h.actions?'This character has no actions remaining.':'You need an available Town action in a friendly town.'}/>}
   {workspace==='encounters'&&<EncounterPanel state={state}/>}
   {workspace==='party'&&<div className="party-control-panel"><span className="sheet-eyebrow">WHO ACTS NEXT?</span><h3>{factionLabel(state.faction)} is on turn {state.turn}.</h3><p>{botReason||'Every character takes two actions. Characters of the active faction can act in any order.'}</p>{auto&&<p className="muted" role="status">{online?'Bots play automatically while the table is connected.':holding?'Your AI allies act after your own characters this turn. Close this panel and play, or let them go first.':'The bots play on their own and resume when you close this panel. You can still request one bot move here.'}</p>}<div className="party-control-list">{state.heroes.map(hero=><button key={hero.id} onClick={()=>{selectHero(hero.id);setWorkspace('characters');}}><HeroPortrait id={hero.id} small/><span><strong>{character(p,hero.id).name}</strong><small>{factionLabel(character(p,hero.id).faction)} · {bots.includes(hero.id)?'AI':'Player'}</small></span><b>{hero.actions}/2 actions</b></button>)}</div><div className="bot-control">{!online&&<button className="gold-button" onClick={()=>{toggleBots();if(!auto)setWorkspace(null);}}>{auto?'Pause bots':'Run bots'}</button>}{(!online||controlled.length>0)&&<button className="quiet-button" disabled={!botReady} onClick={botStep}>One bot move <Icon name="right"/></button>}{holding&&alliesFirst&&<button className="quiet-button" onClick={()=>{alliesFirst();setWorkspace(null);}}>Allies first</button>}</div></div>}
  </div></Modal>}
 </div>;
}
