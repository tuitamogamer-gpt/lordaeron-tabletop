import { type CSSProperties, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, useModalDialog } from '../components';
import { BASE_PACK as p } from '../data/base';
import { BOARD, BOARD_VIEW as board, LEGACY_BOARD, ZONE_COLORS, walkingLine } from '../data/board-geometry';
import { capacity, card, character, contentFor, revised } from '../rules/common';
import type { Command, Color, Region } from '../rules/model';
import { canLeaveBlue } from '../rules/movement';
import { kazzakByElimination, type GameView } from '../rules/view';
import { bossToken, bountyMarks } from './event-tokens';
import { clampCamera, OVERVIEW_CAMERA, panCamera, pinchCamera, questMarkers, zoomCamera, questLabel, type Pinch, type QuestMarker } from './map-state';
import { BoardTokenArt } from './Art';
import { creatureStacks, MapPortraitToken, type TokenHelp, type ShowTokenHelp } from './MapTokens';
import { ServiceBadge, ServiceIcon } from './MapServices';
import { factionName, flightsFrom, placeNames, SERVICE_BOX, serviceName, serviceRule, servicesOf, serves, type Service } from './map-services';
import { boardTokenPositions, labelLines, serviceMarks, TAG } from './token-layout';
import { encounterProfile, ThreatLevel } from './feedback';
import { ExperienceTrack, TurnTrack } from './BoardTracks';
import { SCANS } from './scan-assets';
import { bossRuleText, eventText } from './event-text';
import { FLAT_RELIEF, lie, loadRaised, LYING_BOX, LYING_RELIEF, outline, RAISED_KEY, sizeAt } from './lying-board';
import type { MapDecision } from './map-decision';
import { MapDecisionBar } from './MapDecision';
import { flightPath, MapJourney, type Journey } from './MapJourney';
import { useReducedMotion } from './useReducedMotion';
import { QuestRouteBar, type QuestGuide } from './QuestGuide';
import { travelOutlook, travelRiskLabel } from './travel-outlook';
import { ArrivalReport, QuestDestinations, RegionOptions, travelDestinations, travelEnergy, TravelPicker, type TravelPlan } from './MapTravel';

/** Where the step being announced happened (campaign/stage.ts): the region, and for a journey where it began and the regions it passed. */
export type Spotlight = { region?: string; from?: string; path?: string[] };
/** `standing` shows a character in another region than the game has him in: a figure on its way is walked there one region at a time. */
type Props = { guide?: QuestGuide; travelPlan?: TravelPlan; spotlight?: Spotlight; journey?: Journey; standing?: Record<string,string>; focused: boolean; onToggleFocus: () => void; state: GameView; selected: string; heroId: string; legal: Command[]; onSelect: (id: string) => void; onMove: (c: Command) => void; selectedQuest?: string; pointedQuest?: string; onQuest?: (id: string, region: string) => void; onInspectQuest?: (id: string) => void; onHero?: (id: string) => void; controlled?: string[]; /** A decision that is made on the board (map-decision.ts): the map lights the choices and sends the one confirmed. */ decision?: MapDecision; onDecide?: (c: Command) => void; /** Quests whose figures are not laid on the board yet, and the quest whose figures are being laid now: the starting quests are put out one after another (stage.ts > setupBeats). */ veiled?: string[]; arriving?: string; };
const ratio = board.width / board.height;
const colorLabel: Record<Color,string> = { green: "green", red: "red", blue: "blue" };
/** Whether a quest put this figure on the board. Its blue creatures carry no quest (they are nobody's objective), but their id begins with the quest's. */
const placedBy=(e:{id:string;quest?:string},quest:string)=>e.quest===quest||e.id.startsWith(`${quest}:`);


/** Keep a pinned destination readable even when several counters cover its printed name.
 * The polygon already knows its projected bounds in both tabletop views. */
