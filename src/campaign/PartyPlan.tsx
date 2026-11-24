import { BASE_PACK as p } from '../data/base';
import type { Counsel, TargetOption } from '../ai/council';
import { BOUNTY, ENERGY_USES, ORDER_MODES, postOf, PREPARE, STANCES, warPost, type EnergyUse, type OrderMode, type Orders, type Stance } from '../ai/orders';
import { Icon } from '../components';
import { capacity, character, listed } from '../rules/common';
import type { GameView } from '../rules/view';
import { regionName } from './event-text';
import { factionLabel, HeroPortrait } from './parts';
import { ENERGY_WORDS, ORDER_WORDS, STANCE_WORDS } from './party-plan';

const first = (id: string) => character(p, id).name.split(' ')[0];
const TABLE_WORDS = { war: 'War', bounty: 'Bounty', token: 'Kazzak' } as const;
/**
 * What the table has put up for the whole party to do together (24. 11. 2026.): a War to hold, a bounty to collect. The request:
 * "when there is a War the player should be able to tell the bot: we do this now; if the opponent has a bounty, an option
 * opens for that". Each is one line at the head of the council with one button: it names the objective for the allies best
 * placed for it, and says what is left for the player's own character to do.
 */
interface Situation { id: string; kind: 'war' | 'bounty'; title: string; text: string; action: string; agreed: boolean; sets: Record<string, string>; region?: string; warnings: string[] }
function situations(state: GameView, orders: Orders, counsel: Counsel[] | undefined, allies: GameView['heroes']): Situation[] {
 const out: Situation[] = [], side = state.faction, foes = factionLabel(side === 'horde' ? 'alliance' : 'horde');
 /** What the council offers an ally that goes its own way: the banner's buttons name objectives under that agreement. */
 const options = (id: string) => counsel?.find(c => c.hero === id)?.targets.alone ?? [];
 for (const war of state.wars ?? []) {
  const name = p.events.find(e => e.id === war.id)?.name ?? 'The War', [a, b] = war.regions;
  const can = (id: string, region: string) => options(id).find(t => t.key === warPost(war.id, region));
  // Who goes where: the pair of allies with the fewest Travel actions between them; with one ally, its nearer region.
  // A region whose blue creatures the ally cannot clear counts as far away: it is offered last, and said.
  let best: { sets: Record<string, string>; cost: number; warnings: string[] } | undefined;
  const far = (t: TargetOption) => t.travel! + (t.warning ? 20 : 0);
  for (const x of allies) for (const y of allies) {
   if (x.id === y.id) continue; const tx = can(x.id, a), ty = can(y.id, b); if (!tx || !ty) continue;
   const cost = far(tx) + far(ty); if (!best || cost < best.cost) best = { sets: { [x.id]: tx.key, [y.id]: ty.key }, cost, warnings: [tx.warning, ty.warning].filter((v): v is string => !!v) };
  }
  if (!best) for (const x of allies) for (const region of war.regions) { const t = can(x.id, region); if (t && (!best || far(t) < best.cost)) best = { sets: { [x.id]: t.key }, cost: far(t), warnings: t.warning ? [t.warning] : [] }; }
  if (!best) continue;
  const held = Object.entries(best.sets).map(([id, key]) => `${first(id)} holds ${regionName(postOf(key)!.region)}`), open = war.regions.find(r => !Object.values(best!.sets).some(key => postOf(key)!.region === r));
  out.push({ id: war.id, kind: 'war', title: name, region: open ?? a,
   text: `Hold ${regionName(a)} and ${regionName(b)} until the ${foes}’s turn ends: ${war.reward.xp} XP and ${war.reward.gold} gold for ${war.perHero ? 'each of your characters' : 'your faction to share'}${war.weakReward && war.weakReward.xp !== war.reward.xp ? ` (${war.weakReward.xp} XP while your faction is the weaker)` : ''}.`,
   action: `${listed(held)}${open ? ` · you take ${regionName(open)}` : ''}`, sets: best.sets, warnings: best.warnings, agreed: Object.entries(best.sets).every(([id, key]) => orders[id]?.mode !== 'follow' && orders[id]?.target === key) });
 }
 for (const w of state.world ?? []) {
  if (p.events.find(e => e.id === w.id)?.script !== 'bounty') continue;
  const foe = state.heroes.find(h => w.tokens.includes(h.id) && character(p, h.id).faction !== side), own = state.heroes.find(h => w.tokens.includes(h.id) && character(p, h.id).faction === side);
  if (!foe) continue;
  const key = `${BOUNTY}${foe.id}`, hunters = allies.filter(h => options(h.id).some(t => t.key === key));
  const warning = own ? ` The bounty on your side is on ${first(own.id)}: keep ${own.id === foe.id ? 'him' : first(own.id)} out of a PvP fight ${first(own.id)} could lose.` : '';
  out.push({ id: w.id, kind: 'bounty', title: `Bounty on ${character(p, foe.id).name}`, region: foe.location,
   text: `Defeat ${first(foe.id)} in PvP and every one of your characters gains 3 XP. ${first(foe.id)} is in ${regionName(foe.location)}.${warning}`,
   action: hunters.length ? `${listed(hunters.map(h => first(h.id)))} ${hunters.length === 1 ? 'goes' : 'go'} after ${first(foe.id)}` : '', sets: Object.fromEntries(hunters.map(h => [h.id, key])), warnings: [], agreed: hunters.length > 0 && hunters.every(h => orders[h.id]?.mode !== 'follow' && orders[h.id]?.target === key) });
 }
 return out;
}

