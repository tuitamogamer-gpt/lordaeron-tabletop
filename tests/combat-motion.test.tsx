// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import CampaignCombat from '../src/campaign/Combat';
import CombatScene from '../src/campaign/CombatScene';
import { combatCue, useCombatPresentation, type CombatPresentation } from '../src/campaign/combat-flow';
import { beginBattle, stats } from '../src/rules/combat';
import { apply, createGame } from '../src/rules/game';
import { faction } from '../src/rules/common';
import { view } from '../src/rules/view';
import type { State } from '../src/rules/model';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const noop = () => {};
function Room({ state, open = true, pace = 1, setup = DEFAULT_SETUP }: { state: State; open?: boolean; pace?: number; setup?: object }) {
 const v = view(state);
 return <CampaignCombat state={v} open={open} legal={[]} busy={false} send={noop} botStep={noop} botReady={false} auto={false} toggleBots={noop} presentation={useCombatPresentation(v, pace, setup)} live={pace} />;
}
function encounter() {
 const s = createGame(p, DEFAULT_SETUP);
 s.enemies = [{ id: 'first', creature: 'crusader', region: 'brill', color: 'green' }];
 beginBattle(s, 'pve', [s.heroes[0].id], ['first'], 'horde', 'brill');
 s.battle!.stage = 'defense';
 return s;
}
function exchange(s: State, next: State, phase: CombatPresentation['phase'] = 'impact') {
 const before = view(s), after = view(next), cue = combatCue(before, after);
 return <CombatScene state={phase === 'action' ? before : after} busy={false} presentation={{ cue, phase, busy: !!cue }} />;
}

