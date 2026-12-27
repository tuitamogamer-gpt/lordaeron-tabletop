import { Component, type ErrorInfo, type ReactNode } from 'react';
import { SAVE_KEY } from './save-keys';

const RELOAD_KEY = 'lordaeron-update-reload';

/** A code chunk from an earlier deployment is gone from the server, so a lazy import or its preload failed. */
export const staleChunk = (error: unknown) => /dynamically imported module|Importing a module script failed|Unable to preload|Loading (CSS )?chunk/i.test(error instanceof Error ? error.message : String(error));

/**
 * Reloads once to pick up the new deployment. The autosave restores the campaign, so nothing is lost.
 * A second failure within a minute is a real problem and is shown instead of reloading in a loop.
 */
export function reloadForUpdate(now = Date.now()) {
 try {
  if (now - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < 60_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(now));
 } catch { return false; }
 location.reload();
 return true;
}

/**
 * Said over the table while the page reloads for an update. If the reload does not come (a browser inside another app may
 * refuse it), the notice stays with a button, instead of a table that waits for a part of the game it can no longer fetch.
 */
export function announceUpdate() {
 if (typeof document === 'undefined' || document.getElementById('game-updating')) return;
 const note = document.createElement('div'), button = document.createElement('button');
 note.id = 'game-updating'; note.setAttribute('role', 'status');
 note.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-content:center;justify-items:center;gap:16px;padding:24px;background:#0d110ff2;color:#e7c77f;font:18px/1.5 Georgia,serif;text-align:center';
 note.textContent = 'Reloading the game…';
 button.type = 'button'; button.textContent = 'Reload now';
 button.style.cssText = 'padding:10px 18px;border:1px solid #e7c77f;border-radius:6px;background:#2c291f;color:#f2dcb2;font:600 14px Arial,sans-serif;cursor:pointer';
 button.onclick = () => location.reload();
 note.appendChild(button); document.body.appendChild(note);
}

function downloadAutosave() {
 let raw: string | null = null;
 try { raw = localStorage.getItem(SAVE_KEY); } catch { /* Storage is blocked; the button explains below. */ }
 if (!raw) return false;
 const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' })), a = document.createElement('a');
 a.href = url; a.download = 'lordaeron-autosave.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
 return true;
}

/** Keeps a rendering failure from leaving a blank page: the player can reload or take the autosave with them. */
export default class AppErrorBoundary extends Component<{ children: ReactNode; practice?: boolean }, { error?: Error; noSave?: boolean }> {
 state: { error?: Error; noSave?: boolean } = {};
 static getDerivedStateFromError(error: Error) { return { error }; }
 componentDidCatch(error: Error, info: ErrorInfo) {
  console.error(error, info.componentStack);
  if (staleChunk(error)) reloadForUpdate();
 }
 render() {
  const { error, noSave } = this.state;
  if (!error) return this.props.children;
  const loadFailed = staleChunk(error);
  const practice = this.props.practice;
  return <div className="app-crash">
   <section className="app-crash-panel" role="alert" aria-labelledby="app-crash-title">
    <span className="sheet-eyebrow">Lordaeron · {practice ? 'Practice' : 'Campaign'}</span>
    <h1 id="app-crash-title">{practice ? 'Practice could not open' : loadFailed ? 'The game could not load' : 'The table could not be drawn'}</h1>
    {loadFailed && <p>Check your connection and reload. A new version may also be available.</p>}
    <p>{practice ? 'Practice leaves your campaign unchanged. You can return to the table or try again.' :
     'Local campaigns are saved after every move when storage is available. You can download the last autosave before you reload.'}</p>
    <div className="app-crash-actions">
     <button className="gold-button" onClick={() => location.reload()}>Reload the game</button>
     {practice && <a href="./">Back to game</a>}
     <button className="quiet-button" onClick={() => { if (!downloadAutosave()) this.setState({ noSave: true }); }}>Download the autosave</button>
    </div>
    {noSave && <p role="status" className="app-crash-note">No autosave was found in this browser.</p>}
    <details><summary>Error details</summary><pre>{error.message}</pre></details>
   </section>
  </div>;
 }
}
