import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../data/base';
import { character, RULES_REVISION, shuffle } from '../rules/common';
import { Shuffle } from 'lucide-react';
import { createGame } from '../rules/game';
import type { Setup, Variants } from '../rules/model';
import { Icon } from '../components';
import { HeroPortrait, factionLabel } from './parts';
import { BossPortrait } from './design-system';
import { bossRuleText } from './event-text';
import { FactionCrest } from './Art';
import { QuestSetupPreview } from './QuestReveal';
import { counterOf } from './scan-assets';

export function setupErrors(setup: Setup, count: number): string[] {
 const defs = setup.roster.map(id => p.characters.find(c => c.id === id));
 const errors: string[] = [];
 if (setup.roster.length !== count || ![4, 6].includes(count)) errors.push(`Choose exactly ${count} characters.`);
 if (defs.some(c => !c)) errors.push('Choose a valid character for every seat.');
 if (new Set(defs.map(c => c?.classId)).size !== defs.length) errors.push('Each class may appear only once across both factions.');
 for (const side of ['horde', 'alliance']) if (defs.filter(c => c?.faction === side).length !== count / 2) errors.push(`${factionLabel(side)} needs ${count / 2} characters.`);
 if (!Number.isInteger(setup.seed) || setup.seed < 1 || setup.seed > 0xffffffff) errors.push('Use a seed between 1 and 4294967295.');
 if (!p.overlords.some(o => o.id === setup.overlord)) errors.push('Choose an Overlord.');
 return errors;
}

const reviewTabs = ['Overview', 'Starting quests', 'Shuffle'] as const;
/** The two ways a campaign ends: the rulebook's standard ending, and its variant without the final battle (page 37). */
const ENDINGS = [
 { overlordOnly: false, icon: 'swords', title: 'Final battle after turn 30', copy: 'Defeat the Overlord first or face the other faction in one last battle.' },
 { overlordOnly: true, icon: 'crown', title: 'Defeat the Overlord', copy: 'Keep playing until the Overlord falls. The track restarts after turn 30.' },
] as const;
const STEPS = ['Table', 'Characters', 'Overlord', 'Ready to play'] as const, SIDES = ['horde', 'alliance'] as const;
/** Who plays the heroes: the player one of them, the player a whole faction (added 21 Nov 2026), or the player all of them. */
export type Control = 'hero' | 'faction' | 'all';
const CONTROLS: { id: Control; title: string; tag: string }[] = [
 { id: 'hero', title: 'One hero', tag: 'AI companions' },
 { id: 'faction', title: 'One faction', tag: 'AI opponents' },
 { id: 'all', title: 'Every hero', tag: 'No AI' },
];
/** The party a table size begins with: three or two characters per faction of the standard roster. */
const partyOf = (n: 4 | 6) => n === 6 ? DEFAULT_SETUP.roster : [...DEFAULT_SETUP.roster.slice(0, 2), ...DEFAULT_SETUP.roster.slice(3, 5)];
const newSeed = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 1;

/** Keep the player's picks, then fill empty seats with unused classes. This never advances the campaign shuffle. */
function fillParty(count: 4 | 6, keep: readonly string[]) {
 const taken = new Set(keep.map(id => character(p, id).classId));
 const candidates = shuffle({ rng: newSeed() }, p.characters);
 return SIDES.flatMap(side => {
  const heroes = keep.filter(id => character(p, id).faction === side);
  for (const hero of candidates) {
   if (heroes.length === count / 2) break;
   if (hero.faction !== side || taken.has(hero.classId)) continue;
   heroes.push(hero.id);
   taken.add(hero.classId);
  }
  return heroes;
 });
}

