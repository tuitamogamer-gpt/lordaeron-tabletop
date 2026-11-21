// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BASE_PACK as p, DEFAULT_SETUP } from '../src/data/base';
import { apply, createGame } from '../src/rules/game';
import { beginBattle } from '../src/rules/combat';
import { faction } from '../src/rules/common';
import { addWorld } from '../src/rules/events';
import { legalActions } from '../src/rules/legal';
import { view } from '../src/rules/view';
import { decisionOwners } from '../src/multiplayer/ownership';
import type { Command, Faction, State } from '../src/rules/model';
import WorldDecision from '../src/campaign/WorldDecision';
import { beats } from '../src/campaign/stage';
import { takenQuest } from '../src/campaign/taken-quest';

afterEach(cleanup);

/**
 * A reported bug (21 Nov 2026): "I am offered to choose a quest for my opponent after they completed it." The rules were
 * right: under Subterfuge a faction may complete its enemy's quest, and the card gives the replacement to "the faction owning
 * the Quest ... from a Quest deck of their choice". What the player saw was his enemy's reward under "Applied to your party"
 * and a question about "the next quest", with nothing to say that the quest had been his own. These tests go through the
 * rules themselves: the Horde wins a fight that leaves an Alliance quest without its creatures.
 */
function taken(by: Faction = 'horde') {
 const s = createGame(p, DEFAULT_SETUP), owner: Faction = by === 'horde' ? 'alliance' : 'horde';
 if (by === 'alliance') s.faction = 'alliance';
 const quest = p.quests.find(q => q.faction === owner && s.quests.includes(q.id))!, attacker = s.heroes.find(h => faction(p, h.id) === by)!.id;
 addWorld(s, 'event-12');
 s.enemies = s.enemies.filter(e => e.quest !== quest.id);
 beginBattle(s, 'pve', [attacker], [], by, s.heroes.find(h => h.id === attacker)!.location); s.battle!.stage = 'over'; s.battle!.winner = by;
 const before = s, completed = apply(p, s, { type: 'closeBattle' });
 // The party that fought takes what the quest gives before its owners choose the next one.
 let asked = completed;
 for (let i = 0; i < 20 && !legalActions(p, asked).some(c => c.type === 'quest'); i++) asked = apply(p, asked, legalActions(p, asked).find(c => c.type === 'talent' || c.type === 'reward')!);
 return { before, completed, asked, quest, by, owner, attacker };
}
const team = (s: State, f: Faction) => s.heroes.filter(h => faction(p, h.id) === f).map(h => h.id);
/** The decision as one player sees it: the commands of his own characters, with every other character played by the AI. */
function dialog(s: State, human: string, send = vi.fn()) {
 const bots = s.heroes.map(h => h.id).filter(id => id !== human), legal = legalActions(p, s).filter(c => decisionOwners(p, s, c).includes(human));
 return { send, legal, ...render(<WorldDecision state={view(s, [human])} legal={legal} send={send} inspect={vi.fn()} botStep={() => {}} botReady={false} auto={false} toggleBots={() => {}} bots={bots}/>) };
}