function RoutePin({ region, forced }: { region: Region; forced: boolean }) {
 const pin = useRef<HTMLSpanElement>(null);
 useLayoutEffect(() => {
  const label = pin.current, canvas = label?.parentElement;
  const target = canvas?.querySelector(`[data-region="${region.id}"]`);
  if (!label || !canvas || !target) return;
  const align = () => {
   const field = target.getBoundingClientRect(), bounds = canvas.getBoundingClientRect();
   const x = field.left + field.width / 2 - bounds.left, half = label.offsetWidth / 2 + 6;
   const center = Math.max(half, Math.min(bounds.width - half, x));
   const hero = canvas.querySelector('.map-heroes .hero.active')?.getBoundingClientRect();
   const coversHero = hero && center + half > hero.left - bounds.left && center - half < hero.right - bounds.left
    && field.top > hero.top && field.top - label.offsetHeight - 12 < hero.bottom;
   const above = field.top - bounds.top > label.offsetHeight + 18
    && (!coversHero || bounds.bottom - field.bottom < label.offsetHeight + 18);
   label.dataset.side = above ? 'top' : 'bottom';
   label.style.setProperty('--pointer-x', `${x - center}px`);
   label.style.left = `${center}px`;
   label.style.top = `${(above ? field.top - 9 : field.bottom + 9) - bounds.top}px`;
  };
  align();
  const observer = new ResizeObserver(align);
  observer.observe(canvas);
  observer.observe(label);
  return () => observer.disconnect();
 }, [region.id]);
 return <span ref={pin} className={`map-route-pin${forced ? ' forced' : ''}`} aria-hidden="true">
  <Icon name={forced ? 'swords' : 'pin'} size={14}/>{region.name}
 </span>;
}
export default function CampaignMap({ guide, state: game, selected: picked, travelPlan: plan, heroId, legal, onSelect, onMove, focused, onToggleFocus, selectedQuest, pointedQuest, onQuest, onInspectQuest, onHero, controlled, spotlight, standing: shownAt, journey: travel, decision: asked, onDecide, veiled, arriving }: Props) {
 const traveller = useRef<SVGGElement>(null), reducedMotion = useReducedMotion();
 const me=game.heroes.find(h=>h.id===heroId)!, leaveBlue=canLeaveBlue(p,me);
 const selected=plan?.open?plan.target||me.location:picked;
 // Only show a live move while it still agrees with the game. The interactive map always shows the current legal positions.
 const journey = travel && !reducedMotion && !focused && !plan?.open && travel.steps.length > 1 &&
  game.heroes.some(h => h.id === travel.hero && h.location === travel.steps.at(-1)) ? travel : undefined;
 const standing = travel && !journey ? undefined : shownAt;
 // The board shows a figure where the hand has it; everything else (routes, legal moves, details) reads the game.
 // While the starting quests are laid out, the figures of a quest not yet reached are not on the board.
 const state=useMemo(()=>{
  let shown=standing?{...game,heroes:game.heroes.map(h=>standing[h.id]?{...h,location:standing[h.id]}:h)}:game;
  if(veiled?.length)shown={...shown,quests:shown.quests.filter(id=>!veiled.includes(id)),enemies:shown.enemies.filter(e=>!veiled.some(id=>placedBy(e,id)))};
  return shown;
 },[game,standing,veiled?.join()]);
 // The War whose token is pointed at: its two regions and the line between them are drawn stronger.
 const [warShown,setWarShown]=useState<string>();
 // A campaign is drawn on the board it is played on: the corrected one from rules revision 4, the first tracing before.
 const geo=revised(state,4)?BOARD:LEGACY_BOARD,regions=contentFor(p,state).regions;
 const centers=useMemo(()=>Object.fromEntries(geo.shapes.map(s=>[s.id,s.center])),[geo]),regionById=useMemo(()=>Object.fromEntries(regions.map(r=>[r.id,r])),[regions]);
 const [camera,setCamera]=useState(OVERVIEW_CAMERA),[dragging,setDragging]=useState(false),[routeIndex,setRouteIndex]=useState(0),[showLabels,setShowLabels]=useState(true),[showRules,setShowRules]=useState(false),[strongBorders,setStrongBorders]=useState(false),[raised,setRaised]=useState(loadRaised),[showDetails,setShowDetails]=useState(false);
 const [tokenHelp,setTokenHelp]=useState<(TokenHelp&{x:number;y:number;below:boolean;box:{left:number;right:number;top:number;bottom:number}})|null>(null);
 // The region under the pointer, when the pointer is on the region itself and not on something that stands in it.
 const [pointed,setPointed]=useState<string>();
 // A decision is made on the fullscreen map only: there every region can be told apart and picked.
 const decision=focused?asked:undefined;
 // What is in hand for the decision being made: the group picked up, and the region it would go to. Nothing is sent before the
 // button at the foot of the map; a question that changes (the next group, the next character) starts with empty hands.
 const [pick,setPick]=useState<{key?:string;source?:string;target?:string}>({});
 const held=decision&&pick.key===decision.key?pick:{};
 const source=decision?.sources?.find(s=>s.key===held.source)??(decision?.sources?.length===1?decision.sources[0]:undefined);
 const offers=decision?decision.targets.filter(t=>!decision.sources||t.source===source?.key):[],offered=new Map(offers.map(t=>[t.region,t]));
 const chosen=held.target?offered.get(held.target):undefined,origin=source?.region??decision?.from;
 /** A click on the board while a decision is made: a lit region is where the piece goes; a group that can move is picked up. */
 const choose=(id:string,creature?:string)=>{
  if(!decision)return;
  if(offered.has(id)){setPick({key:decision.key,source:source?.key,target:id});return;}
  const here=decision.sources?.filter(s=>s.region===id)??[],next=here.find(s=>s.creature===creature)??here[0];
  if(next)setPick({key:decision.key,source:next.key});
 };
 const select=(id:string,creature?:string)=>{
  if(decision){choose(id,creature);return;}
  if(plan&&reachable.has(id)){setTokenHelp(null);setShowRules(false);plan.choose(id);return;}
  if(!plan?.open)onSelect(id);
 };
 // In the overview the board lies on the table, unless the player prefers it flat: every point is then drawn where it is seen
 // from the front, and whatever stands on the board at the size it has there (lying-board.ts). The fullscreen map is always
 // flat, and there every helper below hands back exactly what the flat board always had.
 const lying=raised&&!focused;
 // Opening the fullscreen map swaps the projected terrain for the full-size flat map.
 // Decode it while the table is visible so the route never floats on a blank board.
 useEffect(() => {
  if (!raised || typeof Image === 'undefined') return;
  const terrain = new Image();
  terrain.fetchPriority = 'low';
  terrain.src = FLAT_RELIEF;
  void terrain.decode?.().catch(() => { /* The SVG can still request the terrain on entry. */ });
 }, [raised]);
 const at=(v:readonly number[])=>lying?lie(v):v;
 const outlines=useMemo(()=>Object.fromEntries(geo.shapes.map(s=>[s.id,s.points.map(v=>lying?lie(v):v).join(' ')])),[geo,lying]);
 const points=(id:string)=>outlines[id];
 /** The transform of something standing at a point of the board, shifted from that point by a few of its own units. */
 const stand=(x:number,y:number,dx=0,dy=0)=>{if(!lying)return `translate(${x+dx},${y+dy})`;const[X,Y]=lie([x,y]);return `translate(${X},${Y}) scale(${sizeAt(y)})${dx||dy?` translate(${dx},${dy})`:''}`;};
 /** A name keeps its x and y on the flat board; on the lying one it is moved and sized as one piece. */
 const named=(x:number,y:number)=>lying?{transform:stand(x,y)}:{x,y};
 /** A counter's place and size. */
 const piece=(x:number,y:number)=>{const[X,Y]=at([x,y]);return {x:X,y:Y,scale:lying?sizeAt(y):undefined};};
 /** The board's own rectangle, or a frame inset from its edge: a rectangle when flat, its four corners as they are seen when lying. */
 const sheet=(inset:number,props:{className?:string;fill?:string;pointerEvents?:'none'})=>lying?<polygon points={outline(inset).map(v=>v.join(',')).join(' ')} {...props}/>:<rect x={board.x+inset} y={board.y+inset} width={board.width-inset*2} height={board.height-inset*2} {...props}/>;
 const fold=(a:number[],b:number[],key?:number)=>{const[x1,y1]=at(a),[x2,y2]=at(b);return <line key={key} x1={x1} y1={y1} x2={x2} y2={y2}/>;};
 /** A flight is drawn as an arc over the board, a walk as the line through the shared border. */
 const arc=(a:readonly [number, number],b:readonly [number, number])=>flightPath(a,b,lying);
 const walk=(from:string,to:string)=>`M${walkingLine(from,to,geo).map(v=>at(v).join(',')).join(' L')}`;
 const canvas=useRef<HTMLDivElement>(null),entryButton=useRef<HTMLButtonElement>(null),tooltip=useRef<HTMLDivElement>(null);
 const fullscreen=useRef<HTMLDialogElement>(null);
 useModalDialog(fullscreen,focused);
 const drag=useRef<{x:number;y:number;panX:number;panY:number}|null>(null),didDrag=useRef(false),previousSelection=useRef(selected),wasFocused=useRef(false);
 // Touch points on the fullscreen map: one finger pans, two fingers pinch to zoom.
 const pointers=useRef(new Map<number,{x:number;y:number}>()),pinch=useRef<Pinch|null>(null),cameraNow=useRef(camera);cameraNow.current=camera;
 const gesture=()=>{const el=canvas.current!,r=el.getBoundingClientRect(),[a,b]=[...pointers.current.values()];return {mid:{x:(a.x+b.x)/2-r.left-r.width/2,y:(a.y+b.y)/2-r.top-r.height/2},distance:Math.hypot(a.x-b.x,a.y-b.y)};};
 const release=(e:PointerEvent<HTMLDivElement>)=>{
  pointers.current.delete(e.pointerId);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  const rest=[...pointers.current.values()][0];
  if(pinch.current&&pointers.current.size>=2)pinch.current={camera:cameraNow.current,...gesture()};
  else if(pinch.current){pinch.current=null;drag.current=rest?{x:rest.x,y:rest.y,panX:cameraNow.current.x,panY:cameraNow.current.y}:null;}
  else if(!rest)drag.current=null;
  if(!rest)setDragging(false);
 };
 const markers=useMemo(()=>questMarkers(p,state),[state.quests,state.enemies]);
 // Every token stands inside its own region's border (token-layout.ts).
 const tokenAt=useMemo(()=>boardTokenPositions(p,state,markers,geo),[state.heroes,state.enemies,state.overlord.region,state.world,state.wars,markers,geo]);

 const {moves, reachable, places} = useMemo(() => {
  const moves=legal.filter((c):c is Extract<Command,{type:'travel'}>=>c.type==='travel'&&c.hero===heroId&&c.path.length>0);
  const reachable=new Map<string,number>();
  for(const c of moves){const target=c.path.at(-1)!;reachable.set(target,Math.min(reachable.get(target)??Infinity,c.path.length));}
  return { moves, reachable, places: travelDestinations(state, me, regionById, reachable, markers) };
 }, [legal, heroId, regionById, markers, state.enemies, me]);
 const destinations=moves.filter(c=>c.path.at(-1)===selected);
 const suggested=guide?.route?.first;
 if(suggested && destinations.includes(suggested) && destinations[0]!==suggested) {
  destinations.splice(destinations.indexOf(suggested),1);
  destinations.unshift(suggested);
 }
 const move=destinations[routeIndex]??destinations[0];
 const previewMove=!decision&&(focused||plan?.open)?move:undefined;
 const outlook=useMemo(()=>previewMove?travelOutlook(game,previewMove):undefined,[game,previewMove]);
 const destination=regionById[selected],here=state.enemies.filter(e=>e.region===selected),localMarkers=markers.filter(m=>m.region===selected);
 const clamp=(next:typeof camera)=>{const el=canvas.current;return el?clampCamera(next,el.clientWidth,el.clientHeight,ratio):next;};
 const changeZoom=(delta:number)=>{const el=canvas.current;if(el)setCamera(c=>zoomCamera(c,c.zoom+delta,{x:0,y:0},el.clientWidth,el.clientHeight,ratio));};
 const reset=()=>setCamera(OVERVIEW_CAMERA);
 const showTokenHelp:ShowTokenHelp=(help,target)=>{
  const el=canvas.current;if(!help||!target||!el){setTokenHelp(null);return;}
  if(help.brief&&((focused&&showDetails)||(plan?.open&&help.region&&reachable.has(help.region)))){setTokenHelp(null);return;}
  // A quest's tag is measured by its own outline: the box of its artwork is wider than what is drawn.
  const outline=target.querySelector?.('.token-hit-area')?.getBoundingClientRect(),bounds=el.getBoundingClientRect(),own=outline&&outline.width>0?outline:target.getBoundingClientRect();
  // The help keeps clear of the whole region it lights, not only of the counter: the region is what must be seen.
  const field=help.region?el.querySelector<SVGElement>(`.map-field[data-region="${help.region}"]`)?.getBoundingClientRect():undefined;
  const token=field&&field.width>0&&field.height>0&&field.width<bounds.width/2&&field.height<bounds.height/2?{left:Math.min(own.left,field.left),right:Math.max(own.right,field.right),top:Math.min(own.top,field.top),bottom:Math.max(own.bottom,field.bottom),get width(){return this.right-this.left;},get height(){return this.bottom-this.top;}}:own;
  const x=Math.max(144,Math.min(bounds.width-144,token.left+token.width/2-bounds.left));
  const centerY=token.top+token.height/2-bounds.top,below=centerY<bounds.height/2;
  // What a region says of itself is short, and is not followed by advice: it is read in passing, with the pointer on the move.
  setTokenHelp({...help,hint:focused||plan||help.brief?help.hint:[help.hint,'Open fullscreen to select regions and act on the map.'].filter(Boolean).join(' '),x,y:Math.max(8,Math.min(bounds.height-8,below?token.bottom-bounds.top+12:token.top-bounds.top-12)),below,box:{left:token.left-bounds.left,right:token.right-bounds.left,top:token.top-bounds.top,bottom:token.bottom-bounds.top}});
 };
 useLayoutEffect(()=>{
  const el=canvas.current,tip=tooltip.current;if(!el||!tip||!tokenHelp)return;
  const width=tip.offsetWidth,height=tip.offsetHeight;
  let x=Math.max(width/2+8,Math.min(el.clientWidth-width/2-8,tokenHelp.x));
  let y=tokenHelp.below?Math.max(8,Math.min(el.clientHeight-height-8,tokenHelp.y)):Math.min(el.clientHeight-8,Math.max(height+8,tokenHelp.y));
  // Where the help has no room above or below the thing it is about, it stands beside it: the thing and its lit region stay in
  // sight. (A tall help used to be pushed down over the very counter it described.)
  const box=tokenHelp.box,room=tokenHelp.below?el.clientHeight-box.bottom-12:box.top-12;
  if(height+8>room){
   const right=box.right+12+width<=el.clientWidth-8,left=box.left-12-width>=8;
   if(right||left){
    x=right?box.right+12+width/2:box.left-12-width/2;
    const top=Math.max(8,Math.min(el.clientHeight-height-8,(box.top+box.bottom)/2-height/2));
    y=tokenHelp.below?top:top+height;
   }
  }
  tip.style.left=`${x}px`;tip.style.top=`${y}px`;
 },[tokenHelp]);
 const focusRegion=(id:string)=>{
  const el=canvas.current;if(!el||!centers[id])return;
  const [x,y]=centers[id],scale=Math.min(el.clientWidth/board.width,el.clientHeight/board.height);
  // At 200% on a phone the map can still be narrower than a desktop overview.
  const zoom=Math.max(2,camera.zoom,scale>0?Math.min(4,.95/scale):2);
  setCamera(clamp({zoom,x:(board.x+board.width/2-x)*scale*zoom,y:(board.y+board.height/2-y)*scale*zoom}));
 };
 /** Brings several regions into view together: everything a decision offers is seen at once. */
 const fitRegions=(ids:string[])=>{
  const el=canvas.current,found=ids.flatMap(id=>geo.byId[id]?.points??[]);if(!el||!found.length)return;
  const xs=found.map(v=>v[0]),ys=found.map(v=>v[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const scale=Math.min(el.clientWidth/board.width,el.clientHeight/board.height);
  const zoom=Math.max(1,Math.min(2.6,el.clientWidth/((x1-x0+220)*scale),el.clientHeight/((y1-y0+220)*scale)));
  setCamera(clampCamera({zoom,x:(board.x+board.width/2-(x0+x1)/2)*scale*zoom,y:(board.y+board.height/2-(y0+y1)/2)*scale*zoom},el.clientWidth,el.clientHeight,ratio));
 };
 /** The regions walked through from one region to another, by shared borders. */
 const way=(from:string,to:string)=>{
  const before:Record<string,string>={[from]:''},queue=[from];
  while(queue.length){const at=queue.shift()!;if(at===to)break;for(const next of regionById[at]?.neighbors??[])if(before[next]===undefined){before[next]=at;queue.push(next);}}
  const path:string[]=[];if(before[to]===undefined)return path;for(let at=to;at&&at!==from;at=before[at])path.unshift(at);return path;
 };
 useEffect(()=>{
  const el=canvas.current;if(!el)return;
  const resize=new ResizeObserver(()=>{setCamera(c=>clampCamera(c,el.clientWidth,el.clientHeight,ratio));setTokenHelp(null);});
  resize.observe(el);return()=>resize.disconnect();
 },[focused]);
 useEffect(()=>{
  setTokenHelp(null);setPointed(undefined);
  pointers.current.clear();pinch.current=null;
  if(!focused){reset();drag.current=null;setDragging(false);if(wasFocused.current)entryButton.current?.focus();}
  else {canvas.current?.focus();if(!asked)focusRegion(selected);}
  wasFocused.current=focused;
  const el=canvas.current;if(!el||!focused)return;
  const wheel=(e:WheelEvent)=>{
   e.preventDefault();setTokenHelp(null);const rect=el.getBoundingClientRect(),unit=e.deltaMode===1?16:e.deltaMode===2?el.clientHeight:1;
   if(e.ctrlKey||e.metaKey)setCamera(c=>zoomCamera(c,c.zoom+(e.deltaY<0?.18:-.18),{x:e.clientX-rect.left-rect.width/2,y:e.clientY-rect.top-rect.height/2},el.clientWidth,el.clientHeight,ratio));
   else setCamera(c=>panCamera(c,{x:(e.deltaX+(e.shiftKey?e.deltaY:0))*unit,y:(e.shiftKey?0:e.deltaY)*unit},el.clientWidth,el.clientHeight,ratio));
  };
  el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);
 },[focused]);
 useEffect(()=>{if(previousSelection.current!==selected&&focused&&!asked)focusRegion(selected);previousSelection.current=selected;},[selected,focused]);
 useEffect(()=>setRouteIndex(0),[selected,heroId,state.revision,plan?.open]);
 // The map opens on everything the decision offers; with a group in hand, on that group and the regions it can reach.
 useEffect(()=>{if(decision)fitRegions([...(origin?[origin]:[]),...(decision.sources&&!source?decision.sources.map(v=>v.region):offers.map(t=>t.region))]);},[focused,decision?.key,source?.key]);
 useEffect(()=>setTokenHelp(null),[state.revision,selected]);
 const allRoute=move?[me.location,...move.path]:[];
 const energy=move?travelEnergy(game,me,move):0;
 const forced=!!move&&!leaveBlue&&here.some(e=>e.color==='blue');
 const flight=(a:string,b:string)=>!regionById[a].neighbors.includes(b);
 const blockedReason=selected===me.location?"Your hero is here.":controlled&&!controlled.includes(heroId)?`The AI controls ${character(p,heroId).name.split(' ')[0]}. Select one of your own characters, or take control in Characters.`:destination.home&&destination.home!==character(p,heroId).faction?"The opposing faction’s starting region.":!leaveBlue&&state.enemies.some(e=>e.region===me.location&&e.color==='blue')?"Blue creatures: resolve the mandatory Challenge first.":me.actions<1?"This hero has used both actions.":character(p,heroId).faction!==state.faction?"It is not this hero’s faction’s turn.":state.phase!=='actions'?"Travel is available during the party’s action phase.":!moves.length?"Travel is currently unavailable.":"Outside this action’s range or blocked by blue creatures.";
 const mine=character(p,heroId).name.split(' ')[0];
 /** How the character in hand stands to a region: there already, within this Travel action, or farther. Nothing when he cannot travel now. */
 const reach=(region:string)=>region===me.location?`${mine} stands here.`:reachable.has(region)?`${mine} reaches it with this Travel action (${reachable.get(region)} ${reachable.get(region)===1?'region':'regions'}).`:moves.length?`Farther than ${mine} travels with one action.`:'';
 /** The creatures of a region as a line each: "1 × Ghoul · green · quest H08 Legacy of Evil". */
 const stands=(region:string)=>creatureStacks(state.enemies.filter(e=>e.region===region)).map(stack=>{
  const quests=[...new Set(state.enemies.filter(e=>e.region===region&&e.creature===stack.creature&&e.color===stack.color).map(e=>e.quest).filter((id):id is string=>!!id&&state.quests.includes(id)))];
  return `${stack.count} × ${p.creatures.find(c=>c.id===stack.creature)!.name} · ${stack.color}${stack.color==='blue'?(leaveBlue?'':' · stops movement'):quests.length?` · quest ${quests.map(id=>`${questLabel(p,id)} ${p.quests.find(q=>q.id===id)!.name}`).join(', ')}`:''}`;
 });
 /** What stands where the journey in hand would end: said beside the button that makes it. */
 const arrival=stands(selected);
 /** What pointing at a region itself says: its name, and exactly what stands in it. */
 const regionHelp=(r:Region):TokenHelp=>{
  const creatures=stands(r.id),people=state.heroes.filter(h=>h.location===r.id).map(h=>character(p,h.id).name.split(' ')[0]),boss=state.overlord.region===r.id?p.overlords.find(o=>o.id===state.overlord.id)!.name:'';
  return {brief:true,title:r.name,category:r.zone,region:r.id,summary:creatures.length?`${creatures.length===1&&creatures[0].startsWith('1 ×')?'One creature stands':'Creatures stand'} here:`:'No creatures stand here.',details:[...creatures,...(boss?[`${boss} · Overlord`]:[]),...(people.length?[`Characters: ${people.join(', ')}`]:[])],hint:reach(r.id)};
 };
 const questHelp=(m:QuestMarker):TokenHelp=>({region:m.region,where:`In ${regionById[m.region].name}`,title:m.quest.name,category:`${m.quest.faction==='horde'?'Horde':'Alliance'} quest · ${m.label}`,summary:`${m.remaining} remaining objective${m.remaining===1?'':'s'} in ${regionById[m.region].name}.`,details:creatureStacks(state.enemies.filter(e=>e.quest===m.quest.id&&e.region===m.region&&e.color!=='blue')).map(s=>`${s.count} × ${p.creatures.find(c=>c.id===s.creature)!.name} · ${s.color}`),hint:'Select to track this quest on the map. Blue creatures are not quest objectives.'});
 const creatureHelp=(stack:ReturnType<typeof creatureStacks>[number],region:string):TokenHelp=>{
  const enemies=state.enemies.filter(e=>e.region===region&&e.creature===stack.creature&&e.color===stack.color),creature=p.creatures.find(c=>c.id===stack.creature)!,stats=encounterProfile(state,enemies[0].id)!;
  const quests=[...new Set(enemies.map(e=>e.quest).filter((id):id is string=>!!id&&state.quests.includes(id)))].map(id=>`${questLabel(p,id)} · ${p.quests.find(q=>q.id===id)!.name}`);
  return {region,where:`Stands in ${regionById[region].name}`,title:`${stack.count} × ${creature.name}`,category:`${stack.color} ${stack.count===1?'creature':'creatures'}`,summary:stack.color==='blue'?(leaveBlue?`${mine} can travel past these creatures.`:'Entering this region ends Travel. Your next action must be Challenge.'): 'Quest creatures. Defeat the matching group with a Challenge action.',details:[`Each: threat ${stats.threat}+ · ${stats.attack} attack · ${stats.health} health`,...(quests.length?quests.map(q=>`${stack.color==='blue'?'Placed by':'Objective for'} ${q}`):['No active quest association.']),creature.description],hint:[reach(region),stack.color==='blue'?'Blue creatures do not count toward quest completion.':''].filter(Boolean).join(' ')||'Select the region to inspect its creatures and quests.'};
 };
 /** What a town, flight path or graveyard mark says when it is pointed at: whose it is, what it is for, and whether the character in hand may use it. */
 const serviceHelp=(service:Service,r:Region):TokenHelp=>{
  const rule=serviceRule(service,regions,r),mine=character(p,heroId).faction,name=character(p,heroId).name.split(' ')[0];
  return {region:r.id,title:serviceName(service),category:`${r.name} · ${r.zone}`,summary:rule.summary,details:[...rule.details,...(service.side?[`${serves(service.side,mine)?'Open':'Closed'} to ${name} (${factionName(mine)}).`]:[])]};
 };
 const boss=p.overlords.find(o=>o.id===state.overlord.id)!,bossStats=encounterProfile(state,boss.id)!;
 // What is lit: the region of the thing whose help is shown, else the region under the pointer.
 const lit=tokenHelp?.region??pointed;
 // Hover only previews a route. A click pins it until the player confirms a move or cancels.
 const hoverMove=plan&&!plan.target&&lit?moves.find(c=>c.path.at(-1)===lit):undefined;
 const itinerary=!focused&&!journey&&!spotlight&&!plan?.open?guide:undefined;
 const waypoint=!!itinerary?.route?.later.length && move===suggested;
 const distant=focused&&!decision&&!move&&guide?.goal.region===selected&&guide.route?.later.length ? guide.route : undefined;
 const tracked=!focused&&!journey&&!plan?.open&&selectedQuest
  ? localMarkers.find(m=>m.quest.id===selectedQuest) ?? (picked===me.location || waypoint ? itinerary?.goal : undefined)
  : undefined;
 // Number actions in the overview, individual steps when reviewing a move. Never mix the two scales.
 const route=itinerary?.route;
 const course=route && tracked?.region===itinerary.goal.region && !hoverMove && (!move || waypoint)
  ? [route.first.path,...route.later] : [];
 const preview=hoverMove??(course.length ? undefined : move);
 const trackedRoute=tracked&&!hoverMove;
 // A finger on the journal locates a counter without changing the selected region or route.
 const pointedMarker=pointedQuest&&!focused&&!journey&&!decision&&!plan?.open?markers.find(m=>m.quest.id===pointedQuest):undefined;
 const callout=pointedMarker??tracked;
 // Draw the counter in hand over companions at either end, without changing their layout order.
 const counters=journey?[...state.heroes].sort((a,b)=>Number(a.id===journey.hero)-Number(b.id===journey.hero)):state.heroes;
 const step=journey&&Math.max(journey.at,1);
 // The printed board has thousands of SVG elements. A hover, camera change or move affects only the layers above it.
 const surface=useMemo(()=><>
    <defs>
     <clipPath id="map-portrait"><circle r="12"/></clipPath>
     <filter id="token-shadow"><feDropShadow dx="0" dy="2" stdDeviation="2" floodOpacity=".8"/></filter>
     {lying&&<>
      <filter id="board-cast-blur" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation="13"/></filter>
      {/* Light falls on the board from the far side of the table: the near edge is a little darker. */}
      <linearGradient id="board-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3d0" stopOpacity=".1"/><stop offset=".45" stopColor="#fff3d0" stopOpacity="0"/><stop offset="1" stopColor="#000" stopOpacity=".2"/></linearGradient>
      <linearGradient id="board-edge-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6b4f2c"/><stop offset=".18" stopColor="#3a2916"/><stop offset="1" stopColor="#120c06"/></linearGradient>
      <clipPath id="board-outline"><polygon points={outline().map(v=>v.join(',')).join(' ')}/></clipPath>
     </>}
    </defs>
    {/* The lying board as an object: its shadow on the table and its near edge. */}
    {lying&&(()=>{const[,,nearRight,nearLeft]=outline(),thick=15*sizeAt(board.y+board.height);return <g className="board-slab" pointerEvents="none"><rect className="board-cast" x={nearLeft[0]+24} y={nearLeft[1]+4} width={nearRight[0]-nearLeft[0]-48} height={30} rx="14" filter="url(#board-cast-blur)"/><path className="board-edge" d={`M${nearLeft} L${nearRight} l-5,${thick} H${nearLeft[0]+5} Z`} fill="url(#board-edge-fill)"/><path className="board-edge-light" d={`M${nearLeft[0]},${nearLeft[1]+.8} H${nearRight[0]}`}/></g>;})()}
    {sheet(0,{fill:'#25291f'})}
    {/* A painting cannot be turned by moving points: the lying board has its terrain painted as it is seen (scripts/prepare-lying-board.ts). */}
    {lying?<image className="board-terrain" href={LYING_RELIEF} {...LYING_BOX} preserveAspectRatio="none" clipPath="url(#board-outline)" pointerEvents="none"/>:<image className="board-terrain" href={FLAT_RELIEF} x={board.x} y={board.y} width={board.width} height={board.height} preserveAspectRatio="none" pointerEvents="none"/>}
    {regions.map(r=><polygon key={r.id} points={points(r.id)} fill={r.home==='horde'?'#8d463a':r.home==='alliance'?'#3d6982':ZONE_COLORS[r.zone].fill} fillOpacity={r.home ? .28 : .06} pointerEvents="none"/>)}
    <g className="board-borders" pointerEvents="none">{geo.borders.map((b,i)=>{const passable=b.regions.length===2,path=`M${at(b.a).join(',')} L${at(b.b).join(',')}`;return <g key={i}><path className="border-underlay" d={path} fill="none" stroke={passable?'#17140e':'#ccb680'} strokeWidth={passable?4.6:6} vectorEffect="non-scaling-stroke" strokeLinecap="round" opacity={strongBorders?1:.35}/><path data-border={passable?'passable':'impassable'} d={path} fill="none" stroke={passable?(strongBorders?'#efd69b':ZONE_COLORS[regionById[b.regions[0]].zone].border):'#080d09'} strokeWidth={passable?(strongBorders?1.7:1):4.1} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/></g>;})}</g>
    <g className="map-zone-titles" pointerEvents="none">{[['TIRISFAL GLADES',439,176],['SILVERPINE FOREST',218,497],['ALTERAC MOUNTAINS',591,491],['HILLSBRAD FOOTHILLS',579,978],['WESTERN PLAGUELANDS',800,169],['EASTERN PLAGUELANDS',1260,117],['THE HINTERLANDS',1100,910]].map(([name,x,y])=><text key={name} {...named(x as number,y as number)} textAnchor="middle">{name}</text>)}</g>
    {/* The physical board folds into six panels and has a printed frame; both stay faint under the regions. */}
    <g className="board-folds" pointerEvents="none">{[1,2].map(i=>fold([board.x+board.width*i/3,board.y],[board.x+board.width*i/3,board.y+board.height],i))}{fold([board.x,board.y+board.height/2],[board.x+board.width,board.y+board.height/2])}</g>
    {sheet(4,{className:'board-frame',pointerEvents:'none'})}
    {lying&&sheet(0,{className:'board-light',fill:'url(#board-light)',pointerEvents:'none'})}
 </>,[geo,regions,lying,strongBorders]);
 const map=<section className={`campaign-map territorial-map ${focused?'interacting':'overview'} ${strongBorders?'strong-borders':''} ${lying?'raised':''} ${decision?'deciding':''} ${plan?'can-plan':''} ${plan?.open?'planning':''}`} aria-label="Map of Lordaeron">
  <div className="map-toolbar">
  {plan?.open&&<TravelPicker plan={plan} outlook={outlook} state={game} hero={me} regions={regionById} places={places} routes={destinations} move={move} chooseRoute={setRouteIndex}
   inspect={()=>{onSelect(selected);setShowDetails(!!move);plan.cancel();onToggleFocus();}}
   confirm={command=>{plan.cancel();onSelect(selected);onMove(command);}}/>}
  <span><Icon name="compass"/>LORDAERON <small>67 REGIONS · 7 ZONES</small></span><div inert={plan?.open}>
   {focused&&<><select className="map-jump" aria-label="Find a region" value={selected} onChange={e=>{onSelect(e.target.value);focusRegion(e.target.value);}}>{decision ? regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>) : <RegionOptions places={places} all/>}</select><button className="icon-button" aria-label="Find your hero" title={`${mine} · ${regionById[me.location].name}`} onClick={()=>{onSelect(me.location);focusRegion(me.location);}}><Icon name="target"/></button><button className="icon-button" aria-label="Zoom out" onClick={()=>changeZoom(-.25)} disabled={camera.zoom===1}><Icon name="minus"/></button><output className="map-zoom" aria-label="Map zoom">{Math.round(camera.zoom*100)}%</output><button className="icon-button" aria-label="Zoom in" onClick={()=>changeZoom(.25)} disabled={camera.zoom===4}><Icon name="plus"/></button><button className="icon-button" title="Entire map (0)" aria-label="Entire map" onClick={reset}><Icon name="reset"/></button><button className={`icon-button ${showLabels?'selected':''}`} aria-label="Region labels" title="Show or hide region labels" aria-pressed={showLabels} onClick={()=>setShowLabels(v=>!v)}><Icon name="pin"/></button></>}
   {!focused&&<button className="map-border-toggle" aria-pressed={raised} title={raised?'The board lies on the table, seen slightly from the front. Press for a flat view.':'The board is shown flat. Press to lay it on the table.'} onClick={()=>setRaised(v=>{try{localStorage.setItem(RAISED_KEY,v?'flat':'raised');}catch{/* the choice lasts until the tab closes */}return !v;})}><Icon name="layers" size={14}/>3D</button>}
   <button className="map-border-toggle" aria-pressed={strongBorders} onClick={()=>setStrongBorders(v=>!v)}><Icon name="map" size={14}/>Borders</button>
   <button className="icon-button" aria-label="Map rules" aria-expanded={showRules} onClick={()=>setShowRules(v=>!v)}><Icon name="help"/></button>
   <button ref={entryButton} className="map-interact" aria-pressed={focused} onClick={onToggleFocus}><Icon name={focused?'x':'expand'} size={15}/>{decision?'Look at the table':focused?"Done interacting":'Interact with map'}<kbd>{focused?'ESC':'F'}</kbd></button>
  </div></div>
  {showRules&&!plan?.open&&<div className="map-rules"><strong>One Travel action = up to 2 regions</strong><span>Colored shared border: passable. Black edge: impassable terrain. Regions touching only at a corner are not connected.</span><span>A friendly flight costs 1 step. Entering a region with blue creatures ends movement; your next action must be Challenge. You cannot enter the opposing starting region.</span><span>Towns and flight paths carry their faction’s colour: red for the Horde, blue for the Alliance, both colours where both factions use them. Only your own faction’s serve you: the Town action and the better rest in a town, one step between any two flight paths.</span><a href="https://images-cdn.fantasyflightgames.com/ffg_content/WoWBG/wowrules.pdf#page=9" target="_blank" rel="noreferrer">Rulebook · pp. 9–10</a></div>}
  <div className="map-viewport">
  <div ref={canvas} className={`campaign-map-scroll ${dragging?'dragging':''}`} tabIndex={0} role="region" aria-label={focused?"Interactive map: scroll or drag to pan, Control and wheel or plus and minus to zoom, 0 for overview, Escape to exit":"Entire board overview"}
   onKeyDownCapture={e=>{if(!focused&&!plan&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();}}}
   onKeyDown={e=>{if(!focused)return;if(['+','=','-','0','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Escape'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.key==='Escape')onToggleFocus();else if(e.key==='0')reset();else if(e.key==='+'||e.key==='=')changeZoom(.25);else if(e.key==='-')changeZoom(-.25);else setCamera(c=>clamp({...c,x:c.x+(e.key==='ArrowLeft'?70:e.key==='ArrowRight'?-70:0),y:c.y+(e.key==='ArrowUp'?70:e.key==='ArrowDown'?-70:0)}));}}}
   onPointerDown={e=>{if(!focused||e.button!==0){didDrag.current=false;return;}setTokenHelp(null);pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.current.size===2){drag.current=null;didDrag.current=true;setDragging(true);for(const id of pointers.current.keys())try{e.currentTarget.setPointerCapture(id);}catch{/* the pointer already lifted */}pinch.current={camera:cameraNow.current,...gesture()};}
    else if(pointers.current.size===1){didDrag.current=false;drag.current={x:e.clientX,y:e.clientY,panX:camera.x,panY:camera.y};}}}
   onPointerMove={e=>{if(!pointers.current.has(e.pointerId))return;pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const el=canvas.current;if(pinch.current&&pointers.current.size>=2&&el){const g=gesture();setCamera(pinchCamera(pinch.current,g.mid,g.distance,el.clientWidth,el.clientHeight,ratio));return;}
    const start=drag.current;if(!start)return;if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>5){didDrag.current=true;setDragging(true);e.currentTarget.setPointerCapture(e.pointerId);setCamera(c=>clamp({...c,x:start.panX+e.clientX-start.x,y:start.panY+e.clientY-start.y}));}}}
   onPointerUp={release}
   onPointerCancel={e=>{release(e);if(!pointers.current.size)didDrag.current=false;}}
   onClickCapture={e=>{if((!focused&&!plan)||didDrag.current){e.preventDefault();e.stopPropagation();didDrag.current=false;}}}>
   <svg viewBox={`${board.x} ${board.y} ${board.width} ${board.height}`} style={lying?undefined:{transform:`translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})`}} role="group" aria-label="2D board with 67 bordered regions">
    {surface}
    <g className="map-field-layer">{regions.map(r=>{
     const active=!decision&&r.id===selected,can=reachable.has(r.id),target=markers.some(m=>m.region===r.id&&m.quest.id===selectedQuest),[x,y]=centers[r.id],places=placeNames(r),lines=labelLines(r.name);
     return <g key={r.id}>
      <polygon className={`map-field ${active?'selected':''} ${can?'reachable':''} ${target?'quest-target':''} ${pointedMarker?.region===r.id?'quest-peek':''} ${decision?(offered.has(r.id)||decision.sources?.some(v=>v.region===r.id)?'decision-pick':'decision-out'):''}`} data-region={r.id} points={points(r.id)} role="button" tabIndex={0} aria-pressed={active} aria-label={[r.name,can?`reachable in ${reachable.get(r.id)} steps`:'',offered.has(r.id)?'can be chosen for this decision':decision?.sources?.some(v=>v.region===r.id)?'a group here can be moved':'',...places].filter(Boolean).join(' · ')} onPointerEnter={e=>{/* A finger that touches a region selects it; only a pointer that hovers is told what stands there. */if(e.pointerType!=='touch'){setPointed(r.id);showTokenHelp(regionHelp(r),e.currentTarget);}}} onPointerLeave={()=>{setPointed(undefined);showTokenHelp(null);}} onClick={()=>select(r.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(r.id);}}}><title>{[r.name,r.zone,...places,can?`${reachable.get(r.id)} steps in one action`:''].filter(Boolean).join(' · ')}</title></polygon>
      {showLabels&&<text className={`field-name ${active?'active':''}`} {...named(x,y)} textAnchor="middle" pointerEvents="none">{lines.map((line,i,arr)=><tspan x={lying?0:x} dy={i?13:-(arr.length-1)*6} key={i}>{line}</tspan>)}</text>}
      {/* The marks of the board's key stand under the name: whose a town or a flight path is reads from its colour (map-services.ts). */}
      {(()=>{
       const marks=serviceMarks(geo.byId[r.id],r.name,servicesOf(r));if(!marks.length)return null;
       const first=marks[0],last=marks.at(-1)!,mx=(first.dx-SERVICE_BOX[first.kind].w/2+last.dx+SERVICE_BOX[last.kind].w/2)/2,my=first.dy;
       // The row stands about its own middle, so that the stylesheet can draw it larger where the board is small (map.css).
       return <g className="map-services" transform={stand(x,y,mx,my)}><g className="map-services-size">{marks.map(m=>{const help=serviceHelp(m,r);return <g key={m.kind} className="map-service" data-service={`${r.id}:${m.kind}`} data-side={m.side} transform={`translate(${m.dx-mx},${m.dy-my})`} onPointerEnter={e=>showTokenHelp(help,e.currentTarget)} onPointerLeave={()=>showTokenHelp(null)} onClick={()=>select(r.id)}><ServiceBadge kind={m.kind} side={m.side}/></g>;})}</g></g>;
      })()}
      {can&&!course.length&&!preview?.path.includes(r.id)&&<g className="step-counter" transform={stand(x,y,-28,-18)} pointerEvents="none"><circle r="10"/><text y="4" textAnchor="middle">{reachable.get(r.id)}</text></g>}
     </g>;
    })}</g>
    {/* A decision made on the board: every region that is no choice steps back, the group in hand and the regions it may go to are lit,
        and the way to the region pointed at or picked is drawn. */}
    {decision&&<g className="map-decision-layer" pointerEvents="none">
     {regions.filter(r=>!offered.has(r.id)&&r.id!==origin&&!decision.sources?.some(v=>v.region===r.id)).map(r=><polygon key={r.id} className="decision-dim" points={points(r.id)}/>)}
     {decision.sources?.filter((v,i,all)=>all.findIndex(o=>o.region===v.region)===i).map(v=><polygon key={v.region} className={`decision-source ${v.region===source?.region?'held':source?'idle':''}`} data-decision-source={v.region} points={points(v.region)}/>)}
     {!decision.sources&&origin&&centers[origin]&&<polygon className="decision-source held" points={points(origin)}/>}
     {offers.map(t=><polygon key={t.region} className={`decision-target ${t.region===chosen?.region?'chosen':''}`} data-decision-target={t.region} points={points(t.region)}/>)}
     {(()=>{
      const aim=pointed&&offered.has(pointed)?pointed:chosen?.region;if(!aim||!origin||aim===origin||!centers[aim]||!centers[origin])return null;
      const steps=decision.kind==='beasts'?way(origin,aim):[];
      return <g className={`decision-route ${aim===chosen?.region?'chosen':'preview'}`}>{steps.length?steps.map((id,i)=><path key={id} d={walk(i?steps[i-1]:origin,id)}/>):<path d={arc(centers[origin],centers[aim])}/>}</g>;
     })()}
    </g>}
    {/* A War is fought over two regions: both are marked, and a line joins them, so that the pair is seen at a glance. */}
    <g className="map-wars" pointerEvents="none">{state.wars.map(w=>centers[w.regions[0]]&&centers[w.regions[1]]?<g key={w.id} className={warShown===w.id?'shown':''} data-war={w.id}>{w.regions.map(id=><polygon key={id} points={points(id)}/>)}<path d={`M${at(centers[w.regions[0]]).join(',')} L${at(centers[w.regions[1]]).join(',')}`}/></g>:null)}</g>
    {/* The regions where the figures of the quest being laid out take their places. */}
    {arriving&&<g className={`map-arrival ${p.quests.find(q=>q.id===arriving)?.faction??''}`} key={arriving} pointerEvents="none">{[...new Set(state.enemies.filter(e=>placedBy(e,arriving)).map(e=>e.region))].filter(id=>centers[id]).map(id=><polygon key={id} points={points(id)}/>)}</g>}
    {!journey&&spotlight?.region&&centers[spotlight.region]&&<g className="map-spotlight" key={`${spotlight.from}:${spotlight.path?.join()}:${spotlight.region}`} pointerEvents="none">
     {spotlight.from&&spotlight.path?.map((id,i,all)=>{const from=i?all[i-1]:spotlight.from!;if(!centers[from]||!centers[id])return null;return <path key={i} className="spotlight-route" d={flight(from,id)?arc(centers[from],centers[id]):walk(from,id)}/>;})}
     <polygon className="spotlight-field" points={points(spotlight.region)}/>
     {(()=>{const[cx,cy]=at(centers[spotlight.region]);return <circle className="spotlight-ring" cx={cx} cy={cy} r={lying?30*sizeAt(centers[spotlight.region][1]):30}/>;})()}
    </g>}
    {/* The region of whatever is pointed at, lit whole: its counter may stand near a border, its region is never in doubt. */}
    {lit&&centers[lit]&&<g className="map-pointed" key={lit} pointerEvents="none"><polygon className="pointed-field" points={points(lit)}/></g>}
    {/* Where the selected region's flight path leads, in its faction's colour: every other flight path of that faction. */}
    {focused&&destination.flight&&centers[selected]&&<g className="map-flight-network" pointerEvents="none">{(['horde','alliance'] as const).flatMap(f=>flightsFrom(regions,destination,f).map(to=><path key={`${f}:${to.id}`} className={f} data-flight={`${f}:${to.id}`} d={arc(centers[selected],centers[to.id])}/>))}</g>}
    {course.length>0&&<g className="quest-path" pointerEvents="none" aria-hidden="true">
     {course.map((leg,n)=>{
      const start=n?course[n-1].at(-1)!:me.location;
      const [x,y]=centers[leg.at(-1)!];
      return <g key={n} className={n?'future-leg':'next-leg'}>
       {leg.map((id,i)=>{
        const from=i?leg[i-1]:start,air=flight(from,id);
        const line=air?arc(centers[from],centers[id]):walk(from,id);
        return <g key={id}><path className="trail-shadow" d={line}/><path className={air?'air':'land'} d={line}/></g>;
       })}
       {n<course.length-1&&<g transform={stand(x,y,0,-26)}><circle r="16"/><text y="6" textAnchor="middle">{n+1}</text></g>}
      </g>;
     })}
    </g>}
    {journey&&<MapJourney key={`journey:${lying}:${journey.hero}:${journey.steps.join()}`} journey={journey} game={game} geo={geo} lying={lying} token={traveller}/>}
    {!decision&&!journey&&preview&&<g className={`map-route ${hoverMove?'preview':trackedRoute?'tracked':''} ${preview.power && card(p,preview.power).actionPower==='teleport'?'teleport':''}`} pointerEvents="none">{preview.path.map((id,i)=>{
     const from=i?preview.path[i-1]:me.location,[bx,by]=centers[id],air=flight(from,id),line=air?arc(centers[from],centers[id]):walk(from,id);
     return <g key={i}><path className="route-bed" d={line}/><path d={line} className={air?`flight-route ${character(p,heroId).faction}`:'walking-route'}/>{lying?<g transform={stand(bx,by)}><circle cy="-25" r="14"/><text y="-21" textAnchor="middle">{i+1}</text></g>:<><circle cx={bx} cy={by-25} r="14"/><text x={bx} y={by-21} textAnchor="middle">{i+1}</text></>}</g>;
    })}</g>}
    {regions.map(r=>{
     const [x,y]=centers[r.id],enemies=state.enemies.filter(e=>e.region===r.id);
     const stacks=creatureStacks(enemies);
     const tokens=markers.filter(m=>m.region===r.id);
     // The counters are laid out on the flat board (token-layout.ts) and then stood where that place is seen. Laying the board down
     // or lifting it draws them anew, so that they do not glide between the two views the way they glide between regions.
     return <g key={`${r.id}${lying?':lying':''}`} className="map-tokens">
      {stacks.map(stack=>{const[sx,sy]=tokenAt[`c:${r.id}:${stack.creature}:${stack.color}`]??[x,y+38];const fresh=!!arriving&&state.enemies.some(e=>e.region===r.id&&e.creature===stack.creature&&e.color===stack.color&&placedBy(e,arriving)),order=arriving?[...new Set(state.enemies.filter(e=>placedBy(e,arriving)).map(e=>e.region))].indexOf(r.id):0;const token=<MapPortraitToken key={stack.creature+stack.color} kind="creature" {...piece(sx,sy)} color={stack.color} count={stack.count} name={p.creatures.find(c=>c.id===stack.creature)!.name} label={`${stack.count} × ${p.creatures.find(c=>c.id===stack.creature)!.name} · ${colorLabel[stack.color]} · ${r.name}`} src={`/assets/tokens/plastic/${stack.creature}-${stack.color}.webp`} onClick={()=>select(r.id,stack.color==='blue'?stack.creature:undefined)} help={creatureHelp(stack,r.id)} onHelp={showTokenHelp}/>;/* A figure being laid out is set down from above, one region after another. */return fresh?<g key={`arriving:${stack.creature}${stack.color}`} className="token-arrival" style={{'--i':Math.max(0,order)} as CSSProperties}>{token}</g>:token;})}
      {tokens.map((m,i)=>{const help=questHelp(m);return <g key={m.quest.id} role="button" tabIndex={0} aria-label={`${m.label} · ${m.quest.name} · ${m.remaining} objectives · ${r.name}`} aria-describedby={`quest-help-${m.quest.id}-${r.id}`} className={`quest-map-token ${m.quest.faction} ${selectedQuest===m.quest.id?'active':''} ${arriving===m.quest.id?'arriving':''}`} transform={stand(...(tokenAt[`q:${r.id}:${m.quest.id}`]??[x+36,y-22+i*23]) as [number,number])} onPointerEnter={e=>showTokenHelp(help,e.currentTarget)} onPointerLeave={()=>showTokenHelp(null)} onFocus={e=>showTokenHelp(help,e.currentTarget)} onBlur={()=>showTokenHelp(null)} onClick={()=>{if(!plan||plan.open||!onQuest)select(r.id);if(!decision&&!plan?.open)onQuest?.(m.quest.id,r.id);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!plan||plan.open||!onQuest)select(r.id);if(!decision&&!plan?.open)onQuest?.(m.quest.id,r.id);}}}><title>{`${m.quest.name} · ${m.remaining} objectives`}</title><desc id={`quest-help-${m.quest.id}-${r.id}`}>{[help.category,help.summary,...help.details??[],help.hint].join('. ')}</desc><rect className="token-hit-area" x={-TAG.w/2-3} y={-TAG.h/2-3} width={TAG.w+6} height={TAG.h+6} rx="5"/><BoardTokenArt index={m.quest.faction==='horde'?0:1} x={-TAG.w/2} y={-TAG.h/2} width={TAG.w} height={TAG.h}/><text textAnchor="middle" y="3.5">{m.label}</text></g>;})}
     </g>;
    })}
    {/* The characters' counters stand in a layer of their own, so that a counter stays the same element when its character
        changes region: only then can it be seen walking there (MapJourney.tsx). Inside its region's group it was drawn anew in
        each region, and never moved. */}
    <g key={lying?'heroes:lying':'heroes'} className="map-tokens map-heroes">{counters.map(h=>{const r=regionById[h.location];if(!r||!centers[r.id])return null;const [x,y]=centers[r.id],people=state.heroes.filter(v=>v.location===r.id),i=people.findIndex(v=>v.id===h.id),d=character(p,h.id),cap=capacity(p,h),marked=bountyMarks(state.world).includes(h.id),[hx,hy]=tokenAt[`h:${h.id}`]??[x+(i-(people.length-1)/2)*49,y-43];return <MapPortraitToken key={h.id} tokenRef={journey?.hero===h.id?traveller:undefined} kind="hero" {...piece(hx,Math.max(board.y+40,hy))} src={SCANS.counters[h.id]??`/assets/portraits/${h.id}.webp`} bare={!!SCANS.counters[h.id]} name={d.name} label={`${d.name} · level ${h.level} · ${r.name}${marked?' · Bounty':''}`} color={d.faction} active={h.id===heroId} level={h.level} onClick={()=>{if(!plan||plan.open||!onHero)select(r.id);if(!decision&&!plan?.open)onHero?.(h.id);}} help={{region:r.id,where:`Stands in ${r.name}`,title:d.name,category:`${d.faction==='horde'?'Horde':'Alliance'} ${d.classId} · level ${h.level}`,summary:r.name,details:[`${h.health} / ${cap.health} health · ${h.energy} / ${cap.energy} energy`,`${h.gold} gold · ${h.actions} / 2 actions remaining`,...(marked?[`Bounty: the first marked character defeated in PvP pays every character of the other faction 3 XP.`]:[])],hint:'Select to control or inspect this character.'}} onHelp={showTokenHelp} bounty={marked}/>;})}</g>
    {state.overlord.region&&centers[state.overlord.region]&&<MapPortraitToken key={lying?'lying':'flat'} kind="overlord" {...piece((tokenAt.overlord??centers[state.overlord.region])[0],Math.max(board.y+44,(tokenAt.overlord??[0,centers[state.overlord.region][1]-40])[1]))} src={SCANS.tokens[state.overlord.id]??`/assets/portraits/${state.overlord.id}.webp`} bare={!!SCANS.tokens[state.overlord.id]} name={boss.name} label={`Overlord · ${boss.name} · ${regionById[state.overlord.region].name}`} onClick={()=>select(state.overlord.region)} help={{region:state.overlord.region,where:`Stands in ${regionById[state.overlord.region].name}`,title:boss.name,category:'Overlord · campaign objective',summary:`Defeat the Overlord in ${regionById[state.overlord.region].name}.`,details:[`Threat ${bossStats.threat}+ · ${bossStats.attack} attack · ${bossStats.health} health`,bossRuleText(boss.combat)],hint:'Select this region to plan your party’s final challenge.'}} onHelp={showTokenHelp}/>}
    {(state.world??[]).filter(w=>!w.cleared).flatMap(w=>{const e=p.events.find(e=>e.id===w.id)!;return(e.boss?[e.boss.region]:e.script==='plague'?w.tokens:[]).map(id=>{const [x,y]=centers[id],help:TokenHelp={region:id,where:`In ${regionById[id].name}`,title:e.name,category:e.boss?'World encounter':'Plague token',summary:eventText(e),...(e.boss?{details:[`${bossToken(e.id).name}: threat ${e.boss.stats.threat}+ · ${e.boss.stats.attack} attack · ${e.boss.stats.health} health`]}:{}),hint:'Select to inspect this region.'};return <g className="world-map-marker" key={`${w.id}-${id}`} transform={stand(...(tokenAt[`w:${id}:${w.id}`]??[x-31,y+19]) as [number,number])} role="button" tabIndex={0} aria-label={`${e.name} · ${regionById[id].name}`} aria-describedby={`event-help-${w.id}-${id}`} onPointerEnter={ev=>showTokenHelp(help,ev.currentTarget)} onPointerLeave={()=>showTokenHelp(null)} onFocus={ev=>showTokenHelp(help,ev.currentTarget)} onBlur={()=>showTokenHelp(null)} onClick={()=>select(id)} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(id);}}}><title>{e.name}</title><desc id={`event-help-${w.id}-${id}`}>{[help.summary,...help.details??[]].join(' ')}</desc>{e.boss?(()=>{const token=bossToken(e.id),clip=`boss-clip-${w.id}`;return <g className="boss-token-body" data-boss-token={e.id}>
      <defs><clipPath id={clip}><circle r="21.5"/></clipPath></defs>
      <circle className="boss-token-pulse" r="27"/><circle className="encounter-token-halo boss" r="25"/>
      {token.figure?<image className="encounter-token-art" href={token.src} x="-22" y="-22" width="44" height="44" clipPath={`url(#${clip})`} preserveAspectRatio="xMidYMid slice"/>:<image className="encounter-token-art" href={token.src} x="-24" y="-24" width="48" height="48"/>}
      <circle className="boss-token-ring" r="22.5"/>
      <path className="boss-token-crown" d="M-9-22-9-31-4.5-27 0-34 4.5-27 9-31 9-22Z"/>
      <text className="boss-token-name" y="40" textAnchor="middle">{token.name}</text>
     </g>;})():<g className="plague-token-body" data-plague-token={id}>
      <defs><clipPath id={`plague-clip-${id}`}><circle r="13.5"/></clipPath></defs>
      <circle className="encounter-token-halo plague" r="16"/><image className="encounter-token-art" href="/assets/event-art/plague.webp" x="-14" y="-14" width="28" height="28" clipPath={`url(#plague-clip-${id})`} preserveAspectRatio="xMidYMid slice"/><circle className="plague-token-ring" r="14.5"/>
      {/* The painting says where the plague is; the skull says what it is at the size of a token. */}
      <path className="plague-token-skull" d="M0-8.5a6.6 6.6 0 0 0-6.6 6.6c0 2.3 1.1 4 2.6 5.1v2.6h8v-2.6c1.5-1.1 2.6-2.8 2.6-5.1A6.6 6.6 0 0 0 0-8.5Zm-2.7 5.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4Zm5.4 0a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4ZM0 .9l1 2.1h-2Z" fillRule="evenodd"/>
     </g>}</g>;});})}
    {/* A War's tokens: crossed swords in each of its two regions, for as long as the War is fought. */}
    {state.wars.flatMap(w=>{const e=p.events.find(e=>e.id===w.id);if(!e)return [];const stands=(id:string)=>state.heroes.filter(h=>h.location===id).map(h=>`${character(p,h.id).name.split(' ')[0]} (${factionName(character(p,h.id).faction)})`).join(', ')||'nobody';
     return w.regions.map(id=>{if(!centers[id])return null;const [x,y]=centers[id],other=w.regions.find(v=>v!==id)??id,help:TokenHelp={region:id,where:`In ${regionById[id].name}`,title:e.name,category:'War · hold both regions',summary:eventText(e),details:[`${regionById[id].name}: ${stands(id)}`,`${regionById[other].name}: ${stands(other)}`],hint:`The other War token lies in ${regionById[other].name}.`};
      return <g className="world-map-marker war-map-token" key={`${w.id}-${id}`} data-war-token={`${w.id}:${id}`} transform={stand(...(tokenAt[`w:${id}:${w.id}`]??[x+34,y+24]) as [number,number])} role="button" tabIndex={0} aria-label={`${e.name} · War token · ${regionById[id].name}`} aria-describedby={`war-help-${w.id}-${id}`} onPointerEnter={ev=>{setWarShown(w.id);showTokenHelp(help,ev.currentTarget);}} onPointerLeave={()=>{setWarShown(undefined);showTokenHelp(null);}} onFocus={ev=>{setWarShown(w.id);showTokenHelp(help,ev.currentTarget);}} onBlur={()=>{setWarShown(undefined);showTokenHelp(null);}} onClick={()=>select(id)} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(id);}}}><title>{`${e.name} · War token`}</title><desc id={`war-help-${w.id}-${id}`}>{[help.summary,...help.details??[],help.hint].join(' ')}</desc><circle className="encounter-token-halo war" r="19"/><image className="encounter-token-art" href="/assets/tokens/war.webp" x="-20" y="-20" width="40" height="40"/></g>;});})}
    {kazzakByElimination(state.kazzak?.filter(t=>!t.revealed)??[]).map(t=>{const looked=state.kazzak?.find(v=>v.region===t.region)?.real!==undefined;const[x,y]=centers[t.region],help:TokenHelp={region:t.region,where:`In ${regionById[t.region].name}`,title:'Kazzak clue',category:'Hidden Overlord token',summary:t.real===undefined?'One of the five clues hides the real Kazzak. This clue has not been revealed to your faction.':t.real?looked?'Your faction knows the real Kazzak is here.':'Every other clue is known to your faction as a decoy: the real Kazzak must be here.':'Your faction knows this clue is a decoy.',hint:t.real===undefined?'A character standing here can look at it at any time, at no cost. Opposing faction knowledge stays hidden.':'Select this region to plan your search. Opposing faction knowledge stays hidden.'};return <g className="world-map-marker" key={t.region} transform={stand(x,y,-31,19)} role="button" tabIndex={0} aria-label={`Kazzak clue · ${regionById[t.region].name}`} aria-describedby={`clue-help-${t.region}`} onPointerEnter={ev=>showTokenHelp(help,ev.currentTarget)} onPointerLeave={()=>showTokenHelp(null)} onFocus={ev=>showTokenHelp(help,ev.currentTarget)} onBlur={()=>showTokenHelp(null)} onClick={()=>select(t.region)} onKeyDown={ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(t.region);}}}><title>Kazzak clue</title><desc id={`clue-help-${t.region}`}>{help.summary}</desc><circle r="14" fill="#482328" stroke="#cf9569" strokeWidth="2"/><text textAnchor="middle" y="5" fontSize="18">{t.real===undefined?'?':t.real?'!':'×'}</text></g>;})}
    {decision&&<g className="map-decision-pieces" pointerEvents="none">
     {decision.sources?.map(v=>{const at=tokenAt[`c:${v.region}:${v.creature}:blue`];return at?<circle key={v.key} className={v.key===source?.key?'held':source?'idle':''} transform={stand(at[0],at[1])} r="25"/>:null;})}
     {decision.piece&&tokenAt[decision.piece.token]&&<circle className="held" transform={stand(tokenAt[decision.piece.token][0],tokenAt[decision.piece.token][1])} r={decision.piece.token==='overlord'?34:29}/>}
     {chosen&&centers[chosen.region]&&<g className="decision-landing" transform={stand(centers[chosen.region][0],centers[chosen.region][1],0,24)}><circle r="14"/><path d="M-6 0 L-1.5 4.5 L6.5 -5"/></g>}
    </g>}
    {callout&&!lit&&(()=>{
     // A journal reference stays readable at overview scale. Place it outside the region, clear of its own counters.
     const shape=geo.byId[callout.region],edge=Math.max(...shape.points.map(point=>point[1])),above=edge>board.y+board.height-75;
     const y=above?Math.min(...shape.points.map(point=>point[1]))-31:edge+31;
     return <g className="tracked-quest" key={callout.quest.id} transform={stand(shape.center[0],y)} pointerEvents="none" aria-hidden="true">
      <path d="M-42 -18 H-10 L0 -31 L10 -18 H42 L47 0 L42 18 H-42 L-47 0 Z" transform={above?'rotate(180)':undefined}/>
      <text textAnchor="middle" y="8">{callout.label}</text>
     </g>;
    })()}
    {lit&&centers[lit]&&!(plan?.open&&move&&lit===selected)&&<g className="map-pointed-pieces" pointerEvents="none">
     {Object.entries(tokenAt).filter(([key])=>key.startsWith(`c:${lit}:`)).map(([key,[x,y]])=><circle key={key} transform={stand(x,y)} r="22"/>)}
     {/* The region's name on a plate over its upper edge, where no counter covers it. */}
     {(()=>{const shape=geo.byId[lit],ys=shape.points.map(v=>v[1]),name=regionById[lit].name,w=name.length*7.4+22,under=!!tokenHelp&&!tokenHelp.below;return <g className="pointed-name" transform={stand(shape.center[0],under?Math.min(board.y+board.height-8,Math.max(...ys)+27):Math.max(board.y+26,Math.min(...ys)-6))}><rect x={-w/2} y="-21" width={w} height="22" rx="4"/><text textAnchor="middle" y="-5">{name}</text></g>;})()}
    </g>}
    <g className="map-cartouche" transform={stand(1080,965)} pointerEvents="none"><text textAnchor="middle">LORDAERON</text><text textAnchor="middle" y="21" className="cartouche-small">THE WAR TABLE · 2005</text></g>
   </svg>
   {!focused&&<ExperienceTrack state={state}/>}
   {plan?.open&&move&&!tokenHelp&&<RoutePin key={selected} region={destination} forced={forced}/>}
   {!focused&&(journey&&step?<span className="world-view-label journey-label">
    {character(p,journey.hero).name.split(' ')[0]} · {flight(journey.steps[step-1],journey.steps[step])?'Flight':journey.power?card(p,journey.power).name:'Travel'} {step}/{journey.steps.length-1}
    <span>{regionById[journey.steps[step-1]].name} → {regionById[journey.steps[step]].name}</span>
   </span>:tracked?<span role="status" className="world-view-label quest-label">
    {tracked.label} · {regionById[tracked.region].name}
    <span>{course.length?`Next stop · ${regionById[course[0].at(-1)!].name}`:move?`${move.path.length} ${move.path.length===1?'step':'steps'} · 1 action`:tracked.region===me.location?'Your hero is here':'No route this action'}</span>
   </span>:!plan?.open&&<span className="world-view-label">LIVE BOARD <span>{plan&&moves.length?'Select a region to travel':'Fullscreen to interact'}</span></span>)}
   {focused&&!showDetails&&<span className="map-gesture-hint"><span className="pointer-hint">SCROLL / DRAG · PAN &nbsp; SHIFT · HORIZONTAL &nbsp; CTRL + SCROLL · ZOOM</span><span className="touch-hint">DRAG · PAN &nbsp; PINCH · ZOOM &nbsp; TAP · SELECT</span></span>}
   {tokenHelp&&!dragging&&<div ref={tooltip} className={`map-token-tooltip ${tokenHelp.below?'below':'above'} ${tokenHelp.brief?'brief':''}`} role="tooltip" style={{left:tokenHelp.x,top:tokenHelp.y}}><small>{tokenHelp.category}</small><strong>{tokenHelp.title}</strong>{tokenHelp.where&&<b className="token-where"><Icon name="pin" size={13}/>{tokenHelp.where}</b>}<p>{tokenHelp.summary}</p>{!!tokenHelp.details?.length&&<ul>{tokenHelp.details.filter(Boolean).map((detail,i)=><li key={i}>{detail}</li>)}</ul>}{tokenHelp.hint&&<em>{tokenHelp.hint}</em>}</div>}
  </div>
  {focused&&!decision&&showDetails&&<aside id="map-region-details" className="map-region-details" aria-label={`Region details: ${destination.name}`}><header><strong>{destination.name}</strong><button className="icon-button" aria-label="Close region details" onClick={()=>setShowDetails(false)}><Icon name="x" size={14}/></button></header>{outlook&&<ArrivalReport outlook={outlook}/>}{(destination.home||servicesOf(destination).length>0)&&<ul className="region-services" aria-label="What this region offers">{destination.home&&<li className={destination.home}><b>{factionName(destination.home)} starting region</b><span>The {factionName(destination.home==='horde'?'alliance':'horde')} cannot enter it.</span></li>}{servicesOf(destination).map(m=>{const help=serviceHelp(m,destination);return <li key={m.kind} className={m.kind==='graveyard'?'neutral':m.side}><ServiceIcon kind={m.kind} side={m.side} height={m.kind==='flight'?14:18}/><b>{help.title}</b><span>{help.summary}</span>{help.details?.map(d=><em key={d}>{d}</em>)}</li>;})}</ul>}<div className="destination-units" aria-label="Units in selected region">{creatureStacks(here).map(stack=>{const c=p.creatures.find(c=>c.id===stack.creature)!,stats=encounterProfile(state,here.find(e=>e.creature===stack.creature&&e.color===stack.color)!.id)!;return <span className={stack.color} key={stack.creature+stack.color}><img src={`/assets/tokens/${stack.creature}.webp`} alt=""/><b>{stack.count} × {c.name}</b><small><ThreatLevel value={stats.threat} compact/> · {stats.attack} attack · {stats.health} health</small></span>;})}{state.heroes.filter(h=>h.location===selected).map(h=><span key={h.id}><img src={`/assets/portraits/${h.id}.webp`} alt=""/><b>{character(p,h.id).name}</b><small>Level {h.level} · {h.health} health</small></span>)}{state.overlord.region===selected&&<span className="overlord"><img src={`/assets/portraits/${state.overlord.id}.webp`} alt=""/><b>{p.overlords.find(o=>o.id===state.overlord.id)!.name}</b><small><ThreatLevel value={encounterProfile(state,state.overlord.id)!.threat} compact/> · Overlord</small></span>}</div>
  {localMarkers.length>0&&<div className="destination-quests">{localMarkers.map(m=><button key={m.quest.id} className={selectedQuest===m.quest.id?'selected':''} onClick={()=>onInspectQuest?.(m.quest.id)}><span className={`quest-reference ${m.quest.faction}`}>{m.label}</span>{m.quest.name}<small>{m.remaining} objective{m.remaining === 1 ? '' : 's'}</small><Icon name="book" size={12}/></button>)}</div>}
  {!here.length&&!localMarkers.length&&<p className="region-empty">No creatures or quest objectives in this region.</p>}</aside>}
  </div>
  {!focused&&<TurnTrack state={state}/>}
  {itinerary ? <QuestRouteBar guide={itinerary}/> : <div className="map-legend">
   {plan?.open&&<QuestDestinations places={places} plan={plan}/>}
   <span className="legend-group"><span><i className="legend-border passable"/>Passable</span><span><i className="legend-border impassable"/>Impassable</span><span><i className="legend-reachable"/>Range 1–2</span><span><i className="creature-dot blue"/>Stop movement</span></span>
   {/* The printed board's key: whose each town, flight path and quest token is. */}
   <span className="legend-group legend-key" role="group" aria-label="Key: towns, flight paths, quests and graveyards">
    {(['horde','alliance'] as const).map(f=><span key={f} className={`legend-faction ${f}`} role="group" aria-label={`${factionName(f)} marks`}><b>{factionName(f)}</b><span title={serviceRule({kind:'town',side:f},regions,destination).summary}><ServiceIcon kind="town" side={f}/>town</span><span title={serviceRule({kind:'flight',side:f},regions,destination).summary}><ServiceIcon kind="flight" side={f} height={12}/>flight path</span><span className="legend-quests"><i className={`legend-token ${f}`}/>quest</span></span>)}
    <span className="legend-faction both" role="group" aria-label="Marks of both factions" title="A town and a flight path that both factions use."><b>Both</b><ServiceIcon kind="town" side="both"/><ServiceIcon kind="flight" side="both" height={12}/></span>
    <span title={serviceRule({kind:'graveyard'},regions,destination).summary}><ServiceIcon kind="graveyard" height={14}/>Graveyard</span>
   </span>
  </div>}
  {decision&&<MapDecisionBar decision={decision} source={source} target={chosen} overlord={state.overlord.id} arrival={chosen&&chosen.region!==origin?[...stands(chosen.region).map(line=>line.split(' · ').slice(0,2).join(' · ')),...state.heroes.filter(h=>h.location===chosen.region&&!(decision.piece?.token===`h:${h.id}`)).map(h=>character(p,h.id).name.split(' ')[0])]:[]} onSource={key=>setPick({key:decision.key,source:key})} onClear={()=>setPick({key:decision.key,source:''})} onSend={c=>{setPick({});onDecide?.(c);}}/>}
  {focused&&!decision&&<>
  <div className="campaign-destination"><div><span className="eyebrow">{destination.zone}</span><h3>{destination.name}</h3><p className="region-places">{destination.home&&<span className={`place-chip ${destination.home}`}>{factionName(destination.home)} starting region</span>}{servicesOf(destination).map(m=><span key={m.kind} className={`place-chip ${m.kind==='graveyard'?'neutral':m.side}`}><ServiceIcon kind={m.kind} side={m.side} height={m.kind==='flight'?11:14}/>{serviceName(m)}</span>)}{arrival.length?arrival.map(line=><span key={line} className={`stands-chip ${line.split(' · ')[1]}`}><i className={`creature-dot ${line.split(' · ')[1]}`}/>{line}</span>):<span className="stands-chip nothing">No creatures stand here</span>}</p></div><div className="destination-controls">
   <button className="quiet-button region-details-toggle" aria-expanded={showDetails} aria-controls="map-region-details" onClick={()=>setShowDetails(v=>!v)}><Icon name={showDetails?'x':'help'} size={14}/>{showDetails?'Close details':'Region details'}<small>{outlook?<em className="arrival-risk" data-risk={outlook.fights.length===1?outlook.fights[0].solo:undefined}>{travelRiskLabel(outlook)}</em>:<>{here.length} creatures · {localMarkers.length} quests</>}</small></button>
   {destinations.length>1&&<select aria-label="Travel route" value={Math.min(routeIndex,destinations.length-1)} onChange={e=>setRouteIndex(Number(e.target.value))}>{destinations.map((m,i)=><option value={i} key={i}>{m.power?card(p,m.power).name:'Travel'}: {m.path.map(id=>regionById[id].name).join(' → ')}</option>)}</select>}
   {distant ? <button className="gold-button" onClick={()=>{setShowDetails(false);guide?.plan?.();}}>
    Plan first move <small>{regionById[distant.first.path.at(-1)!].name}</small><Icon name="walk"/>
   </button> : <button className="gold-button" disabled={!move} onClick={()=>move&&onMove(move)}>Travel here <small>{move?`${move.path.length} ${move.path.length===1?"region":"regions"} · 1 action${energy ? ` · ${energy} energy` : ''}`:"Unavailable"}</small><Icon name={move?.path.some((id,i)=>flight(allRoute[i],id))?'wind':'walk'}/></button>}
  </div></div>
  <div className="map-travel-detail" aria-live="polite">{move?<><span className="route-origin">{regionById[me.location].name}</span>{move.path.map((id,i)=><span key={i}><Icon name={flight(allRoute[i],id)?'wind':'right'} size={12}/><b>{i+1}</b>{regionById[id].name}</span>)}{move.power&&<em>{card(p,move.power).name}</em>}{forced&&<em className="route-warning">Challenge next</em>}<strong className={`route-arrival ${forced?'forced':arrival.length?'':'nothing'}`}>{arrival.length?`In ${destination.name}: ${arrival.map(line=>line.split(' · ').slice(0,2).join(' · ')).join(', ')}`:`Nothing to fight in ${destination.name}`}</strong></>:<span>{distant ? `Est. ${distant.later.length+1} travel actions · Review each move before travelling.` : blockedReason}</span>}</div>
  </>}
 </section>;
 return focused&&typeof document!=='undefined'?createPortal(<dialog ref={fullscreen} className="campaign-app map-fullscreen-dialog" aria-label="Interact with map" aria-modal="true" onCancel={e=>{e.preventDefault();onToggleFocus();}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onToggleFocus();}}}>{map}</dialog>,document.body):map;
}
