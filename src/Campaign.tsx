import { GameIcon } from './campaign/GameIcon';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BASE_PACK as p, DEFAULT_SETUP } from './data/base';
import { card, character, contentFor, faction, listed } from './rules/common';
import { apply, createGame } from './rules/game';
import { legalActions } from './rules/legal';
import { importSession, MAX_SESSION_SIZE, newSession } from './rules/session';
import { view } from './rules/view';
import type { Command, Setup } from './rules/model';
import { type Difficulty } from './ai/planner';
import { PlannerClient } from './ai/client';
import { botOwns, decisionOwners } from './multiplayer/ownership';
import { invitedRoom, multiplayerPage, savedToken, useOnline, type OnlineEvents } from './multiplayer/useOnline';
import { sameCommand } from './multiplayer/online';
import { ConnectionNotice, JoinRoom, Lobby, modeTitle, OnlineSetup, ProposalAsk, ProposalWait, RoomPanel } from './campaign/OnlinePlay';
import { Icon, Modal } from './components';
import { TownEditor, EquipmentEditor, TradeEditor } from './campaign/Interactions';
import { GameCard, HeroPortrait, factionLabel, phaseLabel } from './campaign/parts';
import { FactionCrest } from './campaign/Art';
import Tabletop, { type TablePanel } from './campaign/Tabletop';
import BaseCatalog from './campaign/BaseCatalog';
import Chronicle from './campaign/Chronicle';
import RulesGuide from './campaign/RulesGuide';
import ClassDeck from './campaign/ClassDeck';
import WorldDecision, { decisionTitle } from './campaign/WorldDecision';
import { mapDecision } from './campaign/map-decision';
import { tradeDesk } from './campaign/trade';
import RestEditor from './campaign/RestEditor';
import SaveManager from './campaign/SaveManager';
import BuildStamp from './campaign/BuildStamp';
import { TopNavigation, useTableStyle, type TableStyle } from './campaign/TableStyle';
import { audio, SoundControls, SoundToggle, useCombatAudio, useGameAudio } from './campaign/audio';
import { warNews } from './campaign/war-news';
import Stage, { ActionNotice } from './campaign/CampaignStage';
import { actionBeat, actionCue, beats, loadPace, paceFactor, PACES, savePace, setupBeats, thinking, type Beat, type Pace } from './campaign/stage';
import { continueMs, diceSettleMs, readMs, WALK_STEP_MS } from './campaign/table-time';
import PartyPlan from './campaign/PartyPlan';
import { agreedTactics, loadPartyPlan, ORDER_WORDS, savePartyPlan } from './campaign/party-plan';
import { partyOrders, type EnergyUse, type OrderMode, type Stance } from './ai/orders';
import type { Counsel } from './ai/council';
import { hintCandidates, hintLabel, type Hint } from './campaign/hints';
import CampaignSetup from './campaign/CampaignSetup';
import { useMotionPreference, useSystemMotion, setReducedMotion } from './campaign/useReducedMotion';
import { Welcome } from './campaign/Welcome';
import QuestActivity from './campaign/QuestReveal';
import CampaignSummary from './campaign/CampaignSummary';
import { UNDO_DEPTH, undoable, undoName } from './campaign/undo';
import CharacterSheet, { CardRules, startingHero } from './campaign/CharacterSheet';
import { AUTO_CONTINUE_MS, AUTO_WOUND_MS, bookkeepingStep, combatCandidates, COMBAT_STEP_MS, DICE_SETTLE_MS, rollSignature, thrownDice, useCombatPresentation } from './campaign/combat-flow';
import ChallengeDialog from './campaign/ChallengeDialog';
import ChallengeInvite from './campaign/ChallengeInvite';
import { invitedPlayers, inviteKey, jointChallenges, type Challenge } from './campaign/invitations';
import { useTooltips } from './campaign/tooltips';
import { BOT_PATIENCE_MS, BOT_PAUSE_MS, botCombatDelay, botsDecide, loadAuto, playerClaims, playerDecides, playerToAct, saveAuto, turnKey, UNDO_GRACE_MS } from './campaign/bot-turns';
import { loadBots, loadCampaign, readFiles } from './campaign/saves';
import { useAutosave } from './campaign/useAutosave';
// A part of the game that the server no longer has (the page is older than the last update) makes the page reload (main.tsx), and
// its import then resolves to nothing: the table waits for the reload instead of failing with "reading 'default'".
const part=<T,>(load:()=>Promise<T>)=>()=>load().then(found=>found??new Promise<T>(()=>{}));
const CampaignCombat=lazy(part(()=>import('./campaign/Combat')));
const DesignGallery=lazy(part(()=>import('./campaign/DesignGallery')));
const LEGACY_SAVE='lordaeron-base-save-v6',AUTO_CONTINUE='lordaeron-base-auto-continue';
function legacy(){try{return localStorage.getItem(LEGACY_SAVE)??localStorage.getItem('lordaeron-base-save-v4')??localStorage.getItem('lordaeron-base-save-v3');}catch{return null;}}
function downloadSession(raw:string,name:string){const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
type Panel=TablePanel|'new'|'settings'|null;
function MotionSetting() {
 const system = useSystemMotion();
 const preference = useMotionPreference();
 return <label className="setting-row motion-setting">
  <input type="checkbox" checked={system || preference} disabled={system} onChange={event => setReducedMotion(event.currentTarget.checked)} />
  <span>Reduce motion<small>{system ? 'Enabled by your system settings.' : 'Use still scenes and shorter effects for travel and combat.'}</small></span>
 </label>;
}
export default function Campaign(){
 const tableStyle=useTableStyle();
 const[legacySave]=useState(legacy),[initialFiles]=useState(readFiles);
 const[game,setGame]=useState(()=>loadCampaign(initialFiles)),[page,setPage]=useState('board'),[panel,setPanel]=useState<Panel>(()=>game.needsSetup&&(game.unreadableSave||legacySave)&&!invitedRoom()?'new':null),[heroId,setHeroId]=useState(DEFAULT_SETUP.roster[0]),[selected,setSelected]=useState('brill'),[toast,setToast]=useState(()=>{try{return legacySave&&!initialFiles?.active?"Equipment and combat rules have been updated. Your previous game is preserved; download a copy in Settings.":'';}catch{return '';}}),[detailCard,setDetailCard]=useState(p.cards[0].id);
 const[importBusy,setImportBusy]=useState(false);
 const[localBots,setBots]=useState<string[]>(()=>loadBots(game.session.setup.roster,initialFiles?.bots??null)),[autoChoice,setAuto]=useState(loadAuto),[difficulty,setDifficulty]=useState<Difficulty>('balanced'),[botReason,setBotReason]=useState('');
 const[quickHero,setQuickHero]=useState(DEFAULT_SETUP.roster[0]);
 const[training,setTraining]=useState<string[]>([]),[exportJSON,setExportJSON]=useState(''),[codexHero,setCodexHero]=useState(DEFAULT_SETUP.roster[0]),[mapFocus,setMapFocus]=useState(false),[detailOpen,setDetailOpen]=useState(false),[summaryHidden,setSummaryHidden]=useState(false),[undoStack,setUndoStack]=useState<{game:ReturnType<typeof loadCampaign>;command:Command}[]>([]);
 const[combatOpen,setCombatOpen]=useState(false),[resolveChoice,setCombatResolve]=useState(true),[settledRoll,setSettledRoll]=useState(''),[throwInfo,setThrow]=useState<{at?:unknown;dice:number[];count:number}>({dice:[],count:0});
 const[autoContinue,setAutoContinue]=useState(()=>{try{return localStorage.getItem(AUTO_CONTINUE)!=='false';}catch{return true;}});
 useEffect(()=>{try{localStorage.setItem(AUTO_CONTINUE,String(autoContinue));}catch{/* The preference only lasts this session. */}},[autoContinue]);
 const[questSession,setQuestSession]=useState(0),[revealSetup,setRevealSetup]=useState(false),[questOpen,setQuestOpen]=useState(false),[workspaceOpen,setWorkspaceOpen]=useState(false);
 const file=useRef<HTMLInputElement>(null),importRequest=useRef(0),current=useRef(game),pageNow=useRef(page);current.current=game;pageNow.current=page;
 // An online table (multiplayer/online.ts). The server keeps the campaign as its list of commands and sends each one on in order;
 // this browser replays them, shows the table from its own seats, and sends its own decisions instead of applying them. The bots
 // are played by one browser, the driver's (the host's while he is there), with everything the local game uses for them.
 const netEvents=useRef<OnlineEvents>({sync(){},command(){},reject(){},declined(){},ask(){},think(){},plan(){},lost(){}}),net=useOnline(netEvents);
 const[onlineGame,setOnlineGame]=useState(false),onlineNow=useRef(false),[playMode,setPlayMode]=useState<'local'|'online'>('local'),[joinCode,setJoinCode]=useState(invitedRoom),[lobbyHidden,setLobbyHidden]=useState(false);
 useEffect(()=>{
  const url=new URL(location.href);
  if(url.searchParams.get('online')!=='1'||invitedRoom())return;
  const remote=multiplayerPage();
  if(remote){location.replace(remote);return;}
  setPlayMode('online');setPanel('new');
  url.searchParams.delete('online');
  try{history.replaceState(history.state,'',url);}catch{/* The address bar can be read only. */}
 },[]);
 const saves=useAutosave(initialFiles,game,localBots,onlineGame);
 const saveUnavailable=saves.unavailable||saves.conflict;
 useEffect(()=>{
  if(saves.conflict&&!onlineGame){
   importRequest.current++;setImportBusy(false);
   setToast('Autosave paused. Another tab changed the saved game. Open Settings to review.');
  }
 },[saves.conflict,onlineGame]);
 const room=onlineGame?net.room:undefined,lobby=net.room&&!net.room.started?net.room:undefined,myName=(id?:string)=>net.room?.members.find(m=>m.id===id)?.name??'A player';
 const roomBots=useMemo(()=>room?.bots??[],[room?.bots.join()]),seatList=room?.members.find(m=>m.id===net.me)?.seats.join()??'',mySeats=useMemo(()=>seatList?seatList.split(','):[],[seatList]);
 const bots=room?roomBots:localBots,driving=!room||room.driver===net.me,drivingNow=useRef(driving);drivingNow.current=driving;
 // At an online table the bots always play by themselves: nobody else could set them going.
 const auto=room?true:autoChoice,combatResolve=room?true:resolveChoice;
 // What this browser has sent and the server has not yet answered, and the request that waits for another player.
 const inflight=useRef<{index:number;at:number;command:Command;note?:unknown;tries:number}|undefined>(undefined),outbox=useRef<{command:Command;note?:unknown}[]>([]),burst=useRef(false),proposal=room?net.proposal:undefined,proposalNow=useRef(proposal);proposalNow.current=proposal;
 const currentBots=useRef(bots);currentBots.current=bots;
 const planner=useRef<PlannerClient|null>(null),botRequest=useRef<symbol|null>(null);
 useEffect(()=>()=>{planner.current?.dispose();planner.current=null;botRequest.current=null;},[bots,difficulty,panel,detailOpen,workspaceOpen,questOpen,mapFocus,page,importBusy,auto,combatResolve]);
 useEffect(()=>{if(botRequest.current){planner.current?.dispose();planner.current=null;botRequest.current=null;}},[game.state]);
 const controlled=game.state.heroes.filter(h=>room?mySeats.includes(h.id)&&!bots.includes(h.id):!bots.includes(h.id)).map(h=>h.id),controlledNow=useRef(controlled);controlledNow.current=controlled;
 const state=useMemo(()=>view(game.state,controlled),[game.state,bots,mySeats]),allLegal=useMemo(()=>legalActions(p,game.state),[game.state]);
 useTooltips();
 // The combat window is a part of the game fetched on its own. It is fetched soon after the page opens, not when the first fight
 // begins: a page that has it keeps it, whatever the server is updated to meanwhile.
 useEffect(()=>{if(import.meta.env?.MODE==='test')return;const t=setTimeout(()=>{void import('./campaign/Combat').catch(()=>{});},2000);return()=>clearTimeout(t);},[]);
 // The table's pace: each thing that happens is shown by itself before the next (campaign/stage.ts). The bots and the dialogs wait for it.
 const[pace,setPace]=useState<Pace>(loadPace),[queue,setQueue]=useState<Beat[]>([]),staged=queue.length>0&&page==='board';
 const[notice,setNotice]=useState<Beat>();
 useEffect(()=>{savePace(pace);if(pace==='off'){setQueue([]);setWalk(undefined);}},[pace]);
 useEffect(()=>{if(staged||panel||detailOpen||workspaceOpen||page!=='board'||pace==='off')setNotice(undefined);},[staged,panel,detailOpen,workspaceOpen,page,pace]);
 // Fast AI only changes presentation. Never speed through a fight involving a player.
 const [fastAI,setFastAI]=useState(false);
 const quickPace=pace==='normal'||pace==='brisk';
 const canFastForward=!room&&quickPace&&auto&&bots.length>0;
 const fastBots=canFastForward&&fastAI;
 const fastFight=fastBots&&combatResolve&&state.battle?.participants.every(id=>bots.includes(id))
  &&allLegal.every(c=>botOwns(p,state,c,bots));
 const tempo=fastFight ? .42 : pace==='off'?1:Math.max(0.6,paceFactor(pace));
 // With a pace chosen the table takes the time a real table takes (campaign/table-time.ts): a bot looks at the board before it
 // moves, a figure is walked region by region, the dice land one after another. `live` is off with the pace "Off".
 const live=pace!=='off';
 const presentation=useCombatPresentation(state,live?tempo:0,game.session.setup);
 // Between one bot's move and the next bot's look at the board; with the pace off, the half second it always was.

 const botPause=fastBots?90:live?(quickPace?240:BOT_PAUSE_MS)*tempo:550;
 const[walk,setWalk]=useState<{hero:string;steps:string[];at:number;power?:string}>();
 useEffect(()=>{if(!walk)return;const t=setTimeout(()=>setWalk(v=>v!==walk?v:walk.at>=walk.steps.length-1?undefined:{...walk,at:walk.at+1}),walk.at?WALK_STEP_MS*tempo:60);return()=>clearTimeout(t);},[walk,tempo]);
 const standing=useMemo(()=>walk?{[walk.hero]:walk.steps[walk.at]}:undefined,[walk]);
 useGameAudio(p,game.needsSetup?undefined:state,pace!=='off');
 useCombatAudio(p,game.needsSetup?undefined:state,presentation);
 const lastView=useRef<typeof state|undefined>(undefined);
 useEffect(()=>{const news=game.needsSetup?undefined:warNews(p,lastView.current,state);lastView.current=game.needsSetup?undefined:state;if(news)setToast(news);},[state,game.needsSetup]);
 const legal=allLegal.filter(c=>decisionOwners(p,state,c).some(id=>controlled.includes(id)));
 // Everyone at the table who is not a bot. At an online table that is more than this player: the bots wait for all of them.
 const humans=room?state.heroes.filter(v=>!bots.includes(v.id)).map(v=>v.id):controlled,humanLegal=room?allLegal.filter(c=>decisionOwners(p,state,c).some(id=>humans.includes(id))):legal;
 const h=state.heroes.find(h=>h.id===heroId)??state.heroes[0];
 // A bot's invitation to its challenge, waiting for the player's answer, and the characters who declined this faction turn.
 const[invitation,setInvitation]=useState<{command:Challenge;reason:string;source:typeof game.state}>(),declined=useRef(new Set<string>());
 // What the bots and the player agreed for this turn (ai/orders.ts): asked before each of the player's faction turns, kept until changed.
 const[partyPlan,setPartyPlan]=useState(loadPartyPlan),[councilFor,setCouncilFor]=useState(''),[counselled,setCounselled]=useState(''),[counsel,setCounsel]=useState<Counsel[]>(),[look,setLook]=useState<{region:string;hero:string}>();
 // On this device the plan is kept for the next visit. An online table's plan is the table's: only the choice to be asked stays here.
 useEffect(()=>{savePartyPlan(onlineGame?{...loadPartyPlan(),ask:partyPlan.ask}:partyPlan);},[partyPlan,onlineGame]);
 const planNow=useRef(partyPlan),planWire=useRef('');planNow.current=partyPlan;
 // What the party agreed: who goes with whom, and for each ally the objective named for it and how it is to fight (campaign/party-plan.ts).
 const planTurn=turnKey(game.state);
 const orders=useMemo(()=>partyOrders(p,game.session.setup.roster.map(id=>({id})),bots,partyPlan.modes,agreedTactics(partyPlan,planTurn)),[game.session.setup.roster,bots,partyPlan.modes,partyPlan.tactics,partyPlan.targets,planTurn]),currentOrders=useRef(orders);currentOrders.current=orders;
 // The bots beside the player in the faction whose turn it is.
 const allies=game.needsSetup?[]:state.heroes.filter(v=>orders[v.id]&&faction(p,v.id)===state.faction);
 // The council is open for one faction turn: when the turn or its phase moves on, it is closed with it.
 const council=allies.length>0&&state.phase==='actions'&&councilFor===turnKey(state),setCouncil=(on:boolean)=>setCouncilFor(on?turnKey(state):'');
 // Online the table does not stop for one player's open window: the bots play on, and wait only for an answer that is owed.
 const browsing=!!panel||detailOpen||workspaceOpen||questOpen||mapFocus||page!=='board',entering=!onlineGame&&net.status!=='idle';
 const busyElsewhere=importBusy||!room&&(browsing||saves.conflict)||!!invitation||council||!!proposal||entering||!!room&&net.status!=='open',busy=useRef(busyElsewhere);busy.current=busyElsewhere;
 const automationPaused=busyElsewhere||staged;
 // The bots play on their own (campaign/bot-turns.ts). In his own faction's turn the player's characters act first, unless he
 // lets his allies go ahead; and while a decision dialog is open for a choice of his own, the bots wait behind it.
 const[ahead,setAhead]=useState(''),holding=playerToAct(p,state,humanLegal,humans)&&ahead!==turnKey(state),contested=playerDecides(state,humanLegal),holdingNow=useRef(holding);holdingNow.current=holding;
 // The party plan can call for a move while the player still has actions: a leader sets off, a follower catches up. An ally going
 // its own way is asked too once the player has made his first move: one that can win nothing alone goes with him (ai/strategy.ts).
 const early=holding&&(allies.some(v=>orders[v.id].mode!=='alone')||allies.length>0&&state.heroes.some(v=>humans.includes(v.id)&&faction(p,v.id)===state.faction&&v.actions<2));
 // Run AI from the table means now: the bots go ahead in this turn. Switched on in Settings, they keep to the player's turn.
 // "Allies first": the bots of the faction on turn act before its players this turn. Online any player of that faction may say
 // so, as the host may: the browser that plays the bots is told.
 const goAhead=()=>{setAhead(turnKey(state));if(room&&!driving)net.send({t:'signal',kind:'ahead',index:game.session.commands.length});};
 const playBots=(on:boolean,now=on)=>{if(room){setToast('At an online table the AI characters always play on their own.');if(now)goAhead();return;}setAuto(on);saveAuto(on);if(now)setAhead(turnKey(state));},toggleBots=()=>playBots(!auto);
 const can=(type:Command['type'])=>legal.some(c=>c.type===type&&(!('hero'in c)||c.hero===h.id));
 // Whom the selected character can trade with now, and if not yet, why (campaign/trade.ts).
 const desk=tradeDesk(p,state,h.id,controlled);
 const nextPhase=game.needsSetup?undefined:legal.find(c=>c.type==='endActions'||c.type==='endManagement');
 const availableBotMoves=state.phase==='combat'?combatCandidates(p,state,allLegal,bots,{resolve:true,campaignAuto:auto,difficulty}):allLegal.filter(c=>botOwns(p,game.state,c,bots));
 const botReady=availableBotMoves.length>0;
 // What the bots may do on the table: their own moves, and challenges that ask a player's character along.
 const tableMoves=(s:typeof game.state,legalNow:Command[])=>[
  ...legalNow.filter(c=>botOwns(p,s,c,currentBots.current)),
  ...jointChallenges(s,legalNow,currentBots.current,declined.current).filter(c=>!room||invitedPlayers(c,currentBots.current).every(id=>room.members.some(m=>m.online&&m.seats.includes(id)))),
 ];
 const afterHumanResponse=state.phase==='combat'?combatCandidates(p,state,allLegal,bots,{resolve:true,campaignAuto:auto,difficulty,humanResponsePassed:true}):[];
 const botResponsePending=!availableBotMoves.length&&afterHumanResponse.length>0;
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),8000);return()=>clearTimeout(t);},[toast]);
 useEffect(()=>{const next=state.heroes.find(h=>faction(p,h.id)===state.faction&&controlled.includes(h.id))??state.heroes.find(h=>faction(p,h.id)===state.faction);if(next){setHeroId(next.id);setSelected(next.location);}},[state.faction]);
 useEffect(()=>{if(window.scrollY||window.scrollX)window.scrollTo(0,0);},[page]);
 const commit=(c:Command,note?:unknown)=>{if(current.current.needsSetup)return false;try{const before=current.current;const next={state:apply(p,before.state,c),session:{...before.session,commands:[...before.session.commands,c]}};current.current=next;setGame(next);
  // Which dice this command threw: only they tumble (combat-flow.ts > thrownDice).
  if(next.state.phase==='combat'){const dice=thrownDice(contentFor(p,next.state),before.state,next.state,c);setThrow(t=>({at:next.state,dice,count:t.count+(dice.length?1:0)}));}
  // Only a human's choice that rolled and revealed nothing can be taken back; anything else closes the undo history.
  // At an online table another player's move is shown as a bot's is: announced, so that everyone sees what was done.
  const human=decisionOwners(p,before.state,c).some(id=>controlledNow.current.includes(id));
  if(pace!=='off'&&(!onlineNow.current||pageNow.current==='board')){const shown=beats(contentFor(p,next.state),before.state,next.state,c,!human,typeof note==='string'?note:undefined);if(shown.length){
   // Keep the journey aligned with the figure, and leave rewards and events readable.
   const timed=fastBots&&!human?shown.map(beat=>beat.size==='banner'&&['rest','town','train','pass','power','challenge'].includes(beat.kind)?{...beat,hold:1500}:beat):shown;
   setQueue(waiting=>[...waiting,...timed]);
  }}
  // A local choice gets a brief receipt without taking a turn in the queue or delaying play.
  const own=human&&live&&pageNow.current==='board'&&['rest','train','town','reward','talent'].includes(c.type)
   ?actionBeat(contentFor(p,next.state),before.state,next.state,c):undefined;
  setNotice(own&&'hero' in c?{...own,id:'own:'+next.state.revision,art:{kind:'hero',id:c.hero}}:undefined);
  // A figure is walked to its new region one region at a time, whoever moves it.
  if(pace!=='off'&&c.type==='travel'&&c.path.length&&before.state.phase!=='combat'){const from=before.state.heroes.find(v=>v.id===c.hero)?.location;if(from)setWalk({hero:c.hero,steps:[from,...c.path],at:0,power:c.power});}
  // A bot's action is heard with its announcement; a player's own action, and every action while nothing is announced, at once.
  const acted=before.state.phase==='combat'?undefined:actionCue(contentFor(p,next.state),before.state,next.state,c);if(acted&&(pace==='off'||human))audio.cue(acted);
  setUndoStack(stack=>!onlineNow.current&&human&&undoable(before.state,next.state,c)?[...stack.slice(1-UNDO_DEPTH),{game:before,command:c}]:[]);return true;}catch(e){setToast((e as Error).message);return false;}};
 // A decision made at this table. Locally it is applied at once. Online it is checked here, sent to the server, and applied when the
 // server sends it back in its place in the order; until then nothing else is sent, so two clicks never become two moves.
 const transmit=(c:Command,note:unknown,tries:number,quiet=false)=>{
  try{apply(p,current.current.state,c);}catch(e){if(!quiet)setToast((e as Error).message);return false;}
  const index=current.current.session.commands.length,said=typeof note==='string'?note.slice(0,400):undefined;
  if(!net.send({t:'command',index,command:c,...(said?{note:said}:{})})){if(!quiet)setToast('The connection to the table was lost. Reconnecting…');return false;}
  inflight.current={index,at:Date.now(),command:c,note,tries};
  burst.current=true;queueMicrotask(()=>{burst.current=false;});return true;
 };
 const send=(c:Command,note?:unknown)=>{
  if(!onlineNow.current)return commit(c,note);
  if(net.status!=='open'){setToast('Waiting for the table to reconnect.');return false;}
  if(current.current.needsSetup||proposalNow.current)return false;
  if(inflight.current&&Date.now()-inflight.current.at<8000){
   // Several decisions made in one gesture ("Pass 2 actions") follow one another; a second click on a button does not.
   if(burst.current){outbox.current.push({command:c,note});return true;}
   return false;
  }
  outbox.current=[];return transmit(c,note,0);
 };
 const undo=()=>{const last=undoStack.at(-1);if(!last||current.current!==game)return;setQueue([]);setNotice(undefined);setWalk(undefined);planner.current?.dispose();planner.current=null;botRequest.current=null;current.current=last.game;setGame(last.game);setUndoStack(stack=>stack.slice(0,-1));setPanel(null);setMapFocus(false);if('hero'in last.command){const id=last.command.hero;setHeroId(id);const hero=last.game.state.heroes.find(hero=>hero.id===id);if(hero)setSelected(hero.location);}const what=undoName(last.command);setToast(last.command.type==='ability'?`${card(p,last.command.card).name} taken back: nothing was spent.`:`${what[0].toUpperCase()}${what.slice(1)} undone.`);};
 useEffect(()=>{const handler=(e:KeyboardEvent)=>{if(!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='z'||e.shiftKey||(e.target as HTMLElement).closest('input,select,textarea,[contenteditable=true]'))return;const dialogs=[...document.querySelectorAll('dialog[open]')],inCombat=undoStack.at(-1)?.command.type==='ability'&&dialogs.length===1&&dialogs[0].classList.contains('combat-room');if(!undoStack.length||page!=='board'||panel||dialogs.length&&!inCombat)return;e.preventDefault();undo();};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);});
 // A rendered combat control must never act on a newer combat state.
 const sendCombat=(c:Command)=>{const human=decisionOwners(p,state,c).some(id=>controlledNow.current.includes(id));const acknowledge=state.battle?.stage==='over'&&c.type==='closeBattle';if(!diceRolling&&!presentation.busy&&current.current.state===game.state&&(human||acknowledge))send(c);};
 // A bot's move waits a moment before it is made: the table first shows who is about to act and where that character stands
 // (stage.ts > thinking). The move is made when that notice has had its time; if the game moved on meanwhile, it is dropped.
 const pendingMove=useRef<{command:Command;reason:string;note?:string;source:typeof game.state}|undefined>(undefined);
 // Online a bot's reason goes with its command to every table: each shows it under the move by the rule below, and in the party panel.
 const playPending=()=>{const v=pendingMove.current;pendingMove.current=undefined;if(v&&v.source===current.current.state&&!busy.current){setBotReason(v.reason);send(v.command,onlineNow.current?v.reason:v.note);}};
 const act=(command:Command,reason:string,source:typeof game.state,seats:string[])=>{
  // An ally says why it moves, as a partner at the table would; the other faction keeps its counsel.
  const note='hero'in command&&source.heroes.some(v=>!seats.includes(v.id)&&faction(p,v.id)===faction(p,command.hero))?reason:undefined;
  // Let players identify the next actor. Only ordinary local bot moves
  // skip the preview in Brisk or Fast AI.
  const preview=(!fastBots&&pace!=='brisk')||onlineNow.current||['reward','talent','event-choice','respawn'].includes(command.type);
  const pause=preview&&pace!=='off'&&pace!=='step'&&source.phase!=='combat'&&(!onlineNow.current||pageNow.current==='board')?thinking(contentFor(p,source),source,command):undefined;
  if(!pause){setBotReason(reason);send(command,onlineNow.current?reason:note);return;}
  pendingMove.current={command,reason,note,source};setQueue(waiting=>[...waiting,pause]);
  // Every other table shows the bot thinking too.
  if(onlineNow.current)net.send({t:'think',index:current.current.session.commands.length,command});
 };
 useEffect(()=>{if(pendingMove.current&&pendingMove.current.source!==game.state){pendingMove.current=undefined;setQueue(waiting=>waiting.filter(beat=>beat.kind!=='think'));}},[game.state]);
 useEffect(()=>{if(pace==='off'||pace==='step')playPending();},[pace]);
 const planMove=async(candidates:Command[],valid=()=>true,humanResponsePassed=false,explain=false,early=false)=>{
  if(botRequest.current||pendingMove.current||current.current.needsSetup||importBusy)return;
  const source=current.current.state;
  const seats=currentBots.current;
  if(!candidates.length){setToast("A human player acts next.");return;}
  const request=Symbol();botRequest.current=request;
  try{
   planner.current??=new PlannerClient();
   const decision=await planner.current.plan(view(source,bots),candidates,difficulty,{independent:source.heroes.filter(v=>!seats.includes(v.id)).map(v=>v.id),orders:currentOrders.current,...(early?{early}:{})});
   const fresh=!!decision&&botRequest.current===request&&valid()&&current.current.state===source&&currentBots.current===seats;
   // The planner found nothing worth doing (bots without actions while a player still has some): say so when asked for a move.
   if(!decision&&explain&&botRequest.current===request&&current.current.state===source)setToast('The AI characters have nothing useful to do now. A human player acts next.');
   // The bot wants a player's character beside it: ask, do not draft.
   // At an online table a character of another player is asked through the server; this player's own, here.
   if(fresh&&decision.command.type==='challenge'&&invitedPlayers(decision.command,seats).length){botRequest.current=null;if(!onlineNow.current||invitedPlayers(decision.command,seats).some(id=>controlledNow.current.includes(id)))setInvitation({command:decision.command,reason:decision.reason,source});else send(decision.command,decision.reason);}
   else if(fresh&&botOwns(p,source,decision.command,currentBots.current)){
    const stillBotWindow=source.phase!=='combat'||combatCandidates(p,view(source),legalActions(p,source),currentBots.current,{resolve:true,campaignAuto:auto,difficulty,humanResponsePassed}).length>0;
    if(stillBotWindow){botRequest.current=null;act(decision.command,decision.reason,source,seats);}
   }
  }catch(e){if(botRequest.current===request&&valid()&&current.current.state===source){setAuto(false);setCombatResolve(false);setToast((e as Error).message);}}
  finally{if(botRequest.current===request)botRequest.current=null;}
 };
 const botStep=()=>{if(!driving){net.send({t:'signal',kind:'step',index:game.session.commands.length});return;}if(state.phase==='combat'&&(diceRolling||presentation.busy))return;void planMove(state.phase==='combat'?availableBotMoves:tableMoves(game.state,allLegal),()=>true,false,true);};
 useEffect(()=>{setInvitation(v=>v&&v.source!==game.state?undefined:v);},[game.state]);
 useEffect(()=>{if(invitation)audio.cue({voice:'invite'});},[invitation?.command]);
 const joinInvitation=()=>{const v=invitation;setInvitation(undefined);if(v&&v.source===current.current.state)send(v.command);};
 const declineInvitation=()=>{
  const v=invitation;setInvitation(undefined);if(!v)return;
  for(const id of invitedPlayers(v.command,currentBots.current))declined.current.add(inviteKey(v.source,id));
  // While the player's own characters still have actions the bots make only the moves their plan calls for.
  if(v.source===current.current.state)void planMove(tableMoves(v.source,legalActions(p,v.source)),()=>true,false,false,holdingNow.current);
 };
 // The move advisor: the planner weighs the selected character's own actions on request. Its own worker keeps it apart from the bots' turn.
 const advisor=useRef<PlannerClient|null>(null),hintRequest=useRef(0);
 const[hint,setHint]=useState<Hint&{command?:Command;source?:typeof game.state}>();
 useEffect(()=>{hintRequest.current++;setHint(undefined);},[game.state,heroId,bots]);
 useEffect(()=>()=>{advisor.current?.dispose();advisor.current=null;},[]);
 const hintMoves=game.needsSetup||state.phase!=='actions'?[]:hintCandidates(legal,h.id);
 const askHint=async()=>{
  if(!hintMoves.length||hint?.busy)return;
  const source=current.current.state,request=++hintRequest.current;
  setHint({busy:true});
  try{
   advisor.current??=new PlannerClient();
   // When an ally leads the way, the advisor sends the player's character after it.
   const leaders=source.heroes.filter(v=>currentOrders.current[v.id]?.mode==='lead'&&faction(p,v.id)===faction(p,h.id)&&v.health>0).map(v=>v.id);
   const decision=await advisor.current.plan(view(source,controlled),hintMoves,difficulty,leaders.length?{orders:{[h.id]:{mode:'follow',partners:leaders}}}:{});
   if(hintRequest.current!==request)return;
   setHint(decision?{busy:false,label:hintLabel(p,view(source,controlled),decision.command),reason:decision.reason,command:decision.command,source}:{busy:false,error:'The advisor found no move to suggest.'});
  }catch(e){if(hintRequest.current===request)setHint({busy:false,error:(e as Error).message.replace('Try Step bot again.','Ask again.')});}
 };
 const useHint=()=>{if(hint?.command&&hint.source===current.current.state)send(hint.command);};
 // What the advisor expects of one exact challenge: the Challenge dialog shows it under the party the player has put together.
 const assessChallenge=async(c:Command)=>{advisor.current??=new PlannerClient();const plan=await advisor.current.plan(view(current.current.state,controlled),[c],difficulty);return plan?.estimate??plan?.reason;};
 const passHumanResponse=()=>{if(!botResponsePending||diceRolling||presentation.busy)return;if(!driving){net.send({t:'signal',kind:'pass',index:game.session.commands.length});return;}void planMove(afterHumanResponse,()=>true,true);};
 useEffect(()=>{if(!auto||!driving||!botReady||automationPaused||state.phase==='combat'||holding&&!early||contested)return;let cancelled=false;const t=setTimeout(()=>{void planMove(tableMoves(game.state,allLegal),()=>!cancelled,false,false,holding);},undoStack.length?Math.max(UNDO_GRACE_MS,botPause):botPause);return()=>{cancelled=true;clearTimeout(t);};},[auto,driving,botReady,automationPaused,game.state,bots,difficulty,tempo,botPause,holding,early,contested,undoStack.length>0,orders]);
 // A throw is told from the one before by its dice and by its number: a reroll may land on the very numbers it began with.
 const thrown=throwInfo.at===game.state?throwInfo.dice:undefined,signature=rollSignature(state),rollingKey=signature&&`${signature}#${throwInfo.count}`,diceRolling=!!rollingKey&&rollingKey!==settledRoll;
 // The dice land one after another (table-time.ts), so a roll of many dice takes longer to come to rest; a reroll tumbles only the dice rolled again.
 const tossed=thrown?.length??(()=>{const dice=state.battle?.active?.dice.filter(d=>!d.removed&&d.value>0)??[],again=dice.filter(d=>d.rerolled);return again.length||dice.length;})();
 useEffect(()=>{if(!rollingKey){setSettledRoll('');return;}const t=setTimeout(()=>setSettledRoll(rollingKey),live?diceSettleMs(tossed)*tempo:DICE_SETTLE_MS);return()=>clearTimeout(t);},[rollingKey]);
 useEffect(()=>{setCombatOpen(state.phase==='combat');},[state.phase]);
 const automaticCombat=useMemo(()=>combatCandidates(p,state,allLegal,bots,{resolve:combatResolve,campaignAuto:auto,difficulty}),[game.state,allLegal,bots,combatResolve,auto,difficulty]);
 // A player's lone bookkeeping continuation advances by itself; every real decision still waits.
 const autoStep=autoContinue?bookkeepingStep(state,legal,allLegal,availableBotMoves.length>0):undefined;
 // The power a player used last stays on offer to take back until anything else happens: see undoable().
 const lastUndo=undoStack.at(-1)?.command,takenBack=lastUndo?.type==='ability'&&state.battle?{hero:lastUndo.hero,card:lastUndo.card,undo}:undefined;
 useEffect(()=>{if(!autoStep||diceRolling||presentation.busy||automationPaused||!combatOpen)return;const source=game.state;const t=setTimeout(()=>{if(current.current.state===source)send(autoStep);},live&&state.battle?continueMs(state.battle.stage,autoStep.type)*tempo*(quickPace ? .35 : 1):autoStep.type==='wound'?AUTO_WOUND_MS:AUTO_CONTINUE_MS);return()=>clearTimeout(t);},[autoStep,diceRolling,presentation.busy,automationPaused,combatOpen,game.state,tempo,quickPace,live]);
 // The result of a fight the bots fought stays up long enough to be read before they close it; step by step, it waits to be closed.
 // At the table's pace each step of a fight is given the time it takes to read it (table-time.ts > readMs).
 const combatDelay=botCombatDelay(automaticCombat,COMBAT_STEP_MS,tempo,pace==='step',live&&state.battle?readMs(state.battle.stage,state.revision,automaticCombat.length===1&&automaticCombat[0].type==='advance')*(quickPace&&state.battle.stage!=='over' ? .35 : 1):undefined);
 useEffect(()=>{if(!driving||!automaticCombat.length||diceRolling||presentation.busy||automationPaused||combatDelay===undefined)return;let cancelled=false;const source=game.state;const t=setTimeout(()=>{if(cancelled||current.current.state!==source)return;const allowed=combatCandidates(p,view(source),allLegal,currentBots.current,{resolve:combatResolve,campaignAuto:auto,difficulty});if(!allowed.length)return;if(allowed.length===1)send(allowed[0]);else void planMove(allowed,()=>!cancelled);},combatDelay);return()=>{cancelled=true;clearTimeout(t);};},[driving,automaticCombat,diceRolling,presentation.busy,automationPaused,game.state,combatDelay]);
 // Online, ending the action phase ends it for the ally beside you too: said once before it is done.
 const warnedEnd=useRef('');
 const tableSend=(c:Command,note?:unknown)=>{
  const others=room&&c.type==='endActions'?state.heroes.filter(v=>faction(p,v.id)===state.faction&&v.actions>0&&humans.includes(v.id)&&!controlled.includes(v.id)):[];
  if(others.length&&warnedEnd.current!==turnKey(state)){warnedEnd.current=turnKey(state);setToast(`${listed(others.map(v=>character(p,v.id).name.split(' ')[0]))} still ${others.length>1?'have':'has'} actions left. Click again to end the action phase for the whole faction.`);return false;}
  return send(c,note);
 };
 // Whom the table waits for while this player has nothing to decide, and whether another player's decision is open.
 const awaited=room&&!legal.length&&state.phase!=='finished'?[...new Set(allLegal.flatMap(c=>decisionOwners(p,state,c)).map(id=>bots.includes(id)?'the AI':room.members.find(m=>m.seats.includes(id))?.name??'the AI'))]:[];
 // The players whose turn it is, when it is not this player's: their turn is theirs, not the AI's.
 const rivals=room&&!controlled.some(id=>faction(p,id)===state.faction)?[...new Set(state.heroes.filter(v=>faction(p,v.id)===state.faction&&humans.includes(v.id)).flatMap(v=>room.members.find(m=>m.seats.includes(v.id))?.name??[]))]:[];
 const absent=room?room.members.filter(m=>!m.online&&m.seats.some(id=>!bots.includes(id))&&awaited.includes(m.name)).map(m=>m.name):[],othersDecide=!!room&&!legal.length&&humanLegal.length>0;
 useEffect(()=>{if(room&&page!=='board'){setQueue([]);playPending();}},[page,onlineGame]);
 const cancelJoin=()=>{setJoinCode(undefined);net.leave();};
 const openOnline=()=>{
  if(lobby){setPanel(null);setLobbyHidden(false);return;}
  const url=multiplayerPage();
  if(url){location.assign(url);return;}
  net.clearError();setPlayMode('online');setPanel('new');
 };
 const chooseHero=(id:string)=>{setHeroId(id);setSelected(state.heroes.find(h=>h.id===id)!.location);};
 const open=(next:Panel)=>{if(next==='train')setTraining([]);setDetailOpen(false);setPanel(next);};
 const inspect=(id:string)=>{setDetailCard(id);setDetailOpen(true);};
 // The player's characters whose equipment is still to be confirmed in this management step, in the order of the table.
 const toEquip=(s:typeof game.state)=>s.phase==='management'||s.phase==='final-management'?s.heroes.filter(v=>controlledNow.current.includes(v.id)&&(s.phase==='final-management'?!s.finalReady.includes(v.id):faction(p,v.id)===s.faction&&!s.managed.includes(v.id))).map(v=>v.id):[];
 const closeAfter=(c:Command)=>{if(send(c)){
  // Equipment is confirmed one character after another: the window goes on to the next of the player's characters, and closes after the last.
  const done=c.type==='manage'?c.hero:undefined,next=done?toEquip(current.current.state).find(id=>id!==done):undefined;
  if(next){setHeroId(next);const at=current.current.state.heroes.find(v=>v.id===next);if(at)setSelected(at.location);setToast(`${character(p,done!).name.split(' ')[0]}’s equipment is ready. Next: ${character(p,next).name.split(' ')[0]}.`);return;}
  setPanel(null);if(c.type==='manage')setToast(`${character(p,c.hero).name.split(' ')[0]}’s equipment is ready. Loadout saved.`);if(c.type==='train'&&!live)setToast('Powers learned. Equip them during equipment management.');}};
 // A campaign laid out on the table: a new one, an imported one, or the one an online table sends.
 const layOut=(next:ReturnType<typeof loadCampaign>,human:string)=>{
  planner.current?.dispose();planner.current=null;botRequest.current=null;pendingMove.current=undefined;setQueue([]);setNotice(undefined);setWalk(undefined);setCouncilFor('');setCounselled('');setPartyPlan(v=>({...v,modes:{},tactics:{},targets:{}}));
  current.current=next;setGame(next);setHeroId(human);setSelected(next.state.heroes.find(hero=>hero.id===human)!.location);
  setAhead('');setMapFocus(false);setBotReason('');setTraining([]);setExportJSON('');setDetailOpen(false);setWorkspaceOpen(false);setSummaryHidden(false);setUndoStack([]);
  setCombatOpen(next.state.phase==='combat');setSettledRoll('');setQuestSession(n=>n+1);setRevealSetup(false);setQuestOpen(false);setPanel(null);setPage('board');
 };
 const replaceCampaign=(next:ReturnType<typeof importSession>,human:string,nextBots:string[])=>{
  saves.remember(current.current,localBots);
  setBots(nextBots);layOut(next,human);
 };
 // Keep even a local game that could not be written to disk. A server resync
 // must never replace this reference with the online campaign.
 const localTable=useRef<{game:ReturnType<typeof loadCampaign>;hero:string;plan:typeof partyPlan}|null>(null);
 const outOfStep=useRef(false);
 const enterOnline=(next:ReturnType<typeof importSession>)=>{
  if(!onlineNow.current)localTable.current={game:current.current,hero:heroId,plan:partyPlan};
  onlineNow.current=true;outOfStep.current=false;inflight.current=undefined;declined.current.clear();planWire.current='';
  importRequest.current++;setImportBusy(false);setOnlineGame(true);layOut(next,next.state.heroes[0].id);setJoinCode(undefined);
 };
 const leaveOnline=()=>{
  if(!onlineNow.current||!localTable.current)return;
  onlineNow.current=false;inflight.current=undefined;setOnlineGame(false);
  const {game:local,hero,plan}=localTable.current;localTable.current=null;
  layOut(local,local.session.setup.roster.includes(hero)?hero:local.state.heroes[0].id);
  setPartyPlan({...plan,ask:partyPlan.ask});
 };
 const leaveTable=()=>{net.leave();setPanel(null);setJoinCode(undefined);setLobbyHidden(false);if(onlineNow.current)setToast(net.seatSaved?'You left the online table. Rejoin from Play online on this browser.':'You left the online table. This browser could not save your seat.');};
 useEffect(()=>{if(onlineGame&&!net.room)leaveOnline();},[onlineGame,net.room]);
 useEffect(()=>{if(net.room){setPanel(v=>v==='new'?null:v);setJoinCode(undefined);setLobbyHidden(false);}},[net.room?.id]);
 useEffect(()=>{if(net.proposal)inflight.current=undefined;},[net.proposal]);
 // What the server refuses outright is said at the table, and nothing is left waiting for it.
 useEffect(()=>{if(net.error&&(onlineGame||!net.room&&!joinCode&&panel!=='new')){
  inflight.current=undefined;outbox.current=[];setToast(net.error);net.clearError();
 }},[onlineGame,net.error,net.room,joinCode,panel]);
 // The table opens on this player's own character.
 useEffect(()=>{if(!room||!mySeats.length)return;const own=state.heroes.find(v=>mySeats.includes(v.id)&&faction(p,v.id)===state.faction)??state.heroes.find(v=>mySeats.includes(v.id));if(own){setHeroId(own.id);setSelected(own.location);}},[onlineGame,seatList]);
 // Who came and went.
 const present=useRef<Record<string,boolean>>({});
 useEffect(()=>{const members=net.room?.members??[],before=present.current;present.current=Object.fromEntries(members.map(m=>[m.id,m.online]));if(!Object.keys(before).length)return;
  for(const m of members){if(m.id===net.me)continue;if(!(m.id in before))setToast(`${m.name} joined the table.`);else if(before[m.id]!==m.online)setToast(m.online?`${m.name} is back at the table.`:`${m.name} left the table.${net.room?.started&&m.seats.length?' Their characters wait for them.':''}`);}},[net.room]);
 const reset=(setup:Setup,human:string,newBots:string[])=>{try{const next={state:createGame(p,setup),session:newSession(p,setup)},humanId=setup.roster.includes(human)?human:setup.roster[0];importRequest.current++;setImportBusy(false);replaceCampaign(next,humanId,newBots.filter(id=>id!==humanId&&setup.roster.includes(id)));
  // Only the slower paces deal each quest separately.
  if(pace!=='off')setQueue(setupBeats(contentFor(p,next.state),next.state,pace));}catch(e){setToast((e as Error).message);}};
 useEffect(()=>{const handler=(e:KeyboardEvent)=>{if(e.ctrlKey||e.metaKey||e.altKey||(e.target instanceof Element&&e.target.closest('input,select,textarea,dialog,[contenteditable=true]'))||panel||game.needsSetup||document.querySelector('dialog[open]'))return;const action=(['travel','rest','train','town','challenge'] as const)[Number(e.key)-1];if(action&&page==='board'&&can(action)){e.preventDefault();if(action==='travel'){if(!e.repeat)document.querySelector<HTMLButtonElement>('.action-dock [data-action="travel"]')?.click();}else open(action);}if(e.key.toLowerCase()==='f'&&page==='board')toggleFocus();if(e.key.toLowerCase()==='t'&&page==='board'&&!mapFocus&&desk.open){e.preventDefault();open('trade');}if(e.key.toLowerCase()==='h'&&page==='board'&&!mapFocus&&hintMoves.length){e.preventDefault();void askHint();}if(e.key==='Escape'&&mapFocus)setMapFocus(false);
  // N: the next of the player's own characters of the faction on turn that still has an action (campaign/Tabletop.tsx > party-switch).
  if(e.key.toLowerCase()==='n'&&page==='board'&&state.phase==='actions'){const seats=state.heroes.filter(v=>faction(p,v.id)===state.faction&&controlled.includes(v.id)),at=seats.findIndex(v=>v.id===heroId),next=[...seats.slice(at+1),...seats.slice(0,Math.max(0,at))].find(v=>v.actions>0);if(seats.length>1&&next){e.preventDefault();chooseHero(next.id);}}
 };window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);});
 const loadLocal=(next:ReturnType<typeof importSession>, seats:string[], source:string)=>{
  if(onlineNow.current||saves.conflict)return;
  const hero=next.state.heroes.find(h=>!seats.includes(h.id)&&faction(p,h.id)===next.state.faction)
   ??next.state.heroes.find(h=>!seats.includes(h.id))??next.state.heroes[0];
  importRequest.current++;setImportBusy(false);replaceCampaign(next,hero.id,seats);setToast(source);
 };
 const restorePrevious=()=>{
  if(!saves.previous.session)return;
  try{
   const next=importSession(p,saves.previous.session);
   const seats=loadBots(next.session.setup.roster,saves.previous.bots??'[]');
   loadLocal(next,seats,'Previous campaign restored.');
  }catch(e){setToast((e as Error).message);}
 };
 const reopenBrowserSave=()=>{
  try{
   const {latest,bots:raw}=saves.reopen(), seats=loadBots(latest.session.setup.roster,raw);
   importRequest.current++;setImportBusy(false);setBots(seats);
   layOut(latest,latest.session.setup.roster.find(id=>!seats.includes(id))??latest.state.heroes[0].id);
   if(latest.needsSetup)setPanel('new');
   setToast(latest.needsSetup?'There is no saved campaign in this browser.':'Browser save reopened.');
  }catch(e){setToast((e as Error).message);}
 };
 const exportSave=()=>{const raw=JSON.stringify(game.session,null,room?undefined:2);setExportJSON(raw);try{downloadSession(raw,`lordaeron-${game.state.turn}.json`);}catch{setPanel('settings');setToast('Copy the game backup below and save it as a JSON file.');}};
 const importFile=async(f?:File)=>{
  if(!f)return;const request=++importRequest.current,source=current.current;setImportBusy(true);
  try{
   if(f.size>MAX_SESSION_SIZE)throw new Error('The game file is too large. Choose a file smaller than 4 MB.');
   const text=await f.text();if(request!==importRequest.current)return;
   if(current.current!==source)throw new Error('Your campaign changed while the file was opening. Import it again to continue.');
   const next=importSession(p,text),human=next.state.heroes.find(hero=>faction(p,hero.id)===next.state.faction)??next.state.heroes[0];
   replaceCampaign(next,human.id,[]);setToast('Game verified by replaying every move. All characters are under your control; assign AI in Settings.');
  }catch(e){if(request===importRequest.current)setToast((e as Error).message);}
  finally{if(request===importRequest.current){setImportBusy(false);if(file.current)file.current.value='';}}
 };
 const title=panel==='new'?"New campaign":panel==='settings'?"Your game":panel==='rest'?"Rest":panel==='train'?"Train":panel==='town'?"Town market":panel==='challenge'?"Choose a challenge":panel==='manage'?"Character management":panel==='trade'?"Trade with an ally":card(p,detailCard).name;
 const decision=(state.phase==='reward'||!!state.auction||!!state.eventFlow?.steps.length||state.heroes.some(h=>h.talentChoices.length)||state.respawns.length>0)&&state.phase!=='combat';
 useEffect(()=>{if(page!=='board'||panel||detailOpen||decision||state.phase==='combat')setMapFocus(false);},[page,panel,detailOpen,decision,state.phase]);
 // A decision about places is made on the board: the map opens for it and lights the choices (campaign/map-decision.ts). The
 // player may step back to the table to look something up; the decision then waits behind a docked button.
 const onBoard=decision&&!staged&&!game.needsSetup?mapDecision(state,legal):undefined,[away,setAway]=useState('');
 const deciding=!!onBoard&&page==='board'&&!panel&&!detailOpen&&away!==onBoard.key,boardFocus=onBoard?deciding:mapFocus;
 const toggleFocus=()=>{if(onBoard)setAway(deciding?onBoard.key:'');else setMapFocus(v=>!v);};
 // A decision that only the bots can make is theirs: they make it, and the stage shows what they chose. Its dialog comes up
 // only when they take long over it, so that the game never waits unseen.
 const theirs=botsDecide(decision,auto,botReady,legal),[overdue,setOverdue]=useState(false);
 // A decision asked in a dialog (an Event's choice, a reward, a talent, an auction) can be put away to look at the board
 // (25. 11. 2026.): "every extra window of an Event has to be minimizable, so that the map is seen". It waits under a docked
 // button, and the next decision opens its own dialog again.
 const decisionKey=`${state.phase}-${state.eventFlow?.event}-${state.eventFlow?.steps[0]?.hero}-${state.heroes.find(h=>h.talentChoices.length)?.id}-${state.reward?.offered.join()}`,[tucked,setTucked]=useState('');
 useEffect(()=>{setOverdue(false);if(!theirs||staged)return;const t=setTimeout(()=>setOverdue(true),BOT_PATIENCE_MS);return()=>clearTimeout(t);},[theirs,staged,game.state]);
 // The council before the player's faction turn: it opens once the table is free, and the bots wait while it is open.
 const councilDue=partyPlan.ask&&!game.needsSetup&&allies.length>0&&state.phase==='actions'&&playerToAct(p,state,legal,controlled)&&counselled!==turnKey(state);
 useEffect(()=>{if(councilDue&&!staged&&!busyElsewhere&&!decision){setCouncil(true);setCounselled(turnKey(state));}},[councilDue,staged,busyElsewhere,decision]);
 useEffect(()=>{
  if(!council){setCounsel(undefined);setLook(undefined);return;}
  let cancelled=false;advisor.current??=new PlannerClient();
  // Each ally's plan under each agreement, from the planner that will play it.
  (advisor.current.counsel?.(view(game.state,bots),allies.map(v=>v.id),difficulty,{independent:humans,orders})??Promise.resolve([])).then(v=>{if(!cancelled)setCounsel(v);}).catch(()=>{if(!cancelled)setCounsel([]);});
  return()=>{cancelled=true;};
 },[council,game.state,orders,difficulty]);
 // A new agreement about who goes with whom is a new question of where: the objective named under the old one is dropped.
 // Online the plan for the bots beside this player is the whole table's (multiplayer/online.ts > SharedPlan): what is agreed here is
 // sent to the server, which passes it to every table in one order, the driver's among them.
 const alliedBots=room?bots.filter(id=>controlled.some(own=>faction(p,own)===faction(p,id))):[];
 const planSlice=(v:typeof partyPlan,ids:string[])=>{const own=<T,>(from:Partial<Record<string,T>>)=>Object.fromEntries(Object.entries(from).filter(([id,value])=>ids.includes(id)&&value!==undefined));return{heroes:ids,modes:own(v.modes),tactics:own(v.tactics),targets:own(v.targets)};};
 useEffect(()=>{
  if(!room||!alliedBots.length)return;
  const slice=planSlice(partyPlan,alliedBots),wire=JSON.stringify(slice);
  // The plan a table begins with is nobody's agreement yet: nothing is sent until a player changes it.
  if(!planWire.current){planWire.current=wire;return;}
  if(wire!==planWire.current){planWire.current=wire;net.send({t:'plan',plan:slice});}
 },[onlineGame,alliedBots.join(),partyPlan.modes,partyPlan.tactics,partyPlan.targets]);
 const choosePlan=(heroes:string[],mode:OrderMode)=>setPartyPlan(v=>({...v,modes:{...v.modes,...Object.fromEntries(heroes.map(id=>[id,mode]))},targets:Object.fromEntries(Object.entries(v.targets).filter(([id])=>!heroes.includes(id)||v.modes[id]===mode))}));
 const chooseTarget=(hero:string,key:string)=>setPartyPlan(v=>{const{[hero]:_,...rest}=v.targets;return{...v,targets:key?{...rest,[hero]:{key,turn:planTurn}}:rest};});
 const chooseTactics=(hero:string,change:{stance?:Stance;energy?:EnergyUse})=>setPartyPlan(v=>({...v,tactics:{...v.tactics,[hero]:{...v.tactics[hero],...change}}}));
 const planWords=allies.map(v=>`${character(p,v.id).name.split(' ')[0]} ${ORDER_WORDS[orders[v.id].mode].short}`).join(' · ');
 netEvents.current={
  sync(setup,commands){
   const held=current.current.session;
   // Back after a short break in the connection: the few moves missed are played as they would have been seen.
   if(onlineNow.current&&!outOfStep.current&&held.setup.seed===setup.seed&&held.setup.roster.join()===setup.roster.join()&&commands.length>=held.commands.length&&commands.length-held.commands.length<=8&&sameCommand(held.commands.at(-1),commands[held.commands.length-1])){
    inflight.current=undefined;if(commands.slice(held.commands.length).every(c=>commit(c)))return;
   }
   try{let replayed=createGame(p,setup);for(const c of commands)replayed=apply(p,replayed,c);enterOnline({state:replayed,session:{...newSession(p,setup),commands}});if(!commands.length&&pace!=='off')setQueue(setupBeats(contentFor(p,replayed),replayed,pace));}
   catch{outOfStep.current=true;return false;}
  },
  command(index,command,note){
   if(!onlineNow.current||outOfStep.current)return;
   const at=current.current.session.commands.length;
   if(index<at)return;
   if(index>at){net.resync();return;}
   // This browser's own decision has come back, or another's took its place (then the server refuses this one: see reject).
   const echoed=inflight.current?.index===index&&sameCommand(inflight.current.command,command);if(echoed)inflight.current=undefined;
   // A bot's reason is shown at every table as at the driver's: in the party panel, and under the move where a player sits in
   // the bot's faction (an ally says why; the other faction keeps its counsel).
   const before=current.current.state,seats=currentBots.current,owners=decisionOwners(p,before,command),bot=owners.length>0&&owners.every(id=>seats.includes(id));
   const said=bot&&note&&'hero'in command&&before.heroes.some(v=>!seats.includes(v.id)&&faction(p,v.id)===faction(p,command.hero))?note:undefined;
   if(bot&&note)setBotReason(note);
   // The bot has moved: its "is thinking" notice, shown at this table for the driver's, is done.
   if(bot&&!drivingNow.current)setQueue(waiting=>waiting.filter(beat=>beat.kind!=='think'));
   if(!commit(command,said)){outbox.current=[];net.resync();return;}
   // The next decision of the same gesture.
   if(echoed&&outbox.current.length){const next=outbox.current.shift()!;if(!transmit(next.command,next.note,0,true))outbox.current=[];}
  },
  reject(index,stale,message){
   const sent=inflight.current?.index===index?inflight.current:undefined;if(sent)inflight.current=undefined;
   if(!stale){outbox.current=[];setToast(message);return;}
   // Another move came first. A player's own decision is offered again where it still stands; a bot's is planned afresh.
   if(sent&&sent.tries<2&&!proposalNow.current&&current.current.session.commands.length>index&&decisionOwners(p,current.current.state,sent.command).some(id=>controlledNow.current.includes(id))&&transmit(sent.command,sent.note,sent.tries+1,true))return;
   outbox.current=[];
  },
  declined(by,command,away){
   if(away)setToast(`${myName(by)} disconnected. The request was cancelled.`);
   else if(by!==net.me)setToast(`${myName(by)} declined${command.type==='trade'?' the trade':command.type==='challenge'?' to join the challenge':''}.`);
   // A bot that was turned down decides again without that character and does not ask again this turn.
   if(command.type==='challenge'&&currentBots.current.includes(command.hero))for(const id of invitedPlayers(command,currentBots.current))declined.current.add(inviteKey(current.current.state,id));
  },
  // What another player asks of the browser that plays the bots: every player can do what the host can.
  ask(kind,from,index){
   if(!drivingNow.current||index!==current.current.session.commands.length)return;
   // Past a reaction of his own (the combat window's "pass").
   if(kind==='pass'){if(botResponsePending&&!diceRolling&&!presentation.busy)void planMove(afterHumanResponse,()=>true,true);return;}
   // His AI allies before him this turn: only a player of the faction on turn decides that.
   if(kind==='ahead'){if(net.room?.members.find(m=>m.id===from)?.seats.some(id=>faction(p,id)===state.faction))setAhead(turnKey(state));return;}
   if(state.phase==='combat'&&(diceRolling||presentation.busy))return;
   void planMove(state.phase==='combat'?availableBotMoves:tableMoves(game.state,allLegal));
  },
  // The driver's bot is about to move: this table shows it thinking, as the driver's does.
  think(index,command){
   if(!onlineNow.current||drivingNow.current||index!==current.current.session.commands.length||pace==='off'||pace==='step'||pageNow.current!=='board')return;
   const source=current.current.state,beat=source.phase!=='combat'?thinking(contentFor(p,source),source,command):undefined;
   if(beat)setQueue(waiting=>[...waiting.filter(v=>v.kind!=='think'),beat]);
  },
  // The party plan as the server ordered it: the same at every table.
  plan(shared){
   const held=planNow.current,keep=<T,>(from:Partial<Record<string,T>>)=>Object.fromEntries(Object.entries(from).filter(([id])=>!shared.heroes.includes(id)));
   const next={...held,modes:{...keep(held.modes),...shared.modes},tactics:{...keep(held.tactics),...shared.tactics},targets:{...keep(held.targets),...shared.targets}};
   planNow.current=next;planWire.current=JSON.stringify(planSlice(next,alliedBots));setPartyPlan(next);
  },
  lost(){
   inflight.current=undefined;outbox.current=[];
   if(onlineNow.current){
    botRequest.current=null;pendingMove.current=undefined;setInvitation(undefined);
    setQueue(v=>v.filter(beat=>beat.kind!=='think'));
   }
  },
 };
 const home=page==='title'||(page==='board'&&game.needsSetup);
 const atTable=page==='board'&&!game.needsSetup;
 const canShowTitle=!room&&!home&&!game.needsSetup&&state.phase!=='combat'&&!decision&&!staged&&!mapFocus&&!workspaceOpen&&!invitation&&!council;
 const toTitle=()=>{setPanel(null);setPage('title');};
 // A local browser test can inspect the visible table without exposing the shuffle, decks or network session.
 useEffect(()=>{
  if (!import.meta.env.DEV || import.meta.env.MODE==='test') return;
  const preview=window as Window & {render_game_to_text?:()=>string};
  preview.render_game_to_text=()=>JSON.stringify({
   screen:home?'title':page, panel, dialog:[...document.querySelectorAll('dialog[open]')].at(-1)?.getAttribute('aria-label')
    ?? document.querySelector('.world-decision[role=dialog]')?.getAttribute('aria-label'),
   ...(net.status!=='idle'?{online:{status:net.status,stage:lobby?'lobby':room?'campaign':'joining',connected:net.room?.members.filter(m=>m.online).length,seats:mySeats,moves:onlineGame?game.session.commands.length:0}}:{}),
   ...(home ? {quickHero:document.querySelector('.realm-hero strong')?.textContent,canResume:!game.needsSetup} : {}),
   ...(atTable ? {
    turn:state.turn,phase:state.phase,faction:state.faction,hero:h.id,location:h.location,
    actions:h.actions,health:h.health,energy:h.energy,gold:h.gold,selected,
    quest:document.querySelector<HTMLElement>('.quest-itinerary')?.dataset.goal,
    travelStops:document.querySelector<HTMLElement>('.quest-itinerary')?.dataset.stops?.split(' ').filter(Boolean),
    travelPreview:document.querySelector<HTMLSelectElement>('.travel-place select, .map-jump')?.value,
    travelRisk:document.querySelector('.arrival-risk')?.textContent,
    loot:document.querySelector('.loot-card[data-selected] button')?.getAttribute('aria-label'),
    recipient:document.querySelector('.reward-recipients [aria-checked=true] strong')?.textContent,
    available:[...new Set(legal.filter(c=>!('hero' in c)||c.hero===h.id).map(c=>c.type))],
    ...(panel==='challenge'&&{challenges:[...document.querySelectorAll('.challenge-card')].map(card=>({
     target:card.getAttribute('aria-label'),party:card.querySelectorAll('.challenge-member.leader,.challenge-member.invited').length,
     risk:card.querySelector<HTMLElement>('.challenge-estimate')?.dataset.risk,
    }))}),
    battle:state.battle&&{round:state.battle.round,stage:state.battle.stage,
     odds:document.querySelector('.tray-odds-button')?.getAttribute('aria-label')},notice:queue[0]?.title,
   } : {}),
  });
  return ()=>{delete preview.render_game_to_text;};
 },[home,page,panel,atTable,state,h,selected,legal,queue,net.status,net.room,mySeats]);
 const turnControls=<div className="campaign-turn">{atTable&&<span className="current-phase">{phaseLabel[state.phase]}</span>}<FactionCrest faction={state.faction}/><span className={state.faction}>{factionLabel(state.faction)}</span><b>{state.turn}<small> / 30{state.lap?` · lap ${state.lap}`:''}</small></b>{page==='board'&&undoStack.length>0&&<button className="quiet-button undo-button" title="Undo (Ctrl+Z) · only moves that rolled no dice and revealed no cards" onClick={undo}><Icon name="reset" size={15}/>Undo {undoName(undoStack.at(-1)!.command)}</button>}{page==='board'?<button className="quiet-button" disabled={!nextPhase} onClick={()=>nextPhase&&tableSend(nextPhase)}>{state.phase==='actions'?"Management":state.phase==='final-management'?"Final battle":"End turn"}<Icon name="arrow"/></button>:!game.needsSetup&&<button className="quiet-button" onClick={()=>setPage('board')}>Back to the table<Icon name="arrow"/></button>}</div>;
 return <div className={`campaign-app campaign-page-${page} ${atTable?`at-table ${tableStyle.style}`:home?'at-home':''} ${page==='board'?'desktop-tabletop':''}`} style={live?{'--walk-step':`${Math.round(WALK_STEP_MS*tempo*.85)}ms`} as CSSProperties:undefined}>
 {!home&&<header className="topbar"><button className="wordmark" title={atTable&&canShowTitle?'Title screen':'Campaign'} onClick={()=>atTable&&canShowTitle?toTitle():setPage('board')}><span className="brand-crest"><GameIcon name="melee" size={35}/></span><span><strong>WORLD <small>of</small> WARCRAFT</strong><em>THE BOARD GAME <i/> 2005 + FAQ</em></span></button><TopNavigation page={page} navigate={setPage} compact={atTable&&tableStyle.style==='sunlit'}/>{atTable&&turnControls}<div className="header-right">{atTable&&canFastForward&&<button type="button" className="fast-ai" aria-pressed={fastAI} title="Shorten AI turns and battles fought only by AI. Your decisions still wait." onClick={()=>setFastAI(on=>!on)}><Icon name="right" size={14}/><Icon name="right" size={14}/><span>Fast AI</span></button>}{room?<button className={`session-badge online ${net.status==='reconnecting'?'save-unavailable':''}`} onClick={()=>open('settings')} title="Online table · players and invite link"><i/>{net.status==='reconnecting'?'RECONNECTING':`ONLINE · ${room.id}`}</button>:<button className={`session-badge ${saveUnavailable?'save-unavailable':''}`} onClick={()=>open('settings')} title={saves.conflict?'Autosave paused. Review the other save in Settings.':saveUnavailable?'Autosave is unavailable. Export your game before closing this tab.':'Local game · Manage saved games'}><i/>{saves.conflict?'SAVE PAUSED':saveUnavailable?'SAVE UNAVAILABLE':'LOCAL GAME'}</button>}<button className="icon-button" aria-label="New game" title="Set up a new campaign" onClick={()=>open('new')}><Icon name="plus"/></button><SoundToggle/><button className="icon-button" aria-label="Settings" onClick={()=>open('settings')}><Icon name="settings"/></button></div></header>}
 <main className="campaign-main">{!home&&!atTable&&<div className={`campaign-title ${game.needsSetup?'awaiting-setup':''}`}><div><div className="eyebrow"><span className="chapter-dot"/>LORDAERON <span className="slash">/</span> A WAR OF TWO FACTIONS</div><h1>Fate of the kingdom<span>{phaseLabel[state.phase]}</span></h1></div>{turnControls}</div>}
 {home&&<Welcome startingHero={quickHero} onChooseHero={setQuickHero} covered={!!panel||!!joinCode||!!net.room||entering} onStart={game.needsSetup&&!game.unreadableSave&&!saves.conflict?reset:undefined}
  resume={game.needsSetup?undefined:{state,hero:h}} onResume={game.needsSetup?undefined:()=>setPage('board')} onLibrary={()=>setPage('cards')} onHeroes={()=>setPage('heroes')}
  onSetup={()=>{setPlayMode('local');open('new');}} onOnline={openOnline} onRules={()=>setPage('rules')} onSaves={()=>open('settings')}/>}
 {page==='board'&&!game.needsSetup&&<Tabletop key={questSession} painted={tableStyle.style==='sunlit'} online={!!room} pinScope={JSON.stringify([room?.id,game.session.setup.seed,game.session.setup.roster,game.session.setup.overlord])} rival={rivals.length?listed(rivals):undefined} state={state} h={h} legal={legal} controlled={controlled} bots={bots} trade={desk} takeControl={room?undefined:id=>{setBots(previous=>previous.filter(bot=>bot!==id));chooseHero(id);}} auto={auto} holding={auto&&holding&&botReady} alliesFirst={!room||controlled.some(id=>faction(p,id)===state.faction)?goAhead:undefined} botReady={botReady} botReason={botReason} hint={hint} onHint={hintMoves.length?()=>{void askHint();}:undefined} onUseHint={useHint} onDismissHint={()=>{hintRequest.current++;setHint(undefined);}} selectHero={chooseHero} selected={selected} selectRegion={setSelected} inspect={inspect} open={open} send={tableSend} botStep={botStep} toggleBots={toggleBots} veiled={queue.slice(1).flatMap(beat=>beat.kind==='deploy'&&beat.quest?[beat.quest]:[])} arriving={queue[0]?.kind==='deploy'?queue[0].quest:undefined} focused={boardFocus} toggleFocus={toggleFocus} decision={onBoard} onDecide={send} notify={setToast} spotlight={staged&&queue[0].region?{region:queue[0].region,from:queue[0].from,path:queue[0].path}:council&&look?{region:look.region}:undefined} standing={live?standing:undefined} journey={live?walk:undefined} partyPlan={allies.length>0&&state.phase==='actions'?{words:planWords,open:()=>setCouncil(true)}:undefined} combatOpen={combatOpen} toggleCombat={()=>setCombatOpen(v=>!v)} onWorkspaceChange={setWorkspaceOpen} questActivity={<QuestActivity key={questSession} state={state} autoRevealSetup={revealSetup} announceOnly={auto||pace!=='off'} suspended={!!panel||detailOpen||workspaceOpen||decision||state.phase==='combat'} onOpenChange={visible=>{setQuestOpen(visible);if(visible)setRevealSetup(false);}} onLocate={region=>{setSelected(region);setMapFocus(true);}}/>}/>}
 {page==='cards'&&<BaseCatalog inspect={inspect}/>}
 {page==='heroes'&&<section className="character-codex"><div className="character-roster">{p.characters.map(c=><button key={c.id} aria-pressed={codexHero===c.id} onClick={()=>setCodexHero(c.id)}><HeroPortrait id={c.id} small/><span><strong>{c.name.split(' ')[0]}</strong><small>{c.classId} · {factionLabel(c.faction)}</small></span></button>)}</div><CharacterSheet key={codexHero} hero={state.heroes.find(h=>h.id===codexHero)??startingHero(codexHero)} inspect={inspect} preview/></section>}
 {page==='design'&&<Suspense fallback={<p>Loading…</p>}><DesignGallery/></Suspense>}
 {page==='journal'&&<Chronicle log={state.log}/>}
 {page==='rules'&&<RulesGuide onSetup={()=>open('new')} onDesign={()=>setPage('design')}/>}
 </main>
 {toast&&<div className="toast" role="status"><Icon name="help"/>{toast}<button className="icon-button" aria-label="Dismiss notification" onClick={()=>setToast('')}><Icon name="x" size={14}/></button></div>}
 {!game.needsSetup&&<Suspense fallback={combatOpen?<p>Preparing combat…</p>:null}><CampaignCombat state={state} legal={state.battle?.stage==='over'&&driving?[...legal,...allLegal.filter(c=>c.type==='closeBattle'&&!legal.some(h=>h.type==='closeBattle'))]:legal} busy={diceRolling} thrown={thrown} presentation={presentation} send={sendCombat} botStep={botStep} botReady={botReady} auto={auto} toggleBots={toggleBots} open={combatOpen&&!staged} onClose={()=>setCombatOpen(false)} bots={bots} resolve={combatResolve} toggleResolve={room?undefined:()=>setCombatResolve(v=>!v)} botResponsePending={botResponsePending} onPassHumanWindow={passHumanResponse} automationPending={!!automaticCombat.length&&combatDelay!==undefined} autoContinue={autoContinue} toggleAutoContinue={()=>setAutoContinue(v=>!v)} autoStep={autoStep} takeBack={takenBack} live={live?tempo:0}/></Suspense>}
 {state.phase==='combat'&&!combatOpen&&!staged&&<button className="combat-docked" onClick={()=>setCombatOpen(true)}><Icon name="swords"/><span>Return to combat<small>Round {state.battle?.round} · {phaseLabel[state.battle?.stage??'combat']}</small></span><Icon name="arrow" size={14}/></button>}
 {notice&&!staged&&live&&page==='board'&&!panel&&!detailOpen&&!workspaceOpen&&!decision&&state.phase!=='combat'&&<ActionNotice key={notice.id} beat={notice} pace={pace} dismiss={setNotice}/>}
 {page==='board'&&!game.needsSetup&&<Stage queue={queue} pace={pace} next={()=>{const head=queue[0];setQueue(waiting=>waiting.slice(1));if(head?.kind==='think')playPending();}} clear={()=>{setQueue([]);playPending();}}/>}
 {onBoard&&!deciding&&!panel&&!detailOpen&&<button className="combat-docked decision-docked" onClick={()=>{setPage('board');setAway('');}}><Icon name="map"/><span>Decide on the map<small>{onBoard.title} · {character(p,onBoard.hero).name.split(' ')[0]}</small></span><Icon name="arrow" size={14}/></button>}
 {decision&&!onBoard&&!staged&&(!theirs||overdue)&&!othersDecide&&(tucked===decisionKey?!panel&&!detailOpen&&<button className="combat-docked decision-docked world-docked" onClick={()=>setTucked('')}><Icon name="scroll"/><span>Back to the decision<small>{decisionTitle(state)}</small></span><Icon name="arrow" size={14}/></button>:<WorldDecision key={decisionKey} onMinimize={()=>{setTucked(decisionKey);setPage('board');}} state={state} legal={legal} send={send} inspect={inspect} botStep={botStep} botReady={botReady} auto={auto} toggleBots={toggleBots} waiting={playerClaims(state,legal)&&botReady} hasBots={bots.length>0} bots={bots}/>)}
 {state.phase==='finished'&&page==='board'&&(summaryHidden?<button className="combat-docked summary-docked" onClick={()=>setSummaryHidden(false)}><Icon name="trophy"/><span>Campaign summary<small>{state.winner==='draw'?'Draw':`${factionLabel(state.winner??'')} wins`}</small></span><Icon name="arrow" size={14}/></button>:<CampaignSummary state={state} onNew={()=>open('new')} onChronicle={()=>setPage('journal')} onHide={()=>setSummaryHidden(true)}/>)}
 <input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>void importFile(e.target.files?.[0])}/>
 {panel&&<Modal title={title} wide={['new','town','manage','trade','train'].includes(panel)} className={panel==='new'?'setup-modal':panel==='manage'?'equipment-modal':panel==='train'?'training-modal':panel==='town'?'town-modal':panel==='rest'?'rest-modal':panel==='challenge'?'challenge-modal':panel==='settings'&&room?'online-modal':''} onClose={()=>{if(panel==='new'&&!net.room&&net.status!=='idle')net.leave();setPanel(null);}}>
 {panel==='rest'&&<RestEditor key={h.id} state={game.state} hero={h} legal={legal} send={closeAfter}/>}
 {panel==='train'&&<div className="dialog-content training-dialog"><ClassDeck key={h.id} hero={h} inspect={inspect} selected={training} toggle={id=>setTraining(v=>v.includes(id)?v.filter(c=>c!==id):[...v,id])}/><div className="training-receipt"><span><strong>{training.length} {training.length===1?'power':'powers'} selected</strong><small>Purchase → Spellbook → Equip during management</small></span><button className="gold-button" disabled={!can('train')||!training.length||training.reduce((n,id)=>n+card(p,id).price,0)>h.gold} onClick={()=>closeAfter({type:'train',hero:h.id,cards:training})}>Learn · {training.reduce((n,id)=>n+card(p,id).price,0)} / {h.gold} gold · 1 action</button></div></div>}
 {panel==='town'&&<TownEditor hero={h} merchant={state.merchant} busy={false} send={closeAfter}/>}
 {panel==='manage'&&<EquipmentEditor key={h.id} hero={h} busy={!can('manage')} send={closeAfter} pending={toEquip(game.state).filter(id=>id!==h.id)}/>}
 {panel==='trade'&&<TradeEditor key={h.id} hero={h} heroes={state.heroes} busy={!desk.open} send={closeAfter} bots={bots}/>}
 {panel==='challenge'&&<ChallengeDialog key={`${h.id}:${state.revision}:${difficulty}`} state={state} hero={h.id} legal={legal} bots={bots} send={closeAfter} assess={assessChallenge}/>}
 {panel==='settings'&&<div className="dialog-content">{room?<RoomPanel net={net} room={room} onLeave={leaveTable} onExport={exportSave} exported={exportJSON}/>:<SaveManager
  current={game.needsSetup?null:{session:game.session,turn:game.state.turn,bots:localBots}}
  conflict={saves.conflict} onReopen={reopenBrowserSave} unavailable={saves.unavailable} importing={importBusy}
  previous={saves.previous.session} recovered={saves.recovered} legacy={legacySave} exported={exportJSON}
  onExport={exportSave} onImport={()=>file.current?.click()} onRestore={restorePrevious}
  onLoad={(next,seats)=>loadLocal(next,seats,'Checkpoint restored.')}
  onDownload={(raw,name)=>{setExportJSON(raw);try{downloadSession(raw,name);}catch{setToast('Copy the game backup below and save it as a JSON file.');}}}/>}
 <a className="combat-practice-link" target="_blank" rel="noopener" href="?preview=combat"><Icon name="swords" size={18} /> Combat practice · Try the dice and moves ↗</a>
 {canShowTitle&&<button type="button" className="quiet-button full-width" onClick={toTitle}><Icon name="home" size={16}/>Title screen</button>}
 <label className="setting-row">Table style<select aria-label="Table style" value={tableStyle.style} onChange={e=>tableStyle.change(e.target.value as TableStyle)}><option value="sunlit">Sunlit · illustrated cards</option><option value="classic">Classic · compact controls</option></select></label>
 <MotionSetting/><SoundControls/><label className="setting-row">Pace of the table<select aria-label="Pace of the table" value={pace} onChange={e=>setPace(e.target.value as Pace)}>{PACES.map(v=><option key={v.id} value={v.id}>{v.label} · {v.note}</option>)}</select></label>{!room&&<label className="setting-row">AI characters<select aria-label="AI characters" value={auto?'on':'off'} onChange={e=>playBots(e.target.value==='on',false)}><option value="on">Play on their own · your characters act first</option><option value="off">Wait for “Run AI”</option></select></label>}<label className="setting-row">Party plan<select aria-label="Party plan" value={partyPlan.ask?'ask':'keep'} onChange={e=>setPartyPlan(v=>({...v,ask:e.target.value==='ask'}))}><option value="ask">Ask before each of my turns</option><option value="keep">Keep the last plan · change it with “Party plan”</option></select></label><label className="setting-row">Bot play style<select value={difficulty} onChange={e=>setDifficulty(e.target.value as Difficulty)}><option value="balanced">Balanced</option><option value="cautious">Cautious</option><option value="aggressive">Aggressive</option></select></label>{!room&&!game.needsSetup&&<div className="bot-seats">{state.heroes.map(hero=><label key={hero.id}><HeroPortrait id={hero.id} small/><span>{character(p,hero.id).name}</span><input type="checkbox" checked={bots.includes(hero.id)} onChange={e=>setBots(v=>e.target.checked?[...v,hero.id]:v.filter(id=>id!==hero.id))}/>AI</label>)}</div>}{!room&&<><button className="gold-button full-width" onClick={()=>{setPlayMode('local');open('new');}}>New campaign</button><button className="quiet-button full-width" onClick={openOnline}><Icon name="users" size={15}/>Play online with friends</button></>}<BuildStamp rules={game.needsSetup?undefined:state.variants?.rules??1}/></div>}
 {panel==='new'&&(room?<div className="dialog-content online-leave-first"><p>You are at an online table: {modeTitle(room.config)}, room {room.id}. Leave it to set up a campaign on this device. Your seat stays yours, and the room’s link brings you back to it.</p><div className="invite-actions"><button className="gold-button" onClick={leaveTable}>Leave the table</button><button className="quiet-button" onClick={()=>setPanel(null)}>Stay at the table</button></div></div>
 :<><div className="play-mode" role="radiogroup" aria-label="How to play">{([['local','Single player','This device · the AI plays the rest'],['online','Multiplayer','Online with friends · share a link']] as const).map(([id,label,note])=><button key={id} type="button" role="radio" aria-checked={playMode===id} className={playMode===id?'selected':''} onClick={()=>id==='online'?openOnline():setPlayMode(id)} disabled={net.status==='connecting'||net.status==='reconnecting'}><Icon name={id==='local'?'shield':'users'} size={18}/><span><strong>{label}</strong><small>{note}</small></span></button>)}</div>
 {playMode==='online'?<OnlineSetup net={net} onJoinCode={code=>{if(savedToken(code))net.join(code,'');else{setPanel(null);setJoinCode(code);}}}/>:<>{game.unreadableSave&&<p className="setup-recovery-notice" role="alert">Your saved game could not be opened. Its original file is preserved. <button className="quiet-button" onClick={()=>open('settings')}>Open save recovery</button></p>}<CampaignSetup initialHero={game.needsSetup?quickHero:undefined} onStart={reset} onCancel={()=>setPanel(null)} existing={!game.needsSetup||!!game.unreadableSave}/></>}</>)}
 </Modal>}
 {council&&!panel&&<Modal title="Party plan" className="party-plan-modal" onClose={()=>setCouncil(false)}><PartyPlan state={state} orders={orders} counsel={counsel} ask={partyPlan.ask} onAsk={on=>setPartyPlan(v=>({...v,ask:on}))} holding={holding} onChoose={choosePlan} onTarget={chooseTarget} onTactics={chooseTactics} onLook={setLook} onPlay={()=>setCouncil(false)} onAlliesFirst={()=>{goAhead();setCouncil(false);}}/></Modal>}
 {invitation&&invitation.source===game.state&&!staged&&<Modal title="An ally asks for help" onClose={declineInvitation}><ChallengeInvite state={state} command={invitation.command} reason={invitation.reason} bots={bots} onJoin={joinInvitation} onDecline={declineInvitation}/></Modal>}
 {lobby&&!panel&&(lobbyHidden?<button className="combat-docked online-docked" onClick={()=>setLobbyHidden(false)}><Icon name="users"/><span>Room {lobby.id}<small>{lobby.members.length} {lobby.members.length===1?'player':'players'} · waiting to begin</small></span><Icon name="arrow" size={14}/></button>:<Modal title={`Room ${lobby.id} · gather your party`} wide className="online-modal" onClose={()=>setLobbyHidden(true)}><Lobby net={net} room={lobby} onLeave={leaveTable}/></Modal>)}
 {joinCode&&!net.room&&!savedToken(joinCode)&&!panel&&<Modal title="Join an online table" className="online-modal" onClose={cancelJoin}><JoinRoom net={net} code={joinCode} onCancel={cancelJoin}/></Modal>}
 {room&&proposal&&proposal.required.includes(net.me??'')&&!proposal.approvals.includes(net.me??'')&&<Modal title={proposal.command.type==='challenge'?'An ally asks for help':'A request from an ally'} className="online-modal" onClose={()=>net.send({t:'answer',id:proposal.id,accept:false})}>{proposal.command.type==='challenge'?<ChallengeInvite state={state} command={proposal.command} reason={proposal.note??`${myName(proposal.by)} calls you to this fight.`} bots={bots} onJoin={()=>net.send({t:'answer',id:proposal.id,accept:true})} onDecline={()=>net.send({t:'answer',id:proposal.id,accept:false})}/>:<ProposalAsk room={room} proposal={proposal} mine={controlled} onAnswer={accept=>net.send({t:'answer',id:proposal.id,accept})}/>}</Modal>}
 {room&&proposal&&proposal.by===net.me&&<ProposalWait room={room} proposal={proposal} onCancel={()=>net.send({t:'cancel',id:proposal.id})}/>}
 {net.returning&&!onlineGame&&!lobby&&!panel&&<Modal title={`Rejoin room ${net.returning}`} className="online-modal" onClose={cancelJoin}>
  <div className="dialog-content online-join"><ConnectionNotice net={net}/><button type="button" className="quiet-button" onClick={cancelJoin}>Play on this device</button></div>
 </Modal>}
 {room&&net.status==='reconnecting'&&panel!=='settings'&&<div className="online-waiting lost"><ConnectionNotice net={net}/></div>}
 {room&&!proposal&&page==='board'&&!staged&&net.status!=='reconnecting'&&awaited.length>0&&<div className="online-waiting" role="status"><Icon name="users" size={16}/><span>Waiting for {listed(awaited)}{absent.length>0&&<small>{listed(absent)} {absent.length>1?'are':'is'} away{room.host===net.me?' · Settings: let the AI play for them':''}</small>}</span></div>}
 {detailOpen&&<Modal title={card(p,detailCard).name} className="card-detail-modal" onClose={()=>setDetailOpen(false)}><div className="card-detail"><GameCard card={card(p,detailCard)}/><div>{panel==='train'&&<button className="quiet-button" onClick={()=>setDetailOpen(false)}>← Back to training</button>}<h3>{card(p,detailCard).name}</h3><p>Level {card(p,detailCard).level} · {card(p,detailCard).trait||card(p,detailCard).type} · {card(p,detailCard).energy} energy</p><CardRules value={card(p,detailCard)}/><a className="source-link" href={card(p,detailCard).source.url} target="_blank" rel="noreferrer">Original card ↗</a></div></div></Modal>}
 </div>;
}
