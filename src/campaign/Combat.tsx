import { useReducedMotion } from './useReducedMotion';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon, Modal } from '../components';
import { BASE_PACK as p } from '../data/base';
import { capacity, card, character, faction } from '../rules/common';
import { creatureRule, stats } from '../rules/combat';
import { commandLabel } from '../rules/legal';
import type { Attack, BattleStage, Color, Command, Die, Pool } from '../rules/model';
import type { GameView } from '../rules/view';
import BattleReport from './BattleReport';
import CombatArea from './CombatArea';
import EnemyInfo from './CombatEnemyInfo';
import { type AbilityCommand } from './CombatAbilities';
import { trayChoice, trayLimit, trayRerolls } from './tray-reroll';
import CombatCharacterSheet, { type TakeBack } from './CombatCharacterSheet';
import CombatLoadout from './CombatLoadout';
import RollOdds from './RollOdds';
import { diceOdds, hitCount } from './dice-odds';
import { combatPool } from './combat-pool';
import { carryWords, effectWords, forecastLines, forecastNote, forecastSentence, roundForecast, versus } from './combat-forecast';
import { armorWords, outcome, outcomeNext, rollScoring, woundChoices, woundWords } from './combat-report';
import { attackPreview, diceWords } from './combat-readiness';
import D8 from './D8';
import RulesText from './RulesText';
import CombatScene from './CombatScene';
import { AnimatedValue, ThreatLevel } from './feedback';
import { combatStep, combatSteps, lightCue, QUICK_TOSS_MS, type CombatPresentation } from './combat-flow';
import { DICE_STAGGER_MS, DICE_TOSS_MS, TOKEN_STEP_MS } from './table-time';
import { BossPortrait, CreatureGlyph, creatureRules } from './design-system';
import { bossRuleText, regionName } from './event-text';
import { distances } from '../rules/world';
import { ConditionToken, factionLabel, HeroPortrait, phaseLabel, pretty } from './parts';
import { divisionWords, hitDivision, limitNote } from './hit-choices';

// `note` explains a colour where there is room for a sentence; `brief` and `pvpBrief` stand beside the dice, in a column 87 pixels wide.
const channels: { color: Color; title: string; icon: string; note: string; brief: string; pvpBrief: string }[] = [
 { color: 'blue', title: 'Ranged', icon: 'target', note: 'Strikes before the enemy attacks.', brief: 'Strikes first', pvpBrief: 'Wounds after armor' },
 { color: 'red', title: 'Melee / Defense', icon: 'swords', note: 'Blocks now. Strikes again in resolution.', brief: 'Blocks, then strikes', pvpBrief: 'Strikes in resolution' },
 { color: 'green', title: 'Armor', icon: 'shield', note: 'Absorbs incoming damage.', brief: 'Absorbs damage', pvpBrief: 'Cancels enemy hits' },
];
const guidance: Record<BattleStage, string> = {
 attacker: 'Choose who attacks next. Each participant contributes to the shared totals.',
 pool: 'Use your powers if you wish, then roll. Each die meeting the threat adds one hit.',
 penalty: 'Select the dice lost to Stun and Curse before the roll.',
 'after-pool': 'Your dice have landed. Use any after-roll abilities before rerolls.',
 reroll: 'Select dice to reroll, or keep the results. A die can be rerolled once.',
 'after-reroll': 'Use Spot and other abilities before the creature effect resolves.',
 tokens: 'Successful dice and abilities are added to the faction totals.',
 'after-tokens': 'Hits are banked. Resolve any remaining abilities.',
 defense: 'Ranged hits remove defeated enemies first. Melee and armor block the survivors.',
 wounds: 'Assign the remaining wounds. Healing abilities can still save a character.',
 resolution: 'Melee and attrition become damage and join the remaining ranged hits.',
 'round-end': 'Unspent damage carries into the next round in PvE. Prepare a new roll.',
 over: 'Combat is complete. Review the result, then collect any rewards.',
};
const advanceLabels: Partial<Record<BattleStage, string>> = { 'after-pool': 'Continue to rerolls', reroll: 'Keep results', 'after-tokens': 'Finish this attack', defense: 'Resolve ranged & defense', resolution: 'Resolve melee + attrition', 'round-end': 'Start next round' };
const diceCount = (count: number) => `${count} ${count === 1 ? 'die' : 'dice'}`;
/** Keep the markers in tray order so that a reroll updates the same spot.
 * These are rolled hits, before abilities change what goes on the combat board. */
type RollMark = 'removed' | 'hit' | 'miss';
function RollTally({ marks, hits, title }: { marks: RollMark[]; hits: number; title: string }) {
 const removed = marks.filter(mark => mark === 'removed').length;
 const misses = marks.length - hits - removed;
 const label = `${title}: ${hits} ${hits === 1 ? 'hit' : 'hits'}, ${misses} ${misses === 1 ? 'miss' : 'misses'}, ${removed} removed`;
 return <span className="dice-tally" role="img" aria-label={label} title={label}>
  <span className="dice-tally-marks">{marks.map((mark, i) => <i key={i} data-mark={mark} />)}</span>
  <span className="dice-tally-note">
   {hits === marks.length ? 'All hit' : <>{misses > 0 && <span>{misses} {misses === 1 ? 'miss' : 'misses'}</span>}
    {removed > 0 && <span>{removed} removed</span>}</>}
  </span>
 </span>;
}
const DICE_STEPS: BattleStage[] = ['pool', 'penalty', 'after-pool', 'reroll', 'after-reroll', 'tokens', 'after-tokens'];
const BOARD_STEPS: BattleStage[] = ['defense', 'wounds', 'resolution', 'round-end'];
type RollRecord = { round: number; attack: Attack };
type CombatProps = {
 state: GameView; legal: Command[]; send: (c: Command) => void; busy: boolean;
 botStep: () => void; botReady: boolean; auto: boolean; toggleBots: () => void;
 open?: boolean; onClose?: () => void; bots?: string[];
 resolve?: boolean; toggleResolve?: () => void; automationPending?: boolean; presentation?: CombatPresentation;
 botResponsePending?:boolean; onPassHumanWindow?:()=>void;
 /** Bookkeeping steps with a single outcome continue on their own while this is on. */
 autoContinue?: boolean; toggleAutoContinue?: () => void; autoStep?: Command;
 /** The power a player just used, while it can still be taken back. */
 takeBack?: TakeBack;
 /** The table's pace (0 when it is off): with it the dice land one after another, at the pace's speed (table-time.ts). */
 live?: number;
 /** The dice that the throw now in the air rolled (combat-flow.ts > thrownDice): only they tumble. Unknown where the throw was not seen being made. */
 thrown?: number[];
};