/** A custom group of radio buttons has one tab stop. Arrow keys select as well as focus. */
function navigateRadio(event: KeyboardEvent<HTMLDivElement>) {
 const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role=radio]')];
 const index = options.indexOf(event.target as HTMLButtonElement);
 if (index < 0) return;
 let next: number;
 switch (event.key) {
  case 'ArrowLeft': case 'ArrowUp': next = (index + options.length - 1) % options.length; break;
  case 'ArrowRight': case 'ArrowDown': next = (index + 1) % options.length; break;
  case 'Home': next = 0; break;
  case 'End': next = options.length - 1; break;
  default: return;
 }
 event.preventDefault();
 options[next].focus();
 options[next].click();
}
/** A row of counters, the Horde's first: the party as it will stand on the board. */
const Party = ({ ids, className, mine }: { ids: readonly string[]; className: string; mine?: readonly string[] }) => <span className={className} aria-hidden="true">{SIDES.map(side => <span key={side} className={side}>{ids.filter(id => character(p, id).faction === side).map(id => <img key={id} className={mine && !mine.includes(id) ? 'ai' : undefined} src={counterOf(id)} alt="" draggable={false}/>)}</span>)}</span>;

/**
 * The New campaign wizard. `onStart` receives the setup, the character the table opens on, and the characters the AI plays:
 * all but one, the opposing faction, or none, as the player chose under "Who controls the heroes".
 */
