// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Stage, { ActionNotice } from '../src/campaign/CampaignStage';
import type { Beat } from '../src/campaign/stage';
import type { Scene } from '../src/campaign/CampaignScene';
import { BASE_PACK as pack, DEFAULT_SETUP } from '../src/data/base';
import { createGame } from '../src/rules/game';
import { actionBeat, setupBeats } from '../src/campaign/stage';

const game = createGame(pack, DEFAULT_SETUP);
const turn = { ...setupBeats(pack, game).at(-1)!, cue: {} };
const completion: Beat = {
 id: 'done', size: 'card', kind: 'quest-done', scene: 'quest', title: 'Quest complete',
 art: { kind: 'quest', id: game.quests[0] }, lines: ['Reward granted.'], eyebrow: 'Horde', cue: {}, hold: 4200,
};
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('campaign illustrations', () => {
 it('ships a local still and playable MP4 container for each one-shot scene', () => {
  const scenes: Record<Scene | 'citadel', true> = {
   alliance: true, horde: true, level: true, quest: true, camp: true, town: true, study: true, spoils: true, citadel: true,
  };
  const file = (name: string) => readFileSync('public/assets/chronicle/' + name);
  for (const id of [...Object.keys(scenes), 'pass', 'council', 'kingdom']) {
   expect(file(id + '.webp').toString('ascii', 8, 12)).toBe('WEBP');
  }
  for (const id of Object.keys(scenes)) {
   const mp4 = file(id + '.mp4');
   expect(mp4.toString('ascii', 4, 8)).toBe('ftyp');
   expect(mp4.indexOf('moov')).toBeLessThan(mp4.indexOf('mdat'));
  }
 });
 it('plays only the current event, once, and never waits for media to finish', () => {
  vi.useFakeTimers();
  const next = vi.fn(), clear = vi.fn();
  const page = (queue: Beat[]) => <Stage queue={queue} next={next} clear={clear} pace="brisk" />;
  const { container, rerender } = render(page([turn, completion]));
  const film = container.querySelector('video')!;
  expect(film.getAttribute('src')).toBe('/assets/chronicle/horde.mp4');
  expect(film.loop).toBe(false);
  expect(film.muted).toBe(true);
  expect(film.playbackRate).toBeGreaterThan(1);
  rerender(page([turn]));
  expect(container.querySelector('video')).toBe(film);
  act(() => { vi.advanceTimersByTime(1760); });
  expect(next).toHaveBeenCalledOnce();
  rerender(page([completion]));
  expect(film.isConnected).toBe(false);
  const quest = container.querySelector('video')!;
  expect(quest.src).toContain('/quest.mp4');
  fireEvent.error(quest);
  expect(container.querySelector('video')).toBeNull();
  expect(container.querySelector('.campaign-scene img')?.getAttribute('src')).toContain('quest.webp');
  expect(screen.getByText('Reward granted.')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(clear).toHaveBeenCalledOnce();
 });
 it('pauses and resumes the same clip with Hold without restarting a finished clip', () => {
  const { container } = render(<Stage queue={[completion]} next={vi.fn()} clear={vi.fn()} pace="normal" />);
  const film = container.querySelector('video')!;
  const pause = vi.spyOn(film, 'pause').mockImplementation(() => {});
  const play = vi.spyOn(film, 'play').mockResolvedValue(undefined);
  Object.defineProperty(film, 'paused', { value: false });
  fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
  expect(pause).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Release' }));
  expect(play).toHaveBeenCalledOnce();
  Object.defineProperty(film, 'ended', { value: true });
  fireEvent.click(screen.getByRole('button', { name: 'Hold' }));
  fireEvent.click(screen.getByRole('button', { name: 'Release' }));
  expect(play).toHaveBeenCalledOnce();
 });
 it('keeps the action visible as a still under reduced motion and never traps keyboard input', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const dismiss = vi.fn();
  const rest = actionBeat(pack, game, game, { type: 'rest', hero: game.heroes[0].id, health: 0 })!;
  const { container } = render(<ActionNotice beat={{ ...rest, id: 'rest' }} pace="normal" dismiss={dismiss} />);
  expect(container.querySelector('video')).toBeNull();
  expect(container.querySelector('.campaign-scene img')?.getAttribute('src')).toContain('camp.webp');
  expect(fireEvent.keyDown(window, { key: ' ' })).toBe(true);
  act(() => { vi.advanceTimersByTime(rest.hold); });
  expect(dismiss).toHaveBeenCalledOnce();
 });
});
