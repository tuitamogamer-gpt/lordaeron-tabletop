// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CampaignSetup from '../src/campaign/CampaignSetup';
import { DEFAULT_SETUP } from '../src/data/base';
import { RULES_REVISION } from '../src/rules/common';

afterEach(cleanup);
const quick = () => screen.getByRole('button', { name: 'Quick start' }) as HTMLButtonElement;

describe('one-click local campaign', () => {
 it('opens on the hero and standard rules shown in the preview', () => {
  const start = vi.fn();
  render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  const description = document.getElementById(quick().getAttribute('aria-describedby')!)!.textContent;
  expect(description).toContain('Grumbaz Crowsblood');
  expect(description).toContain('3 vs 3');
  expect(description).toContain('30 turns');
  fireEvent.click(quick());
  expect(start).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledWith({
   roster: DEFAULT_SETUP.roster, overlord: DEFAULT_SETUP.overlord, seed: expect.any(Number),
   variants: { rules: RULES_REVISION, overlordOnly: false },
  }, DEFAULT_SETUP.roster[0], DEFAULT_SETUP.roster.slice(1));
 });
 it('keeps the shortcut in sync with the current table, control mode and rules', () => {
  const start = vi.fn(), roster = DEFAULT_SETUP.roster;
  render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: /^4 characters/ }));
  fireEvent.click(screen.getByRole('radio', { name: /^One faction/ }));
  fireEvent.click(screen.getByRole('radio', { name: 'Alliance' }));
  fireEvent.click(screen.getByRole('radio', { name: /^Defeat the Overlord/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /^Deadly PvP/ }));
  expect(document.getElementById(quick().getAttribute('aria-describedby')!)!.textContent).toContain('No turn limit');
  fireEvent.click(quick());
  expect(start).toHaveBeenCalledWith(expect.objectContaining({
   roster: [roster[0], roster[1], roster[3], roster[4]], variants: { rules: RULES_REVISION, overlordOnly: true, deadlyPvp: true },
  }), roster[3], roster.slice(0, 2));
 });
 it('will not launch a partially drafted party', () => {
  const start = vi.fn();
  render(<CampaignSetup onStart={start} onCancel={() => {}}/>);
  fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Grumbaz Crowsblood/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(quick().disabled).toBe(true);
  fireEvent.click(quick());
  expect(start).not.toHaveBeenCalled();
 });
 it('keeps the review and backup notice mandatory when replacing a campaign', () => {
  const start = vi.fn();
  render(<CampaignSetup onStart={start} onCancel={() => {}} existing/>);
  expect(screen.queryByRole('button', { name: 'Quick start' })).toBeNull();
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: /^Continue/ }));
  expect(screen.getByText(/A backup of the current campaign/)).toBeTruthy();
  expect(start).not.toHaveBeenCalled();
 });
});