type StartCampaign = (setup: Setup, human: string, bots: string[]) => void;
export default function CampaignSetup({ onStart, onCancel, existing = false, initialHero = DEFAULT_SETUP.roster[0] }: { onStart: StartCampaign; onCancel: () => void; existing?: boolean; initialHero?: string }) {
 const [step, setStep] = useState(0), [count, setCount] = useState<4 | 6>(6), [roster, setRoster] = useState(DEFAULT_SETUP.roster), [boss, setBoss] = useState(DEFAULT_SETUP.overlord), [seed, setSeed] = useState(() => String(newSeed())), [control, setControl] = useState<Control>('hero'), [side, setSide] = useState<typeof SIDES[number]>(() => character(p, initialHero).faction), [human, setHuman] = useState(initialHero);
 const [lastDraft, setLastDraft] = useState<{ roster: string[]; human: string }>();
 // How the campaign ends is the player's choice. The rulebook's own ending comes first: one final PvP battle when turn 30 ends
 // with the Overlord still standing. Until 20. 11. 2026 every new campaign silently used the variant from page 37 instead.
 const [variants, setVariants] = useState<Variants>({ overlordOnly: false, rules: RULES_REVISION });
 const [reviewTab, setReviewTab] = useState(0);
 const heading = useRef<HTMLHeadingElement>(null), reviewButtons = useRef<(HTMLButtonElement | null)[]>([]);
 const reviewId = useId();
 const setup = { seed: Number(seed), roster, overlord: boss, variants }, errors = setupErrors(setup, count), humanId = roster.includes(human) ? human : roster[0];
 const preview = useMemo(() => {
  if (step !== 3 || setupErrors({ seed: Number(seed), roster, overlord: boss }, count).length) return;
  return createGame(p, { seed: Number(seed), roster, overlord: boss, variants });
 }, [step, seed, roster, boss, count, variants]);
 const setSize = (n: 4 | 6) => {
  if (n === count) return;
  setCount(n);
  const party = partyOf(n);
  // Shrinking a standard party shouldn't drop the hero chosen on the title screen.
  if (n === 4 && DEFAULT_SETUP.roster.includes(human) && !party.includes(human)) {
   party[character(p, human).faction === 'horde' ? 1 : 3] = human;
  }
  setRoster(party);
  setLastDraft(undefined);
 };
 const rosterErrors = errors.filter(e => !e.startsWith('Use a seed'));
 useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
 const navigateReview = (event: KeyboardEvent<HTMLButtonElement>, current: number) => {
  let next: number;
  if (event.key === 'ArrowRight') next = (current + 1) % reviewTabs.length;
  else if (event.key === 'ArrowLeft') next = (current + reviewTabs.length - 1) % reviewTabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = reviewTabs.length - 1;
  else return;
  event.preventDefault();
  setReviewTab(next);
  reviewButtons.current[next]?.focus({ preventScroll: true });
 };
 const overlord = p.overlords.find(o => o.id === boss)!, you = humanId ? character(p, humanId) : undefined, of = (side: string) => roster.filter(id => character(p, id).faction === side);
 // Whose the characters are. With a whole faction the table opens on its first character; the AI plays the other faction.
 const other = side === 'horde' ? 'alliance' : 'horde', bots = control === 'hero';
 const owned = (c: Control) => c === 'all' ? roster : c === 'faction' ? of(side) : humanId ? [humanId] : [];
 const mine = owned(control), lead = control === 'faction' ? of(side)[0] ?? humanId : humanId, ai = roster.filter(id => !mine.includes(id));
 const playerStarts = mine.some(id => character(p, id).faction === 'horde');
 const titles = ['Customize your campaign', 'Gather your characters.', 'One Overlord. Two rival factions.', 'Everything in its place.'];
 const introductions = [
  'Choose the rules, then pick your heroes and your enemy.',
  `Choose ${count / 2} per faction. Each class can appear only once. Only the Horde has a Shaman and only the Alliance has a Paladin.`,
  `The first faction to defeat the Overlord wins.${variants.overlordOnly ? '' : ' If he survives turn 30, a final battle decides the winner.'} Stats shown for ${count} heroes.`,
  `${playerStarts ? 'Your first turn belongs to Horde' : 'The first turn belongs to Horde, played by the AI; yours follows'}. Review your table, then begin when you’re ready.`,
 ];
 const vacancies = SIDES.flatMap(faction => {
  const open = count / 2 - of(faction).length;
  return open > 0 ? [`${open} more ${factionLabel(faction)} ${open === 1 ? 'hero' : 'heroes'}`] : [];
 });
 const draftHint = vacancies.length ? `Choose ${vacancies.join(' and ')}.` : 'To swap a hero, deselect one in the same faction first.';
 // When the player removes their own hero, the replacement in that faction should inherit their seat.
 const toggleHero = (id: string) => {
  setLastDraft(undefined);
  if (roster.includes(id)) { setRoster(roster.filter(chosen => chosen !== id)); return; }
  if (bots && !roster.includes(human) && character(p, human).faction === character(p, id).faction) setHuman(id);
  setRoster([...roster, id]);
 };
 const rollParty = () => {
  const keep = vacancies.length ? roster : bots ? [humanId] : [];
  const next = fillParty(count, keep);
  setLastDraft({ roster, human });
  setRoster(next);
  if (!next.includes(human)) setHuman(next.find(id => character(p, id).faction === character(p, human).faction) ?? next[0]);
 };
 const controlNote = control === 'hero' ? `You control one hero. AI plays your ${count / 2 - 1 === 1 ? 'companion' : `${count / 2 - 1} companions`} and the opposing faction.`
  : control === 'faction' ? `You control all ${count / 2} heroes of the ${factionLabel(side)}. AI plays the ${factionLabel(other)}.`
  : `You play all ${count} heroes of both factions on this device. No AI.`;
 // Beside each step: what it has settled so far, or, for a step not reached yet, what it will ask.
 const settled = [`${count} characters · ${control === 'hero' ? 'AI companions' : control === 'faction' ? `you lead the ${factionLabel(side)}` : 'one device'}`, `${of('horde').length} Horde · ${of('alliance').length} Alliance`, overlord.name, 'Review and begin'];
 const ahead = ['Table size and rules', `${count / 2} characters per faction`, 'The common enemy', 'Review and begin'];
 const quick = step === 0 && !existing;
 const steps = <nav className="setup-steps" aria-label="Setup steps">{STEPS.map((label, i) => <button key={label} className={i < step ? 'done' : ''} aria-current={step === i ? 'step' : undefined} disabled={i > step} onClick={() => setStep(i)}><b>{i < step ? <Icon name="check" size={14}/> : i + 1}</b><span><strong>{label}</strong><small>{i <= step ? settled[i] : ahead[i]}</small></span>{i === 1 && i <= step && <Party ids={roster} className="setup-step-party"/>}</button>)}</nav>;
 return <div className={`setup-wizard setup-flow${quick ? ' setup-opening' : ''}`}>
  <aside className="setup-rail">
   <div className="setup-rail-brand"><strong>Lordaeron</strong><span>A war of two factions</span></div>
   {quick ? <div className="setup-quick">
    <div id={`${reviewId}-quick`} aria-live="polite" aria-atomic="true">
     <div className="setup-quick-player" key={`${control}-${lead}`}>
      {bots && you ? <img src={counterOf(you.id)} alt="" draggable={false}/> : control === 'faction' ? <FactionCrest faction={side}/> : <Icon name="users" size={34}/>}
      <div><small>{bots && you ? `Your ${you.faction} ${you.classId}` : 'You control'}</small>
       <strong>{bots && you ? you.name : control === 'faction' ? `The ${factionLabel(side)}` : 'Both factions'}</strong>
      </div>
     </div>
     <p>{count / 2} vs {count / 2} <i/> {overlord.name} <i/> {variants.overlordOnly ? 'No turn limit' : '30 turns'}{variants.deadlyPvp && ' · Deadly PvP'}</p>
    </div>
    <button type="button" className="setup-quick-play" aria-describedby={`${reviewId}-quick`} disabled={!!errors.length} onClick={() => onStart(setup, lead, ai)}>Quick start <Icon name="arrow" size={18}/></button>
    {!!errors.length && <small>{rosterErrors.length ? 'Continue to finish choosing your party.' : 'Correct the game seed in Ready to play.'}</small>}
   </div> : <>{steps}<div className="setup-rail-crests" aria-hidden="true"><FactionCrest faction="horde"/><i>vs</i><FactionCrest faction="alliance"/></div></>}
  </aside>
  <div className={`setup-page setup-stage-${step}`} key={step}>
   {quick && steps}
   <header className="setup-stage-heading"><span className="sheet-eyebrow">{['01 / PREPARE YOUR TABLE', '02 / CHOOSE DISTINCT CLASSES', '03 / CHOOSE YOUR ENEMY', '04 / THE TABLE IS SET'][step]}</span><h3 ref={heading} tabIndex={-1}>{titles[step]}</h3>
    {step === 1 && <div className="draft-actions">
     <button type="button" onClick={rollParty} title={vacancies.length ? 'Keep all selected heroes and fill the empty seats' : bots ? 'Keep your hero and randomize the rest of the party' : 'Choose a random party for both sides'}><Shuffle size={15} aria-hidden="true"/>{vacancies.length ? 'Fill empty seats' : 'Random party'}</button>
     {lastDraft && <button type="button" onClick={() => { setRoster(lastDraft.roster); setHuman(lastDraft.human); setLastDraft(undefined); }} aria-label="Undo random party" title="Undo random party"><Icon name="reset" size={16}/></button>}
    </div>}
    <p>{introductions[step]}</p>
   </header>
   <div className="setup-stage-content">
    {step === 0 && <div className="setup-table-grid">
     <section className="setup-table-choice" aria-label="Table size">
      <span className="setup-ending-label">Table size</span>
      <div className="table-size-options">{([6, 4] as const).map(n => <button key={n} aria-pressed={count === n} onClick={() => setSize(n)}><Party ids={n === count ? roster : partyOf(n)} className="table-size-party"/><strong>{n} characters</strong><span>{n / 2} Horde · {n / 2} Alliance</span></button>)}</div>
      <div className="setup-control">
       <div className="setup-control-options" role="radiogroup" aria-label="Who controls the heroes" onKeyDown={navigateRadio}><span className="setup-ending-label">Who controls the heroes</span>{CONTROLS.map(c => <button key={c.id} type="button" role="radio" aria-checked={control === c.id} tabIndex={control === c.id ? 0 : -1} className={control === c.id ? 'selected' : ''} onClick={() => setControl(c.id)}><Party ids={roster} mine={owned(c.id)} className="setup-control-party"/><strong>{c.title}</strong><small>{c.tag}</small></button>)}</div>
       <p className="setup-control-note" role="status">{controlNote}</p>
       {control === 'faction' && <div className="setup-side" role="radiogroup" aria-label="Your faction" onKeyDown={navigateRadio}><span>Your faction</span>{SIDES.map(v => <button key={v} type="button" role="radio" aria-checked={side === v} tabIndex={side === v ? 0 : -1} className={`${v}${side === v ? ' selected' : ''}`} onClick={() => setSide(v)}><FactionCrest faction={v}/>{factionLabel(v)}</button>)}</div>}
      </div>
     </section>
     <section className="setup-table-rules" aria-label="Campaign rules">
      <div className="setup-ending" role="radiogroup" aria-label="How the campaign ends" onKeyDown={navigateRadio}><span className="setup-ending-label">How the campaign ends</span>{ENDINGS.map(e => <button key={e.title} type="button" role="radio" aria-checked={!!variants.overlordOnly === e.overlordOnly} tabIndex={!!variants.overlordOnly === e.overlordOnly ? 0 : -1} className={!!variants.overlordOnly === e.overlordOnly ? 'selected' : ''} onClick={() => setVariants(v => ({ ...v, overlordOnly: e.overlordOnly }))}><Icon name={e.icon} size={20}/><span><strong>{e.title}</strong><small>{e.copy}</small></span></button>)}</div>
      <fieldset className="setup-variants"><legend>Optional rule</legend><label className="setup-switch"><input type="checkbox" checked={!!variants.deadlyPvp} onChange={e => setVariants(v => ({ ...v, deadlyPvp: e.target.checked }))}/><span><strong>Deadly PvP</strong><small>Both sides take hits. If both fall, the side with fewer unabsorbed wounds wins.</small></span></label></fieldset>
     </section>
    </div>}
    {step === 1 && <>
     <div className="draft-factions">{SIDES.map(side => <section key={side} aria-label={`${factionLabel(side)} characters`} aria-describedby={`${reviewId}-draft-hint`}><header><FactionCrest faction={side}/><h4>{factionLabel(side)}</h4><b>{of(side).length} / {count / 2}</b></header><div>{p.characters.filter(c => c.faction === side).map(c => {
       const chosen = roster.includes(c.id), reservedBy = roster.find(id => id !== c.id && character(p, id).classId === c.classId), full = of(side).length >= count / 2;
       const owner = reservedBy && character(p, reservedBy).name;
       const reason = owner ? `${owner} already has this class.` : full ? `Deselect a ${factionLabel(side)} character to choose ${c.name}.` : undefined;
      const yours = control !== 'all' && chosen && mine.includes(c.id);
       return <button key={c.id} className={yours ? 'yours' : ''} aria-pressed={chosen} aria-label={`${c.name}, ${c.classId}, ${c.capacities[0].health} health, ${c.capacities[0].energy} energy${yours ? ', You' : ''}`} disabled={!chosen && (!!reservedBy || full)} title={!chosen ? reason : undefined} onClick={() => toggleHero(c.id)}><HeroPortrait id={c.id} small/><span><strong>{c.name}</strong><small><b>{c.classId}</b><i className="draft-stat health">{c.capacities[0].health}<span className="setup-sr"> health</span></i><i className="draft-stat energy">{c.capacities[0].energy}<span className="setup-sr"> energy</span></i></small>{owner && <em>Class held by {owner.split(' ')[0]}</em>}</span>{yours && <i className="draft-you">You</i>}{chosen && <Icon name="check" size={16}/>}</button>;
     })}</div></section>)}</div>
     <div className="setup-draft-footer">{bots ? <>{humanId && <img className="setup-you-face" src={counterOf(humanId)} alt="" draggable={false}/>}<label className="setting-row">Your character<select value={humanId ?? ''} onChange={e => { setHuman(e.target.value); setLastDraft(undefined); }}>{roster.map(id => <option value={id} key={id}>{character(p, id).name}</option>)}</select></label></>
      : control === 'faction' ? <><span className="setup-you-crest"><FactionCrest faction={side}/></span><label className="setting-row">Your faction<select value={side} onChange={e => setSide(e.target.value as typeof side)}>{SIDES.map(v => <option value={v} key={v}>{factionLabel(v)}</option>)}</select></label></>
       : <p>You control every selected hero on this device.</p>}<p id={`${reviewId}-draft-hint`} className={rosterErrors.length ? 'setup-validation' : 'setup-draft-note'} role="status" aria-atomic="true">{draftHint}</p></div>
    </>}
    {step === 2 && <>
     <div className="boss-selection">{p.overlords.map(o => <button key={o.id} aria-pressed={boss === o.id} aria-label={`${o.name}, ${o.stats[count].threat}+ threat, ${o.stats[count].attack} attack, ${o.stats[count].health} health`} className={boss === o.id ? 'selected' : ''} onClick={() => setBoss(o.id)}><BossPortrait id={o.id}/><strong>{o.name}</strong><small className="boss-stats"><span><b>{o.stats[count].threat}+</b> threat</span><span><b>{o.stats[count].attack}</b> attack</span><span><b>{o.stats[count].health}</b> health</span></small>{boss === o.id && <span className="setup-boss-selected"><Icon name="check" size={14}/>Selected</span>}</button>)}</div>
     <div className="setup-rule-note setup-boss-rule" aria-live="polite" aria-atomic="true"><Icon name="crown"/><div key={boss}><b>{overlord.name} in combat</b><p>{bossRuleText(overlord.combat)}</p></div></div>
    </>}
    {step === 3 && <>
     <div className="setup-review-head"><div className="setup-review-tabs" role="tablist" aria-label="Review campaign setup">{reviewTabs.map((label, i) => <button key={label} ref={node => { reviewButtons.current[i] = node; }} id={`${reviewId}-tab-${i}`} role="tab" aria-selected={reviewTab === i} aria-controls={`${reviewId}-panel-${i}`} tabIndex={reviewTab === i ? 0 : -1} onClick={() => setReviewTab(i)} onKeyDown={e => navigateReview(e, i)}>{label}</button>)}</div><p className="setup-variant-summary"><span>Ends: {variants.overlordOnly ? 'when the Overlord falls' : 'final battle after turn 30'}</span><span>PvP: {variants.deadlyPvp ? 'Deadly PvP' : 'standard'}</span></p></div>
     <div className="setup-review-panels">
      <section className="setup-review-panel" role="tabpanel" id={`${reviewId}-panel-0`} aria-labelledby={`${reviewId}-tab-0`} tabIndex={0} hidden={reviewTab !== 0}>
       {preview ? <><div className="setup-summary">
        <div className="setup-summary-you">{bots && you ? <><HeroPortrait id={you.id} small/><span><small>You play</small><strong>{you.name}</strong><em className="capital">{you.classId} · {factionLabel(you.faction)}</em></span></>
         : control === 'faction' ? <><FactionCrest faction={side}/><span><small>You play</small><strong>The {factionLabel(side)}</strong><em>All {count / 2} heroes · AI plays the {factionLabel(other)}</em></span></>
         : <><Icon name="users" size={26}/><span><small>You play</small><strong>All {count} heroes</strong><em>On this device</em></span></>}</div>
        {SIDES.map(side => <div key={side} className={`setup-summary-side ${side}`}><FactionCrest faction={side}/><span><small>{factionLabel(side)}</small><span className="setup-summary-faces">{of(side).map(id => <img key={id} className={control !== 'all' && mine.includes(id) ? 'yours' : ''} src={counterOf(id)} alt={character(p, id).name} title={character(p, id).name} draggable={false}/>)}</span></span></div>)}
        <div className="setup-summary-boss"><BossPortrait id={boss}/><span><small>Overlord</small><strong>{overlord.name}</strong></span></div>
       </div>
       <div className="setup-checklist">{[
        ['users', 'Characters ready', `${count} unique classes · ${count / 2} per faction. Level 1, 0 XP, 5 gold, printed abilities and full starting health / energy.`],
        ['book', 'Class decks', '12 Power and 12 Talent cards per class. Buy Powers into the spellbook; choose one free Talent on each level gained. Bag and spellbook start empty.'],
        ['map', 'Starting regions', 'Horde in Brill. Alliance in Southshore. Each hero has two actions on their faction’s turn.'],
        ['scroll', 'Quest decks', `${count / 2 + 1} grey + 1 green quest per faction. Creatures and markers are placed automatically; unused grey quests are removed.`],
        ['coins', 'Merchant ready', '3 white triangle + 2 blue square + 1 purple circle items, face up. Other items stay in their separate shuffled decks.'],
        ['layers', 'Event deck', `${preview.eventDeck.length} shuffled events${boss === 'kelthuzad' ? ', including the five Kel’Thuzad events' : '; the five Kel’Thuzad events are excluded'}. Draw events as instructed by the turn track.`],
        ['crown', 'Campaign objective', variants.overlordOnly ? 'Defeat the Overlord. The campaign continues across turn-track laps. Later laps add purple circle items at every item space.' : 'Defeat the Overlord before turn 30 ends. If he still stands, one final PvP battle between the factions decides the campaign.'],
        ['crown', 'Overlord placed', `${overlord.name} · ${count}-character profile.${boss === 'kazzak' ? ' Five hidden clue tokens are placed on the map.' : ''}`],
       ].map(([icon, title, copy]) => <article key={title}><Icon name={icon} size={17}/><div><h4>{title}</h4><p>{copy}</p></div></article>)}</div>
       <div className="first-turn-guide"><b>Your first move</b><p>Choose your hero under <strong>Characters</strong>, then use <strong>Travel</strong>, <strong>Rest</strong>, <strong>Train</strong>, <strong>Town</strong> or <strong>Challenge</strong>. After every ally has used both actions, continue to <strong>Management</strong> to equip learned powers and items.</p></div></> : <p className="setup-validation" role="alert">{errors.join(' ')}</p>}
      </section>
      <section className="setup-review-panel" role="tabpanel" id={`${reviewId}-panel-1`} aria-labelledby={`${reviewId}-tab-1`} tabIndex={0} hidden={reviewTab !== 1}>{preview ? <QuestSetupPreview state={preview}/> : <p className="setup-validation">Complete the setup to preview your starting quests.</p>}</section>
      <section className="setup-review-panel setup-shuffle-panel" role="tabpanel" id={`${reviewId}-panel-2`} aria-labelledby={`${reviewId}-tab-2`} tabIndex={0} hidden={reviewTab !== 2}>
       <div className="setup-shuffle-copy"><Icon name="layers" size={28}/><h4>A repeatable shuffle</h4><p>The same table, Overlord and seed produce the same opening. Keep this number to replay your campaign’s starting setup.</p><div className="seed-picker"><label className="seed-label">Game seed<input aria-label="Game seed" value={seed} onChange={e => setSeed(e.target.value)} inputMode="numeric" aria-invalid={errors.some(e => e.startsWith('Use a seed'))} aria-describedby={`${reviewId}-seed-help`}/></label><button type="button" onClick={() => setSeed(String(newSeed()))}><Shuffle size={15} aria-hidden="true"/>New seed</button></div><p id={`${reviewId}-seed-help`}>Use a whole number between 1 and 4294967295.</p>{errors.some(e => e.startsWith('Use a seed')) && <p className="setup-validation" role="alert">Use a seed between 1 and 4294967295.</p>}</div>
      </section>
     </div>
     {existing && <p className="setup-save-note"><Icon name="download" size={14}/>Beginning replaces your current autosave. A backup of the current campaign will be kept in this browser.</p>}
    </>}
   </div>
  </div>
  <footer className="setup-footer"><a className="combat-practice-link" target="_blank" rel="noopener" href="?preview=combat" aria-label="Combat practice (opens in a new tab)"><Icon name="swords" size={15}/><span>Combat practice ↗</span></a><a href="https://images-cdn.fantasyflightgames.com/ffg_content/WoWBG/wowrules.pdf#page=6" target="_blank" rel="noreferrer" aria-label="Official setup · pp. 6–8, 35–36 (PDF opens in a new tab)"><Icon name="book" size={15}/><span>Official setup ↗</span></a><button className="quiet-button" onClick={() => step ? setStep(step - 1) : onCancel()}>{step ? 'Back' : 'Cancel'}</button>{step < 3 ? <button className="gold-button" disabled={step === 1 && rosterErrors.length > 0} onClick={() => setStep(step + 1)}>Continue <Icon name="arrow" size={15}/></button> : <button className="gold-button" disabled={errors.length > 0} onClick={() => onStart(setup, lead, ai)}>Begin campaign <Icon name="arrow" size={15}/></button>}</footer>
 </div>;
}