export default function CampaignCombat({ state: liveState, legal, send, busy, botStep, botReady, open = true, onClose, bots = [], resolve = true, toggleResolve, automationPending = false, presentation, botResponsePending=false, onPassHumanWindow, autoContinue = false, toggleAutoContinue, autoStep, takeBack, live = 0, thrown: tossed }: CombatProps) {
 // An exchange holds its outcome back until the blow lands. A power or a new attacker has nothing to hold back: it shows at once.
 const anticipating = presentation?.cue && (!lightCue(presentation.cue) || presentation.cue.kind === 'hurt') && ['anticipation', 'action'].includes(presentation.phase);
 const state = anticipating ? presentation.cue!.before : liveState;
 const locked = busy || !!presentation?.busy;
 const b = state.phase === 'combat' ? state.battle : undefined, a = b?.active;
 const [selected, setSelected] = useState<number[]>([]), [minimized, setMinimized] = useState(false);
 // The modal may open after a board announcement. Play the gate once when it
 // becomes visible and keep it closed if the player goes back to the map.
 const entered = useRef(false);
 const [intro, setIntro] = useState(false);
 useEffect(() => {
  if (!presentation?.bossEntry) entered.current = false;
  if (!presentation?.bossEntry || !open || minimized) setIntro(false);
  else if (!entered.current) { entered.current = true; setIntro(true); }
 }, [presentation?.bossEntry, open, minimized]);
 const [omit, setOmit] = useState<Pool>({ red: 0, blue: 0, green: 0 });
 // Rolling fewer dice than prepared is a rare choice: its controls stay folded until asked for.
 const [poolOpen,setPoolOpen]=useState(false);
 const reduceMotion = useReducedMotion();
 const [inspectedCard, inspectCard] = useState<string>();
 const [history, setHistory] = useState<RollRecord[]>([]);
 const tray=useRef<HTMLElement>(null),board=useRef<HTMLDivElement>(null),arena=useRef<HTMLDivElement>(null);
 // What the round came to before the dice now in the air were thrown: shown until they have landed.
 const settled=useRef<ReturnType<typeof roundForecast>>(undefined);
 const attackKey = a ? `${b!.round}:${JSON.stringify(a)}` : '';
 const availableDiceKey = a?.dice.filter(d => !d.removed).map(d => d.id).join(',') ?? '';
 const selectedIds = selected.filter(id => a?.dice.some(d => d.id === id && !d.removed));
 useEffect(() => { setSelected([]); setOmit({ red: 0, blue: 0, green: 0 });setPoolOpen(false); inspectCard(undefined); }, [b?.stage, a?.heroId, b?.round]);
 const showClash = !busy && !!presentation?.cue && !lightCue(presentation.cue);
 // A phone shows only part of the table above the docked sheet: bring the part this step is about into view.
 useEffect(() => {
  if (!b || typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width:800px)').matches) return;
  const target = showClash ? arena.current?.querySelector('.battle-scene')
   : DICE_STEPS.includes(b.stage) ? tray.current : BOARD_STEPS.includes(b.stage) ? board.current : undefined;
  const behavior = reduceMotion ? 'instant' : 'smooth';
  if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest', behavior });
  else arena.current?.scrollTo?.({ top: 0, behavior });
 }, [b?.stage, a?.heroId, b?.round, open, selected.length > 0, showClash, reduceMotion]);
 useEffect(() => {
  const available = new Set(availableDiceKey ? availableDiceKey.split(',').map(Number) : []);
  setSelected(ids => ids.every(id => available.has(id)) ? ids : ids.filter(id => available.has(id)));
 }, [availableDiceKey]);
 useEffect(() => {
  if (!b) { setHistory([]); return; }
  // Do not reveal the new faces through the history panel while the dice tumble.
  if (busy || !a?.dice.some(d => d.value)) return;
  setHistory(old => [...old.filter(r => r.round !== b.round || r.attack.heroId !== a.heroId), { round: b.round, attack: structuredClone(a) }].slice(-30));
 }, [attackKey, !!b, busy]);
 const close = () => onClose ? onClose() : setMinimized(true);
 if (!open) return null;
 if (minimized && !onClose) return <button className="combat-reopen gold-button" onClick={() => setMinimized(false)}><Icon name="swords" />Combat</button>;

 const controls = <div className="combat-switches">
  {bots.length > 0 && <button type="button" role="switch" aria-checked={resolve} onClick={toggleResolve} className="combat-switch" disabled={!toggleResolve}><i /><span>Auto-play bots<small>Your characters always wait for you</small></span></button>}
  <button type="button" role="switch" aria-checked={autoContinue} onClick={toggleAutoContinue} className="combat-switch" disabled={!toggleAutoContinue}><i /><span>Auto-continue steps<small>Steps with a single outcome advance on their own</small></span></button>
 </div>;
 if (!b) return <Modal title="Combat" wide className="combat-room" onClose={close}><div className="combat-idle">
  <span className="sheet-eyebrow">YOUR DICE. ONE CLEAR BATTLEFIELD.</span><h3>Every roll has a role.</h3><p>Start a Challenge on the map. This room opens automatically when combat begins.</p>
  <div className="combat-guide-dice">{channels.map((c, i) => <article key={c.color} className={c.color}><D8 die={{ id: i, color: c.color, value: 8, removed: false, spotted: false, rerolled: false }} hit animate={false} /><h4><Icon name={c.icon} />{c.title}</h4><p>{c.note}</p></article>)}</div>
  <div className="combat-idle-order"><span>01 · Ranged strikes</span><Icon name="arrow" /><span>02 · Defend & take wounds</span><Icon name="arrow" /><span>03 · Melee + attrition</span></div>
  <p>Attrition comes from abilities and joins the attack during resolution. Dice values are compared with threat; each success counts as one hit.</p>{controls}<button className="gold-button" onClick={close}>Back to map <Icon name="arrow" /></button>
 </div></Modal>;

 const skills = legal.filter((c): c is AbilityCommand => c.type === 'ability');
 const choices = legal.filter(c => !['ability', 'reroll', 'penalty', 'roll', 'wound'].includes(c.type));
 // The round as it stands, from the rules engine; who may take the next wound; what a finished fight came to.
 // While the dice tumble nothing is read off them: the summary keeps what stood before the throw. (It used to show the
 // outcome of a roll that was still in the air.)
 const standing = roundForecast(p, state);
 if (!busy) settled.current = standing;
 const forecast = busy ? settled.current : standing, effect = effectWords(p, forecast?.effect), wounds = anticipating ? [] : woundChoices(p, state, legal), duel = versus(state), result = outcome(p, state);
 // A character without Health: the fight waits for a heal or for the choice where that character returns.
 const fallen = state.respawns.filter(id => b.participants.includes(id)), fallenNames = fallen.map(id => character(p, id).name.split(' ')[0]), waiting = b.wounds.horde + b.wounds.alliance;
 const usable = (type: Command['type']) => legal.some(c => c.type === type);
 const roll = legal.find(c => c.type === 'roll');
 const enemy = state.enemies.find(e => b.enemies.includes(e.id)) ?? b.killed?.[0];
 const creature = p.creatures.find(c => c.id === enemy?.creature);
 const boss = p.overlords.find(o => o.id === b.boss), event = p.events.find(e => e.id === b.boss);
 const title = b.kind === 'final' ? 'Final showdown' : b.kind === 'pvp' ? 'Horde versus Alliance' : creature?.name ?? boss?.name ?? event?.name ?? 'Encounter';
 const rule = boss ? bossRuleText(boss.combat) : event?.boss ? bossRuleText(event.boss.combat) : creature ? creatureRules[creature.rule] : '';
 const enemyStats = b.kind !== 'pve' ? [] : b.boss ? [stats(p, state)] : b.enemies.map(id => stats(p, state, id));
 const threat = a?.threat ?? (enemyStats.length ? Math.max(...enemyStats.map(s => s.threat)) : undefined);
 const attack = enemyStats.reduce((n, s) => n + s.attack, 0), health = enemyStats.reduce((n, s) => n + s.health, 0);
 const latest = history.filter(r => r.round === b.round).at(-1);
 const shown = a ?? latest?.attack;
 const { hit, greenEightOnly } = rollScoring(p, state, shown);
 const rerollsBlocked = creatureRule(p, state) === 'ghoul';
 const remaining = rerollsBlocked ? 0 : Math.max(0, a?.reroll ?? 0);
 const selectedDice = a?.dice.filter(d => selectedIds.includes(d.id)) ?? [];
 // The order in which the dice of this throw come to rest: all of them on a roll, only the dice rolled again on a reroll.
 const thrown = tossed ?? (() => { const dice = shown?.dice.filter(d => !d.removed && d.value > 0) ?? [], again = dice.filter(d => d.rerolled); return (again.length ? again : dice).map(d => d.id); })();
 const landing = (d: Die) => live ? Math.max(0, thrown.indexOf(d.id)) * DICE_STAGGER_MS * live : undefined;
 const rerollable = (d: Die) => legal.some(c => c.type === 'reroll' && c.dice.includes(d.id));
 const selectable = (d: Die) => !d.removed && (usable('penalty') || rerollable(d) || skills.some(c => c.args?.dice !== undefined || c.args?.removeDice !== undefined));
 const canReroll = selectedDice.length > 0 && selectedDice.length <= remaining && selectedDice.every(rerollable);
 // Talents that roll chosen dice again by themselves (Arcane Focus, Nature's Grasp, Opportunity) are played as the reroll is:
 // the dice are selected in the tray and a button beside "Reroll selected" rolls them (tray-reroll.ts).
 const extraRerolls = trayRerolls(p, skills);
 const extraNote = extraRerolls.map(r => rerollsBlocked
  ? `${r.name} can still roll ${trayLimit(r)} again.`
  : `${r.name} rolls ${trayLimit(r)} again, apart from your rerolls.`).join(' ');
 const rerollHelp = selectedIds.length > remaining && !extraRerolls.some(r => trayChoice(r, selectedIds))
  ? `Choose at most ${remaining} ${remaining === 1 ? 'die' : 'dice'}. Deselect ${selectedIds.length - remaining} to reroll.`
  : selectedIds.length ? `${selectedIds.length} selected · ${remaining} ${remaining === 1 ? 'reroll' : 'rerolls'} available` : '';
 const penaltyCount = a ? Math.min(a.dice.filter(d => !d.removed).length, (state.heroes.find(h => h.id === a.heroId)?.stun ?? 0) * 2 + (state.heroes.find(h => h.id === a.heroId)?.curse ?? 0)) : 0;
 const step = combatStep(b.stage, b.afterWounds), actingBot = !!a && bots.includes(a.heroId);
 const stateText = busy ? 'Rolling D8s…' : presentation?.busy ? 'Battle in motion…' : autoStep ? 'Continuing automatically…' : botResponsePending?'Your reaction before the bot continues':b.stage === 'over' ? automationPending ? 'Result ready · closes by itself' : 'Result ready' : automationPending ? 'AI is playing…' : legal.length ? 'Your decision · waiting for you' : 'Waiting for another character';
 const activeHero=state.heroes.find(h=>h.id===a?.heroId),pool=a&&activeHero?combatPool(p,activeHero,a,omit):undefined;
 const rollCommand:Command|undefined=roll&&pool?Object.values(pool.omit).some(Boolean)?{type:'roll',omit:pool.omit}:{type:'roll'}:undefined;
 const powerCount=new Set(skills.map(c=>`${c.hero}:${c.card}`)).size;
 const impaired=!!activeHero&&(activeHero.stun||activeHero.curse)>0,poolShown=poolOpen||impaired||!!pool&&Object.values(pool.omit).some(Boolean);
 const preparing = !busy && b.stage === 'pool' && pool;
 // Wait for a complete selection when the player has to remove dice. The numbers describe the next throw only.
 const nextOdds = !locked && a && (
  preparing && rollCommand && !impaired
   ? diceOdds(preparing.dice.filter(d => !preparing.omittedIds.has(d.id)), a.threat, greenEightOnly)
   : usable('penalty') && selectedIds.length === penaltyCount
   ? diceOdds(a.dice.filter(d => !selectedIds.includes(d.id)), a.threat, greenEightOnly)
   : canReroll || extraRerolls.some(r => trayChoice(r, selectedIds))
   ? diceOdds(a.dice, a.threat, greenEightOnly, selectedIds)
   : undefined
 );
 const sourceName=(d:Die)=>d.source?p.cards.find(c=>c.id===d.source)?.name:undefined;
 // A step with one way forward and nothing else to decide shows that way as the main action.
 const onlyStep=choices.length===1&&!roll&&!usable('reroll')&&!usable('penalty');
 // The misses that can still be rolled again. With none left, keeping the results is the way on.
 const misses=a&&usable('reroll')?a.dice.filter(d=>!hit(d)&&rerollable(d)):[],keepOnly=usable('reroll')&&!misses.length,respawnChoices=choices.filter(c=>c.type==='respawn').length;
 const rerollLine=rerollHelp||(keepOnly&&!extraRerolls.length?'No miss is left to roll again: keep the results.':keepOnly?'No miss is left for your rerolls.':'Click a die to select it, or use Select misses.');
 // Where the scene is hidden (a low screen, a phone) the line above the buttons says what the exchange came to.
 const spoken=presentation?.cue&&!lightCue(presentation.cue)&&['impact','recovery'].includes(presentation.phase)?presentation.cue.detail:'';
 // Choosing an attacker starts that character's Dice Pool step: say what he brings to it before the choice is made.
 const attackerBrings=(id:string)=>{const v=attackPreview(p,state,id);return v?<small>{diceWords(v.dice)} dice · {v.energy} energy{v.powers.length?` · ${v.powers.map(power=>card(p,power).name).join(', ')} ready`:''}</small>:null;};
 // Hits given up to attrition (Nefarian): each way of doing it is named by what strikes (hit-choices.ts).
 const divided = choices.flatMap(c => { const d = hitDivision(a, c); return d ? [d] : []; });
 const actionLabel = (c: Command) => c.type === 'closeBattle' ? 'Finish combat & continue' : c.type === 'advance' ? advanceLabels[b.stage] ?? 'Continue' : c.type === 'tokens' ? hitDivision(a, c) ? divisionWords(hitDivision(a, c)!).label : 'Bank successful hits' : c.type === 'monster' ? effect ? `Resolve ${b.boss ? 'boss' : 'creature'} effect` : 'Continue to hits' : c.type === 'armor' ? armorWords(liveState.battle ?? b, c)
  : c.type === 'wound' ? `${character(p, c.hero).name.split(' ')[0]} takes a wound${c.pet ? ' on the pet' : ''}`
  : c.type === 'respawn' ? `${character(p, c.hero).name.split(' ')[0]} returns to ${regionName(c.region)}` : commandLabel(p, c);
 // A fight between the factions: who is ahead in the Resolution step, once the armor is used. Nothing to compare while both areas are empty.
 const duelTokens = !!duel && duel.strike.horde + duel.strike.alliance + duel.armor.horde + duel.armor.alliance > 0;
 const duelStands = !duel ? '' : duel.armor.horde + duel.armor.alliance > 0 ? `before armor: ${(['horde', 'alliance'] as const).filter(f => duel.armor[f]).map(f => `${factionLabel(f)} ${duel.armor[f]}`).join(', ')}` : state.variants?.deadlyPvp ? 'each side takes the other’s hits' : duel.loser ? `${factionLabel(duel.loser)} takes ${duel.wounds} ${duel.wounds === 1 ? 'wound' : 'wounds'}` : 'level: no wounds';
 // After the rerolls the opponent's rule looks at the dice: say what it takes from them, or that it takes nothing.
 const afterRerolls = b.kind !== 'pve' ? 'Use Spot and other abilities, then place the hits.' : effect ? `${forecast!.foe}: ${effect}. Spot and other abilities can still change the dice.` : 'These dice give the opponent’s rule nothing to take. Use Spot and other abilities, then place the hits.';
 const phaseGuidance = busy ? 'The dice are in the air. They count once they lie still.'
  : fallen.length ? `${fallenNames.join(' and ')} ${fallen.length > 1 ? 'have' : 'has'} no Health left. A healing power can still keep ${fallen.length > 1 ? 'them' : fallenNames[0]} in the fight; otherwise choose where ${fallen.length > 1 ? 'each returns' : `${fallenNames[0]} returns`}.${waiting ? ` ${waiting} more ${waiting === 1 ? 'wound waits' : 'wounds wait'}.` : ''}`
  : b.stage === 'tokens' && divided.length ? limitNote(divided[0], boss?.name ?? 'The Overlord', divided.length > 1)
  : b.stage === 'reroll' && rerollsBlocked ? `Ghoul blocks normal rerolls. ${skills.length ? 'Use a power or keep the results.' : 'Keep the results to continue.'}`
  : b.stage === 'after-reroll' ? afterRerolls : b.kind === 'pve' ? guidance[b.stage]
  : b.stage === 'attacker' ? 'Factions alternate attackers until every participant has contributed to their own Combat Area.'
  : b.stage === 'defense' ? 'Assign armor to opposing hits, then apply the remaining ranged damage.'
  : b.stage === 'resolution' ? state.variants?.deadlyPvp ? 'Each faction takes wounds equal to the opposing melee and attrition hits.' : 'Compare both factions’ melee and attrition hits. The difference becomes wounds for the weaker side.'
  : b.stage === 'round-end' ? 'Both Combat Areas are cleared. Prepare new dice for the next round.' : guidance[b.stage];

 return <Modal title="Combat" wide className="combat-room player-driven-combat" onClose={close}>
  <div className="combat-toolbar">
   <button className="quiet-button" onClick={close}><Icon name="map" size={16} />Back to map</button>
   <header className="combat-encounter"><EnemyInfo state={state}>{boss || event?.boss ? <BossPortrait id={b.boss!} /> : creature ? <CreatureGlyph type={creature.rule} name={creature.name} /> : <Icon name="swords" size={38} />}<div><span className="sheet-eyebrow">{b.kind === 'pve' ? b.boss ? 'BOSS ENCOUNTER' : b.enemies.length === 1 ? 'SINGLE ENEMY' : `${b.enemies.length} ENEMIES REMAIN` : 'FACTION BATTLE'}</span><h3>{title}</h3><p>{result ? result.title : 'Prepare your hand. Let the dice decide.'}</p></div></EnemyInfo>{b.kind === 'pve' && <dl><div><dt>ATTACK</dt><dd><AnimatedValue value={attack} /></dd></div><div><dt>HEALTH</dt><dd><AnimatedValue value={health} /></dd></div></dl>}</header>
   <span className="combat-region">{regionName(b.region)}<i />ROUND {String(b.round).padStart(2, '0')}</span>
  </div>
  <div className="combat-workbench" style={{ '--die-toss': `${live ? Math.round(DICE_TOSS_MS * live) : QUICK_TOSS_MS}ms`, '--token-step': `${live ? Math.round(TOKEN_STEP_MS * live) : 25}ms` } as CSSProperties}>
   <div className="combat-arena">
    <div className="combat-arena-scroll" ref={arena}>
    <ol className="combat-timeline" aria-label="Combat sequence">{combatSteps.map((label, i) => <li key={label} className={`${i === step ? 'current' : ''} ${i < step ? 'complete' : ''}`} aria-current={i === step ? 'step' : undefined}><span>{i < step ? <Icon name="check" size={13} /> : `0${i + 1}`}</span><b>{b.kind !== 'pve' && i === 2 ? 'Armor & ranged' : label}</b></li>)}</ol>
    <CombatScene state={state} busy={busy} presentation={presentation} live={live} intro={intro && presentation?.bossEntry} enemyHealth={health} />
    {result ? <BattleReport state={state}/> : <section className="combat-dice-table" aria-label="Dice tray" aria-busy={locked} ref={tray}>
     <div className="combat-tray-heading"><span>{shown ? <><HeroPortrait id={shown.heroId} small /><strong>{character(p, shown.heroId).name.split(' ')[0]}</strong><small>{a ? bots.includes(a.heroId) ? 'BOT ROLL' : 'PLAYER ROLL' : 'LAST ROLL'}</small></> : <><Icon name="spark" /><strong>Ready for the next attacker</strong></>}</span><span className="combat-tray-meta">{threat !== undefined && <ThreatLevel value={threat} compact greenEightOnly={!!greenEightOnly} />}<em>{a&&pool&&b.stage==='pool'?`${pool.total} SELECTED · ${Object.values(pool.available).reduce((sum,n)=>sum+n,0)} AVAILABLE`:shown ? `${shown.dice.filter(d => !d.removed).length} D8 ${a ? 'IN PLAY' : 'ROLLED'}` : 'D8 DICE'}</em></span></div>
     {channels.map(channel => {
      const dice = shown?.dice.filter(d => d.color === channel.color) ?? [];
      const marks: RollMark[] = dice.map(d => d.removed ? 'removed' : hit(d) ? 'hit' : 'miss');
      const count = preparing ? preparing.kept[channel.color] : marks.filter(mark => mark === 'hit').length;
      // A reroll leaves the other colors alone. If we missed the command, wait for the whole throw.
      const rolling = busy && (!tossed?.length || dice.some(d => tossed.includes(d.id)));
      const countLabel = preparing ? `${diceCount(count)} prepared` : rolling ? 'rolling' : `${count} rolled hits`;
      const brief = b.kind === 'pve' ? channel.brief : channel.pvpBrief;
      const scored = !rolling && !preparing && dice.length > 0 && dice.every(d => d.removed || d.value > 0);
      return <div key={channel.color} className={`combat-dice-lane ${channel.color}`}>
       <div className="dice-lane-label"><Icon name={channel.icon} size={19} /><strong title={brief}>{channel.title}</strong>
        {scored ? <RollTally marks={marks} hits={count} title={channel.title} /> : <small>{brief}</small>}
       </div>
       <div className="dice-lane-roll" style={{ '--dice': dice.length } as CSSProperties}>
        {dice.length ? dice.map((d, i) => <D8 key={`${shown!.heroId}:${b.round}:${d.id}`} die={d} hit={marks[i] === 'hit'} index={i} delay={landing(d)}
         selected={!!a && selectedIds.includes(d.id)} selectionOrder={selectedIds.indexOf(d.id) + 1 || undefined} source={sourceName(d)}
         omitted={!preparing ? undefined : preparing.omittedIds.has(d.id) ? 'Omitted' : preparing.penalties.includes(d.id) ? 'Equipment' : undefined}
         highlighted={!!inspectedCard && inspectedCard === d.source && !busy}
         disabled={locked || !a || !selectable(d)} animate={!!a && busy && thrown.includes(d.id)}
         onSelect={() => setSelected(ids => ids.includes(d.id) ? ids.filter(id => id !== d.id) : [...ids, d.id])} />)
         : <span className="dice-lane-empty">{!shown ? 'Awaiting dice' : preparing ? `No ${channel.color} dice prepared` : `No ${channel.color} dice`}</span>}
       </div>
       <div className="dice-lane-count" aria-label={`${channel.title}: ${countLabel}`} data-scored={scored && count > 0 || undefined}>
        <b>{rolling ? '…' : <AnimatedValue key={preparing ? 'ready' : 'hits'} value={count} />}</b>
        <small>{preparing ? 'D8' : !rolling && count === 1 ? 'HIT' : 'HITS'}</small>
       </div>
      </div>;
     })}
     <div className="combat-tray-note">{nextOdds && nextOdds.thrown && a
      ? <RollOdds odds={nextOdds} threat={a.threat} greenEightOnly={greenEightOnly}/>
      : <span><Icon name="target" size={13} />{shown ? `${shown.threat}+ scores a hit${greenEightOnly ? ' · green needs 8' : ''}` : 'One success = one hit'}</span>}<span>{a ? `${rerollsBlocked?'Normal rerolls blocked by Ghoul':`Rerolls ${remaining}`} · Attrition ${Math.max(0, a.attrition)}${activeHero?.curse ? ` · Curse −${activeHero.curse} on both` : ''}` : 'Hits are counted automatically'}</span></div>
    </section>}
   <aside className="combat-ledger" aria-label="Battle totals">
    <div className={`combat-board-row ${duel ? 'versus' : ''}`} ref={board}>{(['horde', 'alliance'] as const).filter(f => b.kind !== 'pve' || f === b.first).map(f => {
     return <CombatArea key={f} battle={b} side={f} deadlyPvp={state.variants?.deadlyPvp} forecast={forecast && f === forecast.side ? { round: forecast, lines: forecastLines(forecast), note: forecastNote(p, forecast) || carryWords(forecast) } : undefined} />;
    })}</div>
    {duelTokens && duel && <p className="combat-versus" role="status"><Icon name="swords" size={13} /><span>Melee + attrition: <b>Horde {duel.strike.horde}</b> · <b>Alliance {duel.strike.alliance}</b></span><em>{duelStands}</em></p>}
    <div className="combat-party"><h4>In this battle</h4>{b.participants.map(id => {
     const h = state.heroes.find(h => h.id === id)!, max = capacity(p, h);
     return <div key={id} className={`${a?.heroId === id ? 'active' : ''} ${b.defeated.includes(id) ? 'defeated' : ''}`}><HeroPortrait id={id} small /><span><strong>{character(p, id).name.split(' ')[0]}</strong><small>{factionLabel(faction(p, id))} · {bots.includes(id) ? 'BOT' : 'PLAYER'}{b.defeated.includes(id) ? ' · defeated' : b.acted.includes(id) ? ' · rolled' : ''}</small><span className="combat-hero-vitals"><i><Icon name="heart" size={11} /><AnimatedValue value={h.health} />/{max.health}</i><i><Icon name="bolt" size={11} /><AnimatedValue value={h.energy} /></i>{h.curse > 0 && <i><ConditionToken kind="curse" />Curse {h.curse}</i>}{h.stun > 0 && <i><ConditionToken kind="stun" />Stun {h.stun}</i>}</span></span>{a?.heroId === id && <i className="combat-turn-dot" />}</div>;
    })}</div>
    <CombatLoadout state={state}/>
    {rule && <details className="combat-enemy-rule"><summary>Encounter rule <Icon name="help" size={14} /></summary><p><RulesText>{rule}</RulesText></p></details>}
    {!!history.length && <details className="combat-roll-history"><summary>Roll history · {history.length}</summary>{[...history].reverse().map(r => <div key={`${r.round}:${r.attack.heroId}`}><strong>R{r.round} · {character(p, r.attack.heroId).name.split(' ')[0]}</strong><span>{r.attack.dice.map(d => <i key={d.id} className={`${d.color} ${d.removed ? 'removed' : ''}`}>{d.value || '—'}</i>)}</span></div>)}</details>}
   </aside>
    </div>
   </div>
    <section className="combat-decisions" aria-label="Combat decisions" aria-busy={locked}>
     <div className="combat-decision-heading"><h4>Character sheet</h4><span>{botResponsePending?'Your reaction':b.stage==='over'?'Review the outcome':actingBot?'Bot turn':busy?'Rolling':presentation?.busy?'Battle in motion':autoStep?'Continues by itself':!legal.length?'Watching':'Your decision'}{powerCount?` · ${powerCount} ${powerCount===1?'power':'powers'} to use`:''}</span></div>
     <CombatCharacterSheet state={state} skills={skills} dice={selectedIds} send={send} busy={locked} bots={bots} takeBack={takeBack} onInspectCard={inspectCard}>
     <div className="combat-phase-note"><div key={`${b.round}:${b.stage}`} className="phase-copy"><span className="sheet-eyebrow">{b.stage === 'over' ? 'BATTLE COMPLETE' : actingBot ? 'BOT TURN' : 'CURRENT STEP'}</span><h4>{result?result.title:busy?'Rolling':fallen.length?`${fallenNames.join(' and ')} ${fallen.length>1?'have':'has'} fallen`:b.stage==='after-reroll'&&(b.kind!=='pve'||!effect)?'After rerolls':phaseLabel[b.stage]}</h4><p>{phaseGuidance}</p></div><span className={`combat-live-status ${automationPending || locked ? 'running' : ''}`} role="status"><i />{stateText}</span></div>
     <div className="combat-command-body">
     {a && pool && b.stage === 'pool' && roll && poolShown && <fieldset className="combat-pool-builder" disabled={locked}>
      <legend>Choose your dice pool</legend>
      <div>{channels.map(({color}) => {
       const value = pool.kept[color], max = pool.maximum[color];
       const adjust = (n: number) => setOmit(v => ({ ...v, [color]: pool.available[color] - Math.max(0, Math.min(max, Math.floor(n) || 0)) }));
       return <div className={`pool-stepper ${color}`} key={color}>
        <span>{color} <small>of {pool.available[color]}</small></span>
        <button type="button" disabled={!value} aria-label={`Remove one ${color} die`} onClick={() => adjust(value - 1)}>−</button>
        <input aria-label={`Roll ${color} dice`} type="number" min={0} max={max} value={value} onChange={e => adjust(Number(e.target.value))} />
        <button type="button" disabled={value >= max} aria-label={`Add one ${color} die`} onClick={() => adjust(value + 1)}>+</button>
       </div>;
      })}</div>
      <p><strong>{pool.total} D8 selected</strong> · Rerolls {remaining}{rerollsBlocked && ' (Ghoul)'} · Attrition {Math.max(0,a.attrition)}</p>
      {!!pool.penalties.length && <p>{diceCount(pool.penalties.length)} removed by equipment before this pool.</p>}
      {activeHero && impaired && (pool.total < activeHero.stun*2
       ? <p className="combat-pool-danger" role="status">Stun requires {activeHero.stun*2} dice. Confirming this pool defeats {character(p,activeHero.id).name.split(' ')[0]} immediately.</p>
       : <p>Stun / Curse: choose {diceCount(Math.min(pool.total,activeHero.stun*2+activeHero.curse))} to remove before rolling.</p>)}
     </fieldset>}
     {(forecast || duelTokens || spoken) && <p className={`combat-standing ${spoken ? 'spoken' : ''}`} aria-hidden="true"><Icon name={duel ? 'swords' : 'target'} size={13} /><span>{spoken || (forecast ? forecastSentence(forecast) : `Melee + attrition: Horde ${duel!.strike.horde} · Alliance ${duel!.strike.alliance} · ${duelStands}`)}</span></p>}
     {fallen.length > 0 && <p className="combat-warning" role="alert"><Icon name="heart" size={14} /><span><b>{fallenNames.join(' and ')} {fallen.length > 1 ? 'have' : 'has'} fallen.</b> Heal now with a power, or choose where {fallen.length > 1 ? 'each returns' : `${fallenNames[0]} returns`}: a fallen character leaves this fight.{waiting ? ` ${waiting} more ${waiting === 1 ? 'wound waits' : 'wounds wait'} to be assigned.` : ''}</span></p>}
     {result && <div className="combat-outcome" role="status" aria-label="Combat outcome"><strong>{result.title}</strong><ul>{result.lines.map(line => <li key={line}>{line}</li>)}</ul><p>{outcomeNext(p, state)}</p></div>}
     {wounds.length > 0 && <div className="combat-wound-choices" role="group" aria-label="Who takes the wound">{(['horde', 'alliance'] as const).filter(f => wounds.some(w => w.side === f)).map(f => <section key={f}>
      <h5><Icon name="heart" size={13} /><b>{b.wounds[f]}</b> {b.wounds[f] === 1 ? 'wound' : 'wounds'} to assign{b.kind !== 'pve' ? ` · ${factionLabel(f)}` : ''}</h5>
      <div>{wounds.filter(w => w.side === f).map(w => <button key={`${w.hero}:${w.command.pet ?? ''}`} type="button" className={`quiet-button combat-wound-choice ${w.falls ? 'falls' : ''}`} disabled={locked} aria-label={actionLabel(w.command)} aria-description={woundWords(p, w)} onClick={() => send(w.command)}>
       <HeroPortrait id={w.hero} small /><span><strong>{character(p, w.hero).name.split(' ')[0]}</strong><small>{woundWords(p, w)}</small></span>
       <i className="combat-wound-pips" aria-hidden="true">{Array.from({ length: Math.max(w.capacity, w.health) }, (_, i) => <i key={i} className={i < w.after ? 'held' : i < w.health ? 'lost' : 'spent'} />)}</i>
      </button>)}</div>
     </section>)}</div>}
     <div className={`combat-action-row${usable('reroll') ? ' combat-reroll-row' : ''}`}>
      {rollCommand && <button className="gold-button combat-roll-button" disabled={locked} onClick={() => send(rollCommand)}><Icon name="spark" />{activeHero&&(activeHero.stun||activeHero.curse)>0?'Confirm pool · ':'Roll '}{pool?.total} D8 <Icon name="arrow" size={16} /></button>}
      {rollCommand&&!poolShown&&<button type="button" className="quiet-button combat-pool-toggle" disabled={locked} onClick={()=>setPoolOpen(true)}>Roll fewer dice</button>}
      {rollCommand && poolShown && (poolOpen || Object.values(omit).some(Boolean)) &&
       <button type="button" className="quiet-button combat-pool-toggle" disabled={locked}
        onClick={() => { setOmit({ red: 0, blue: 0, green: 0 }); setPoolOpen(false); }}>Reset pool</button>}
      {botResponsePending&&<button className="gold-button" disabled={locked||!onPassHumanWindow} onClick={onPassHumanWindow}>Pass · continue bot turn</button>}
      {usable('reroll') && <><button className="gold-button" disabled={!canReroll || locked} onClick={() => { send({ type: 'reroll', dice: selectedIds }); setSelected([]); }}><Icon name="reset" />Reroll selected ({selectedIds.length})</button><button className="quiet-button" disabled={locked || !misses.length} title={misses.length ? undefined : 'No miss is left that can be rolled again'} onClick={() => setSelected(misses.slice(0, remaining).map(d => d.id))}>Select misses</button></>}
      {extraRerolls.map(r => { const choice = trayChoice(r, selectedIds); return <button key={`${r.card}:${r.ability}`} className="gold-button combat-extra-reroll" disabled={!choice || locked} title={choice ? `Roll the selected dice again with ${r.name}` : `Select ${trayLimit(r)} in the tray`} onClick={() => { if (choice) { send(choice); setSelected([]); } }}><Icon name="reset" />{r.name} · reroll selected ({selectedIds.length})<small>does not spend a reroll</small></button>; })}
      {usable('penalty') && <button className="gold-button" disabled={selectedDice.length !== penaltyCount || locked} onClick={() => send({ type: 'penalty', dice: selectedIds })}>Remove {selectedIds.length} / {diceCount(penaltyCount)} & roll</button>}
      {!!selectedIds.length && !usable('reroll') && <button className="quiet-button" disabled={locked} onClick={() => setSelected([])}>Clear selection</button>}
      {choices.map(c => <button key={JSON.stringify([state.turn, b.round, b.stage, c])} className={c.type === 'attacker' ? 'gold-button combat-attacker-choice' : c.type === 'closeBattle' || onlyStep || keepOnly && c.type === 'advance' || c.type === 'respawn' && respawnChoices === 1 ? 'gold-button' : c.type === 'respawn' ? 'quiet-button combat-return-choice' : hitDivision(a, c) ? 'quiet-button combat-hit-division' : 'quiet-button'} disabled={locked} onClick={() => send(c)}>{hitDivision(a, c) && <span className="hit-division-chips" aria-hidden="true">{Array.from({ length: hitDivision(a, c)!.strike.ranged }, (_, i) => <i key={`r${i}`} className="combat-die-chip blue" />)}{Array.from({ length: hitDivision(a, c)!.strike.melee }, (_, i) => <i key={`m${i}`} className="combat-die-chip red" />)}</span>}{actionLabel(c)}{c.type === 'respawn' && <small>{p.regions.find(r => r.id === c.region)?.graveyard ? 'Graveyard' : 'Starting region'} · with 1 health and 1 energy{(() => { /* The board is behind the combat room: say how far the place is from where the character fell. */ const from = state.heroes.find(h => h.id === c.hero)?.location, far = from ? distances(p, from)[c.region] : undefined; return far === undefined ? '' : far === 0 ? ' · right here' : ` · ${far} ${far === 1 ? 'region' : 'regions'} from ${regionName(from!)}`; })()}</small>}{c.type === 'attacker' && attackerBrings(c.hero)}{c.type === 'tokens' && hitDivision(a, c) && <small>{divisionWords(hitDivision(a, c)!).detail}</small>}{c.type === 'advance' && c.targets && <small>{state.enemies.find(e => e.id === c.targets?.[0])?.color} enemies first</small>}{c.type === 'loot' && c.discard && <small>Discard {pretty(card(p, c.discard).name)}</small>}{c.type === 'monster' && !!c.unequip?.length && <small>{c.unequip.map(id => card(p, id).name).join(', ')}</small>}</button>)}
      {!legal.length && <p className="muted">{automationPending ? 'The bot is making its move.' : 'Waiting for the player or bot making this decision.'}</p>}
     </div>
     {usable('reroll') && !locked && <div className="combat-selection">
      <p className="dice-selection-help" role="status">{nextOdds && nextOdds.risked > 0 && <b className="reroll-risk">{hitCount(nextOdds.risked)} at risk. </b>}{rerollLine}{extraNote && `${/[.!?]$/.test(rerollLine) ? '' : '.'} ${extraNote}`}</p>
      {!!selectedIds.length && <button type="button" onClick={() => setSelected([])}>Clear selection</button>}
     </div>}
     {!usable('reroll') && !usable('penalty') && !!extraRerolls.length && !locked && <p className="dice-selection-help" role="status">{selectedIds.length ? `${selectedIds.length} selected. ` : 'Click dice to select them. '}{extraNote}</p>}
     {usable('penalty') && !locked && <p className="dice-selection-help" role="status">{selectedIds.length === penaltyCount ? `${diceCount(penaltyCount)} selected. Confirm removal to roll the remaining dice.` : selectedIds.length > penaltyCount ? `Deselect ${diceCount(selectedIds.length - penaltyCount)} to confirm Stun / Curse losses.` : `Select ${diceCount(penaltyCount - selectedIds.length)} to complete your Stun / Curse losses.`}</p>}
     </div>
     </CombatCharacterSheet>
    </section>

  </div>
  <footer className="combat-room-footer">{controls}<div><span>{!bots.length ? 'Every decision is yours and waits for confirmation.' : resolve ? 'Bots play automatically. Every player decision waits for confirmation.' : 'Bots paused. Your decisions remain manual.'}</span>{!resolve && <button className="quiet-button" disabled={!botReady || locked} onClick={botStep}>Step bot <Icon name="arrow" size={14} /></button>}</div></footer>
 </Modal>;
}