describe('campaign battlefield', () => {
 it('takes the landscape from the encounter region and keeps the gate for bosses', () => {
  const s = encounter();
  const { container, rerender } = render(<CombatScene state={view(s)} busy={false} />);
  const backdrop = () => container.querySelector('.duel-landscape')?.getAttribute('src');
  expect(backdrop()).toBe('/assets/chronicle/regions/tirisfal.webp');
  s.battle!.region = 'stratholme';
  rerender(<CombatScene state={view(s)} busy={false} />);
  expect(backdrop()).toBe('/assets/chronicle/regions/eastern-plaguelands.webp');
  s.battle!.boss = s.overlord.id;
  rerender(<CombatScene state={view(s)} busy={false} />);
  expect(backdrop()).toBeUndefined();
  expect(container.querySelector('.duel-stage.citadel')).toBeTruthy();
 });
 it('shows the actual figure hit and only the surviving attack, after contact', () => {
  const s = encounter();
  s.enemies.push({ ...s.enemies[0], id: 'second', color: 'red' });
  s.battle!.enemies.push('second');
  s.battle!.boxes.horde.damage = stats(p, s, 'second').health;
  s.battle!.boxes.horde.armor = 9;
  const next = apply(p, s, { type: 'advance', targets: ['second', 'first'] });
  const { container, rerender } = render(exchange(s, next, 'action'));
  expect(container.querySelector('.battle-flight.outbound')).toBeTruthy();
  expect(container.querySelector('[data-figure=red]')).toBeTruthy();
  expect(container.querySelector('.battle-impact>span, .battle-shield, .battle-contact, video')).toBeNull();
  rerender(exchange(s, next));
  expect(container.querySelector('.battle-flight.counter')).toBeTruthy();
  expect(container.querySelector('.battle-impact .slain')?.textContent).toBe('1');
  expect(container.querySelector('.battle-impact .armor')?.textContent).toBe('4');
  expect(container.querySelector('.battle-impact .wound')).toBeNull();
  rerender(exchange(s, next, 'recovery'));
  expect(container.querySelector('[data-figure=green]')).toBeTruthy();
 });
 it('separates an unblocked attack from the wound actually assigned to the pet', () => {
  const s = encounter(), h = s.heroes[0];
  h.pets['hunter-bear'] = 2;
  const next = apply(p, s, { type: 'advance' });
  const { container, rerender } = render(exchange(s, next));
  expect(container.querySelector('.battle-impact .wound')?.textContent).toBe('4');
  expect(container.querySelector('.battle-shield')).toBeNull();
  const hurt = apply(p, next, { type: 'wound', hero: h.id, pet: 'hunter-bear' });
  rerender(exchange(next, hurt));
  expect(container.textContent).toContain('Grumbaz is unharmed');
  expect(container.querySelector('.battle-impact .wound')?.textContent).toBe('−1');
  expect(container.querySelector('.struck, .battle-flight, .battle-contact')).toBeNull();
 });
 it('does not invent a melee attack for attrition, an empty step, undo or a skipped revision', () => {
  const s = encounter();
  s.battle!.stage = 'resolution';
  expect(combatCue(view(s), view(apply(p, s, { type: 'advance' })))).toBeUndefined();
  s.battle!.boxes.horde.attrition = 2;
  const after = apply(p, s, { type: 'advance' });
  const { container, rerender } = render(exchange(s, after, 'action'));
  expect(container.querySelector('.battle-flight')).toBeNull();
  rerender(exchange(s, after));
  expect(container.querySelector('.battle-impact .attrition')?.textContent).toBe('2');
  expect(combatCue(view(after), view(s))).toBeUndefined();
  expect(combatCue(view(s), view({ ...after, revision: after.revision + 1 }))).toBeUndefined();
 });
 it('sends an opposing ranged volley toward the faction actually taking the wounds', () => {
  const s = createGame(p, DEFAULT_SETUP);
  const rival = s.heroes.find(h => faction(p, h.id) === 'alliance')!;
  beginBattle(s, 'pvp', [s.heroes[0].id, rival.id], [], 'horde', 'brill');
  s.battle!.stage = 'defense';
  s.battle!.armorDone = ['horde', 'alliance'];
  s.battle!.boxes.alliance.damage = 2;
  const after = apply(p, s, { type: 'advance' });
  const { container, rerender } = render(exchange(s, after, 'action'));
  expect(container.querySelector('.battle-flight.inbound')).toBeTruthy();
  expect(container.querySelector('.battle-flight.outbound')).toBeNull();
  rerender(exchange(s, after));
  expect(container.querySelector('.battle-impact .wound .horde')).toBeTruthy();
  expect(container.querySelector('.battle-impact .wound')?.textContent).toBe('2');
 });
 it.each([[false, 1], [true, 1], [false, 0]] as const)('plays the boss gate only on first entry, reduced motion = %s, pace = %s', (reduced, pace) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  const s = createGame(p, DEFAULT_SETUP);
  s.enemies = []; s.heroes[0].location = s.overlord.region;
  const boss = apply(p, s, { type: 'challenge', hero: s.heroes[0].id, target: s.overlord.id, allies: [] });
  const { container, rerender, unmount } = render(<Room state={s} open={false} pace={pace} />);
  rerender(<Room state={boss} open={false} pace={pace} />);
  rerender(<Room state={boss} pace={pace} />);
  const clip = container.querySelector('video');
  if (reduced || !pace) expect(clip).toBeNull();
  else {
   expect(clip?.getAttribute('src')).toBe('/assets/chronicle/citadel.mp4');
   expect(clip?.loop).toBe(false);
  }
  rerender(<Room state={boss} open={false} />);
  rerender(<Room state={boss} />);
  expect(container.querySelector('video')).toBeNull();
  unmount();
  const loaded = render(<Room state={boss} />);
  expect(loaded.container.querySelector('video')).toBeNull();
  loaded.rerender(<Room state={s} open={false} />);
  loaded.rerender(<Room state={boss} setup={{ ...DEFAULT_SETUP }} />);
  expect(loaded.container.querySelector('video')).toBeNull();
 });
});
