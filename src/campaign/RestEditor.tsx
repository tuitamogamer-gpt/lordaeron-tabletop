import { useMemo, useState } from 'react';
import { BASE_PACK as p } from '../data/base';
import { capacity, card, character } from '../rules/common';
import { apply } from '../rules/game';
import type { Command, Hero, State } from '../rules/model';
import { GameIcon } from './GameIcon';
import { CardThumbnail } from './parts';

/** Unspent health points go to energy. Presets keep any points left after filling energy. */
export function RecoveryPicker({ hero, budget, value, onChange, disabled }: {
 hero: Hero; budget: number; value: number; onChange: (value: number) => void; disabled: boolean;
}) {
 const cap = capacity(p, hero), max = Math.max(0, Math.min(cap.health - hero.health, budget));
 const energy = Math.max(0, cap.energy - hero.energy), energyFirst = Math.max(0, Math.min(max, budget - energy));
 return <div className="recovery-picker">
  {!max && !energy ? <span className="recovery-full"><GameIcon name="rest" size={22}/>Health and energy are full.</span> : <div className="recovery-split">
   <span><GameIcon name="energy" size={18} />Energy <b>+{Math.min(energy, budget - value)}</b></span>
   <span><GameIcon name="health" size={18} />Health <b>+{value}</b></span>
  </div>}
  <input aria-label="Health recovery" type="range" min={0} max={max} value={value}
   aria-valuetext={`${value} health, ${Math.min(energy, budget - value)} energy`}
   disabled={disabled || !max} onChange={e => onChange(Number(e.target.value))} />
  {energyFirst < max && <div className="recovery-priority">
   <button type="button" aria-pressed={value === energyFirst} disabled={disabled} onClick={() => onChange(energyFirst)}>Energy first</button>
   <button type="button" aria-pressed={value === max} disabled={disabled} onClick={() => onChange(max)}>Health first</button>
  </div>}
 </div>;
}

export default function RestEditor({ state, hero, legal, send }: { state: State; hero: Hero; legal: Command[]; send: (command: Command) => void }) {
 const cap = capacity(p, hero), town = ['both', state.faction].includes(p.regions.find(r => r.id === hero.location)?.town ?? '');
 const budget = hero.level * (town ? 3 : 2), maxHealth = Math.max(0, Math.min(cap.health - hero.health, budget));
 const [health, setHealth] = useState(maxHealth), [food, setFood] = useState('');
 const healthRecovery = Math.min(health, maxHealth);
 const foods = [...new Set(legal.flatMap(c => c.type === 'rest' && c.hero === hero.id && c.food ? [c.food] : []))];
 const selectedFood = foods.includes(food) ? food : '';
 const command = useMemo<Extract<Command, { type: 'rest' }>>(() => ({ type: 'rest', hero: hero.id, health: healthRecovery, ...(selectedFood ? { food: selectedFood } : {}) }), [hero.id, healthRecovery, selectedFood]);
 const allowed = legal.some(c => c.type === 'rest' && c.hero === hero.id);
 const preview = useMemo(() => {
  if (!allowed) return null;
  try { return apply(p, state, command).heroes.find(h => h.id === hero.id)!; }
  catch { return null; }
 }, [state, command, hero.id, allowed]);
 const cursesRemoved = preview ? hero.curse - preview.curse : 0;
 const noRecovery = preview && preview.health === hero.health && preview.energy === hero.energy && !cursesRemoved;
 return <div className="dialog-content rest-editor">
  <div className="rest-place"><strong>{character(p, hero.id).name}</strong><span>{town ? 'Friendly town' : 'Wilderness'} · {budget} points</span></div>
  <RecoveryPicker hero={hero} budget={budget} value={healthRecovery} disabled={!allowed} onChange={setHealth} />
  {/* Food is chosen on its card, as every item is; with none in the bag there is nothing to ask. */}
  {foods.length > 0 && <div className="rest-food" role="group" aria-label="Food"><span className="rest-food-label">Food from the bag<small>Eaten with this rest</small></span><div className="rest-food-cards"><button type="button" className={`rest-food-none ${selectedFood ? '' : 'selected'}`} aria-pressed={!selectedFood} disabled={!allowed} onClick={() => setFood('')}>No food</button>{foods.map(id => <CardThumbnail key={id} card={card(p, id)} selected={id === selectedFood} pressed={id === selectedFood} disabled={!allowed} actionLabel={`Eat ${card(p, id).name}`} onClick={() => setFood(id === selectedFood ? '' : id)} footer={id === selectedFood ? 'Eaten with this rest' : 'Eat with this rest'} />)}</div></div>}
  {selectedFood && <p className="muted">Food is consumed after recovery. The preview includes it.</p>}
  {preview && <section className="rest-preview" aria-label="Recovery preview" aria-live="polite">
   {(['health', 'energy'] as const).map(type => {
    const limit = capacity(p, preview)[type], gain = preview[type] - hero[type];
    return <div key={type} className={type}><GameIcon name={type} size={26} /><span><small>{type === 'health' ? 'Health' : 'Energy'}</small><strong>{hero[type]} → {preview[type]} <em>/ {limit}</em></strong></span>
     {gain > 0 && <b>+{gain}</b>}
     <span className="rest-meter" aria-hidden="true"><i style={{ width: `${100 * preview[type] / (limit || 1)}%` }} /><i style={{ width: `${100 * hero[type] / (limit || 1)}%` }} /></span>
    </div>;
   })}
  </section>}
  {cursesRemoved > 0 && <p className="rest-curse-note">Removes {cursesRemoved} {cursesRemoved === 1 ? 'Curse' : 'Curses'}{preview!.curse ? ` · ${preview!.curse} remaining` : ''}.</p>}
  {noRecovery && <p className="rest-notice" role="status">This rest gives no benefit. It still costs one action.</p>}
  {!allowed && <p role="status">Rest is no longer available. Close this panel to continue.</p>}
  <button className="gold-button full-width" disabled={!preview || !allowed} onClick={() => send(command)}>Rest · 1 action</button>
 </div>;
}