/** An objective in two lines: what it is, and with whom, how far and at what risk. The council writes them as one line. */
function targetWords(t: TargetOption, name: string) {
 if (t.own) return { title: `${name}’s choice`, detail: t.text };
 if (t.prepare) return { title: 'Rest and resupply', detail: t.text };
 // "Holds Hearthglen for The Andorhal War (1 Travel away), with Shailara in Ruins of Andorhal": the region first, the rest below.
 const post = t.table === 'war' ? /^Holds (.*?) for (.*?) \((.*?)\), (.*)$/.exec(t.text) : null;
 if (post) return { title: `Hold ${post[1]}`, detail: `${post[2]} · ${post[4]} · ${post[3]}` };
 const [title, ...rest] = t.text.split(' · ');
 return { title, detail: rest.join(' · ') };
}

/**
 * The council before a faction's turn. Each bot beside the player says what it would do if it went its own way, if it came
 * with the player's character, and if the player came with it; the player chooses one for each, and the bots keep to it
 * (ai/orders.ts). The lines are the planner's own plans under each agreement (ai/council.ts), and looking at one shows
 * its region on the map behind the panel.
 *
 * Under each ally, "Objective and tactics" holds what else can be agreed: which objective the ally goes for (its own choice,
 * one of the fights within reach, or no fight this turn), how ready it is to take a fight, and how freely it spends energy
 * in one. The line of the agreement in force says what the ally then does, with all of that counted in.
 */