describe('a quest completed by the other faction (Subterfuge)', () => {
 it('gives its reward to those who fought and its replacement to its owners, as the card says', () => {
  const { asked, quest, by, owner } = taken();
  expect(asked.reward).toMatchObject({ faction: by, replacementFaction: owner, quest: quest.id, replacement: true });
  expect(takenQuest(view(asked))).toMatchObject({ by, owner, quest: { id: quest.id } });
  const choices = legalActions(p, asked).filter(c => c.type === 'quest');
  expect(choices.length).toBeGreaterThan(0);
  for (const c of choices) expect(decisionOwners(p, asked, c)).toEqual(team(asked, owner));
  // The new quest is the owners': they have as many quests afterwards as before, and the other faction no more than it had.
  const count = (s: State, f: Faction) => s.quests.filter(id => p.quests.find(q => q.id === id)!.faction === f).length, done = apply(p, asked, choices[0]);
  expect(count(done, owner)).toBe(count(asked, owner) + 1);
  expect(count(done, by)).toBe(count(asked, by));
 });

 it('is written into the chronicle', () => {
  const { completed, quest } = taken();
  expect(completed.log.map(e => e.text)).toContain(`The Horde completes the Alliance quest ${quest.name} under Subterfuge, for 1 XP less. The Alliance replaces it with a new quest from a deck of its choice.`);
 });

 it('is announced on the table as what it is, with the reward that was really given', () => {
  const { before, completed, quest } = taken(), [beat] = beats(p, view(before), view(completed), { type: 'closeBattle' }, true).filter(b => b.kind === 'quest-done');
  expect(beat.eyebrow).toBe('Subterfuge · Horde completes an Alliance quest');
  expect(beat.title).toBe(quest.name);
  expect(beat.lines![0]).toMatch(/^Reward for the Horde: /);
  if (quest.reward.xp > 0) expect(beat.lines![0]).toContain(`${quest.reward.xp - 1} XP`);
  expect(beat.lines![1]).toBe('The Alliance draws the replacement from a deck of its choice.');
 });

 it('tells the owners that the quest was theirs, whose party was rewarded, and that the next quest is for their own faction', () => {
  const { asked, quest, owner } = taken(), human = team(asked, owner)[0], { send } = dialog(asked, human);
  const box = screen.getByRole('dialog', { name: 'The Horde completed an Alliance quest' });
  expect(within(box).getByText('SUBTERFUGE')).toBeTruthy();
  expect(within(box).getByText(`${quest.name} was an Alliance quest. Under Subterfuge the Horde completed it and takes its reward, with 1 XP less. The Alliance owns the quest, so it replaces it with a new quest from a deck of its own choice.`)).toBeTruthy();
  expect(within(box).getByText('ALLIANCE QUEST · COMPLETED BY THE HORDE')).toBeTruthy();
  expect(within(box).getByText('Applied to the Horde’s party')).toBeTruthy();
  expect(within(box).queryByText('Applied to your party')).toBeNull();
  expect(within(box).getByText('The Alliance chooses a deck')).toBeTruthy();
  expect(within(box).getByRole('heading', { name: 'Choose the Alliance’s next quest deck' })).toBeTruthy();
  expect(within(box).getByText(/^This quest is for the Alliance, not for the Horde\./)).toBeTruthy();
  // The decks offered are his own faction's, and choosing one draws from it.
  const decks = within(within(box).getByLabelText('Quest decks · Alliance')).getAllByRole('button').filter(b => !(b as HTMLButtonElement).disabled);
  expect(decks.length).toBeGreaterThan(0);
  fireEvent.click(decks[0]);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'quest' }));
 });

 it('tells those who completed it the same, and offers them no deck', () => {
  const { asked, by } = taken(), human = team(asked, by)[0], { legal } = dialog(asked, human);
  expect(legal.some(c => c.type === 'quest')).toBe(false);
  const box = screen.getByRole('dialog', { name: 'The Horde completed an Alliance quest' });
  expect(within(box).getByText('Applied to the Horde’s party')).toBeTruthy();
  expect(within(box).getByText('The Alliance chooses a deck')).toBeTruthy();
  expect(within(box).queryByRole('heading', { name: /next quest deck/ })).toBeNull();
 });

 it('reads the same the other way round, when the Alliance completes a Horde quest', () => {
  const { asked, owner } = taken('alliance');
  dialog(asked, team(asked, owner)[0]);
  const box = screen.getByRole('dialog', { name: 'The Alliance completed a Horde quest' });
  expect(within(box).getByText('Applied to the Alliance’s party')).toBeTruthy();
  expect(within(box).getByRole('heading', { name: 'Choose the Horde’s next quest deck' })).toBeTruthy();
  expect(within(box).getByLabelText('Quest decks · Horde')).toBeTruthy();
 });
});

describe('a quest completed by its own faction', () => {
 /** The Horde wins a fight that leaves one of its own quests without creatures. */
 function own() {
  const s = createGame(p, DEFAULT_SETUP), quest = p.quests.find(q => q.faction === 'horde' && s.quests.includes(q.id))!, attacker = team(s, 'horde')[0];
  s.enemies = s.enemies.filter(e => e.quest !== quest.id);
  beginBattle(s, 'pve', [attacker], [], 'horde', s.heroes[0].location); s.battle!.stage = 'over'; s.battle!.winner = 'horde';
  const before = s; let asked = apply(p, s, { type: 'closeBattle' }); const completed = asked;
  for (let i = 0; i < 20 && !legalActions(p, asked).some(c => c.type === 'quest'); i++) asked = apply(p, asked, legalActions(p, asked).find(c => c.type === 'talent' || c.type === 'reward')!);
  return { before, completed, asked, quest, attacker };
 }

 it('is the party’s own business, as before: its reward, its next quest', () => {
  const { before, completed, asked, attacker, quest } = own();
  expect(takenQuest(view(asked))).toBeUndefined();
  expect(completed.log.some(e => e.text.includes('Subterfuge'))).toBe(false);
  expect(beats(p, view(before), view(completed), { type: 'closeBattle' }, true).find(b => b.kind === 'quest-done')).toMatchObject({ eyebrow: 'Horde quest complete', title: quest.name });
  for (const c of legalActions(p, asked).filter((c): c is Extract<Command, { type: 'quest' }> => c.type === 'quest')) expect(decisionOwners(p, asked, c)).toEqual([attacker]);
  dialog(asked, attacker);
  const box = screen.getByRole('dialog', { name: 'Party rewards' });
  expect(within(box).getByText('QUEST COMPLETE')).toBeTruthy();
  expect(within(box).getByText('Applied to your party')).toBeTruthy();
  expect(within(box).getByText('Choose a difficulty')).toBeTruthy();
  expect(within(box).getByRole('heading', { name: 'Choose the next quest deck' })).toBeTruthy();
  expect(within(box).getByLabelText('Quest decks · Horde')).toBeTruthy();
 });

 it('names the faction when the party is not the player’s, and offers him nothing to choose', () => {
  const { asked } = own(), onlooker = team(asked, 'alliance')[0], { legal } = dialog(asked, onlooker);
  expect(legal.some(c => c.type === 'quest' || c.type === 'reward')).toBe(false);
  const box = screen.getByRole('dialog', { name: 'Party rewards' });
  expect(within(box).getByText('Applied to the Horde’s party')).toBeTruthy();
  expect(within(box).queryByRole('heading', { name: /next quest deck/ })).toBeNull();
 });
});