export default function PartyPlan({ state, orders, counsel, ask, holding, onChoose, onTarget, onTactics, onLook, onAsk, onPlay, onAlliesFirst }: {
 state: GameView; orders: Orders; counsel?: Counsel[];
 /** Whether the council opens by itself before every turn. */
 ask: boolean; onAsk: (on: boolean) => void;
 /** The player's own characters still have actions: the allies wait for them unless told to go first. */
 holding: boolean;
 onChoose: (heroes: string[], mode: OrderMode) => void;
 /** Name an ally's objective: one of the keys the council offers, or '' for the ally's own choice. */
 onTarget?: (hero: string, key: string) => void;
 onTactics?: (hero: string, change: { stance?: Stance; energy?: EnergyUse }) => void;
 /** The region and the character an option is about, for the map; nothing when the pointer leaves. */
 onLook: (look?: { region: string; hero: string }) => void;
 onPlay: () => void; onAlliesFirst?: () => void;
}) {
 const allies = state.heroes.filter(h => orders[h.id] && character(p, h.id).faction === state.faction);
 const partners = [...new Set(allies.flatMap(h => orders[h.id].partners))];
 const you = listed(partners.map(first));
 const table = situations(state, orders, counsel, allies);
 // Agreeing to one names it for the allies it concerns; an ally told to come along is first told to go its own way, since one that follows has no objective of its own.
 const agree = (v: Situation) => { const ids = Object.keys(v.sets), following = ids.filter(id => orders[id]?.mode === 'follow'); if (following.length) onChoose(following, 'alone'); for (const id of ids) onTarget?.(id, v.sets[id]); };
 return <div className="dialog-content party-plan">
  <header className="party-plan-intro"><span className="sheet-eyebrow">{factionLabel(state.faction)} · turn {state.turn} · before you play</span><h3>Who goes where?</h3>
   <p>Agree with your {allies.length === 1 ? 'ally' : 'allies'} before you play. The plan holds until you change it under <b>Party plan</b>.</p></header>
  {allies.length > 1 && <div className="party-plan-presets" role="group" aria-label="One plan for every ally">{ORDER_MODES.map(mode => <button key={mode} type="button" className="quiet-button" aria-pressed={allies.every(h => orders[h.id].mode === mode)} onClick={() => onChoose(allies.map(h => h.id), mode)}><Icon name={ORDER_WORDS[mode].icon} size={14} />{mode === 'alone' ? 'All alone' : mode === 'follow' ? 'All with me' : 'They lead'}</button>)}</div>}
  {table.length > 0 && <section className="party-plan-table" aria-label="On the table now"><span className="sheet-eyebrow">On the table now</span>
   <ul>{table.map(v => <li key={v.id} className={`${v.kind} ${v.agreed ? 'agreed' : ''}`} onPointerEnter={() => v.region && onLook({ region: v.region, hero: Object.keys(v.sets)[0] ?? allies[0].id })} onPointerLeave={() => onLook()}>
    <Icon name={v.kind === 'war' ? 'swords' : 'target'} size={18} />
    <div><strong>{v.title}</strong><p>{v.text}</p>{v.action && <small>{v.agreed ? 'Agreed: ' : 'Together: '}{v.action}.</small>}{v.warnings.map(w => <small key={w} className="warning">{w}</small>)}</div>
    {v.action && <button type="button" className={v.agreed ? 'quiet-button' : 'gold-button'} disabled={v.agreed || !onTarget} onClick={() => agree(v)}>{v.agreed ? <><Icon name="check" size={14} />Agreed</> : v.kind === 'war' ? 'Hold it together' : 'Go after him'}</button>}
   </li>)}</ul></section>}
  <ul className="party-plan-allies">{allies.map(h => {
   const d = character(p, h.id), cap = capacity(p, h), said = counsel?.find(c => c.hero === h.id), order = orders[h.id], chosen = order.mode, name = first(h.id);
   // What can be named under the agreement in force, and what is: an objective that has left the board is no longer named.
   const offered = chosen === 'follow' ? undefined : said?.targets[chosen], named = offered?.some(t => t.key === order.target) ? order.target! : '';
   const stance = order.stance ?? 'steady', energy = order.energy ?? 'normal', picked = offered?.find(t => t.key === named);
   const brief = [chosen === 'follow' ? `Where ${partners.length > 1 ? you : 'you'} go` : picked ? targetWords(picked, name).title : `${name}’s choice`, STANCE_WORDS[stance].label, `Energy: ${ENERGY_WORDS[energy].label.toLowerCase()}`].join(' · ');
   const custom = !!named || stance !== 'steady' || energy !== 'normal';
   return <li key={h.id}>
    <div className="party-plan-ally"><HeroPortrait id={h.id} small /><span><strong>{d.name}</strong><small>{d.classId} · level {h.level} · {regionName(h.location)}</small></span>
     <span className="party-plan-vitals"><i><Icon name="heart" size={12} />{h.health}/{cap.health}</i><i><Icon name="bolt" size={12} />{h.energy}/{cap.energy}</i><i><Icon name="coins" size={12} />{h.gold}</i></span></div>
    <div className="party-plan-options" role="radiogroup" aria-label={`Plan for ${first(h.id)}`}>{ORDER_MODES.map(mode => {
     const words = ORDER_WORDS[mode], proposal = said?.proposals.find(v => v.mode === mode), look = () => onLook(proposal?.region ? { region: proposal.region, hero: h.id } : undefined);
     return <button key={mode} type="button" role="radio" aria-checked={chosen === mode} className={`party-plan-option ${mode} ${chosen === mode ? 'chosen' : ''}`}
      onClick={() => onChoose([h.id], mode)} onPointerEnter={look} onPointerLeave={() => onLook()} onFocus={look} onBlur={() => onLook()}>
      <span className="party-plan-mark" aria-hidden="true"><Icon name={words.icon} size={16} /></span>
      <span className="party-plan-words"><strong>{mode === 'follow' ? `Come with ${partners.length > 1 ? you : 'me'}` : mode === 'lead' ? `Lead, ${partners.length > 1 ? 'we follow' : 'I follow'}` : words.label}{said?.suggested === mode && <em>{first(h.id)} suggests</em>}</strong>
       <small>{proposal ? proposal.text : counsel ? words.note : `${first(h.id)} is thinking it over…`}</small></span>
     </button>;
    })}</div>
    <details className={`party-plan-more ${custom ? 'custom' : ''}`} open={custom || undefined}>
     <summary><Icon name="target" size={14} /><b>Objective and tactics</b><span>{brief}</span></summary>
     {chosen === 'follow' ? <p className="party-plan-note">{name} goes where {partners.length > 1 ? you : 'your character'} goes and fights what {partners.length > 1 ? 'they fight' : 'he fights'}: the objective is yours to choose by moving.</p>
      : offered ? <div className="party-plan-targets" role="radiogroup" aria-label={`Objective for ${name}`}>{offered.map(t => {
       const words = targetWords(t, name), look = () => onLook(t.region ? { region: t.region, hero: h.id } : undefined);
       return <button key={t.key || 'own'} type="button" role="radio" aria-checked={named === t.key} className={`party-plan-target ${named === t.key ? 'chosen' : ''} ${t.key === PREPARE ? 'prepare' : ''}`} disabled={!onTarget}
        onClick={() => onTarget?.(h.id, t.key)} onPointerEnter={look} onPointerLeave={() => onLook()} onFocus={look} onBlur={() => onLook()}>
        <strong>{words.title}{t.table && <em className="table">{TABLE_WORDS[t.table]}</em>}{t.risk && !t.own && <em className={t.risk}>{t.risk} risk</em>}</strong><small>{words.detail.replace(/ · (low|moderate|high) risk( together)?$/, t.own ? '$&' : '')}</small>{t.warning && <small className="warning">{t.warning}</small>}
       </button>;
      })}</div> : null}
     <div className="party-plan-tactics">
      <div role="radiogroup" aria-label={`Risk for ${name}`}><span>Risk</span>{STANCES.map(v => <button key={v} type="button" role="radio" aria-checked={stance === v} disabled={!onTactics} title={`${STANCE_WORDS[v].label}: ${name} ${STANCE_WORDS[v].note}.`} onClick={() => onTactics?.(h.id, { stance: v })}>{STANCE_WORDS[v].label}</button>)}</div>
      <div role="radiogroup" aria-label={`Energy for ${name}`}><span>Energy</span>{ENERGY_USES.map(v => <button key={v} type="button" role="radio" aria-checked={energy === v} disabled={!onTactics} title={`${ENERGY_WORDS[v].label}: in a fight ${name} ${ENERGY_WORDS[v].note}.`} onClick={() => onTactics?.(h.id, { energy: v })}>{ENERGY_WORDS[v].label}</button>)}</div>
      <p className="party-plan-note">{STANCE_WORDS[stance].label}: {name} {STANCE_WORDS[stance].note}. In a fight {name} {ENERGY_WORDS[energy].note}.</p>
     </div>
    </details>
   </li>;
  })}</ul>
  <footer className="party-plan-foot">
   <label className="party-plan-ask"><input type="checkbox" checked={ask} onChange={e => onAsk(e.target.checked)} />Ask me before every turn</label>
   <span className="party-plan-actions">{holding && onAlliesFirst && <button type="button" className="quiet-button" title="Your allies act before your own characters this turn" onClick={onAlliesFirst}>Allies first</button>}
    <button type="button" className="gold-button" autoFocus onClick={onPlay}>Play the turn<Icon name="arrow" size={15} /></button></span>
  </footer>
 </div>;
}
