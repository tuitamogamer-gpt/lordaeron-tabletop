import { useState, type ComponentProps } from 'react';
import { Icon } from '../components';
import Checkpoints from './Checkpoints';

export function BackupText({ value }: { value: string }) {
 return value ? <label className="save-copy-label">Game backup <small>If the download did not start, copy this text into a .json file.</small><textarea className="save-text" value={value} readOnly aria-label="Game backup" onFocus={event => event.target.select()}/></label> : null;
}

export default function SaveManager({ current, conflict, onReopen, onLoad, unavailable, importing, previous, recovered, legacy, exported, onExport, onImport, onDownload, onRestore }: {
 current: ComponentProps<typeof Checkpoints>['current']; onLoad: ComponentProps<typeof Checkpoints>['onLoad'];
 conflict: boolean; onReopen: () => void; unavailable: boolean; importing: boolean;
 previous: string | null; recovered: string | null; legacy: string | null; exported: string;
 onExport: () => void; onImport: () => void; onDownload: (raw: string, name: string) => void; onRestore: () => void;
}) {
 const [confirm, setConfirm] = useState(false);
 const needsSetup = !current;
 return <section className="save-manager" aria-label="Saved games">
  {conflict ? <div className="save-recovery-note save-conflict" role="alert">
   <strong>Autosave paused</strong>
   <p>The saved game changed in another tab. Export this game or save a checkpoint before reopening the browser save.</p>
   {confirm ? <>
    <p>Reopening will discard this tab’s unsaved progress.</p>
    <button className="quiet-button" disabled={importing} onClick={onReopen}>Discard changes and reopen</button>
    <button className="quiet-button" onClick={() => setConfirm(false)}>Cancel</button>
   </> : <button className="quiet-button" disabled={importing} onClick={() => setConfirm(true)}>Reopen browser save</button>}
  </div> : <p className={`save-status ${unavailable ? 'save-status-warning' : ''}`} role="status">
   <Icon name={unavailable ? 'help' : 'check'}/>
   {unavailable ? 'Autosave is unavailable. Export your game before closing this tab.' : needsSetup ? 'Start or import a campaign to save your progress.' : 'Your progress is saved in this browser after every move.'}
  </p>}
  <div className="settings-buttons">
   <button className="quiet-button" disabled={needsSetup} onClick={onExport}><Icon name="download"/>Export game</button>
   <button className="quiet-button" disabled={importing || conflict} onClick={onImport}><Icon name="upload"/>{importing ? 'Verifying game…' : 'Import game'}</button>
  </div>
  <Checkpoints current={current} busy={importing} loadDisabled={conflict} onLoad={onLoad} onDownload={onDownload}/>
  {previous && <div className="save-backup-actions"><p>Your previous campaign is kept when you start or import another game.</p>
   <button className="quiet-button" disabled={importing || conflict} onClick={onRestore}><Icon name="reset"/>Restore previous campaign</button>
   <button className="quiet-button" onClick={() => onDownload(previous, 'lordaeron-previous-campaign.json')}>Download previous campaign</button>
  </div>}
  {recovered && <div className="save-recovery-note"><p>A saved game could not be opened. Its original file is preserved so you can download it for recovery.</p>
   <button className="quiet-button" onClick={() => onDownload(recovered, 'lordaeron-recovery.json')}><Icon name="download"/>Download recovery file</button>
  </div>}
  {legacy && <p className="legacy-save-note">Your previous game uses an earlier rules version. It is preserved in a separate save. <button className="quiet-button" onClick={() => onDownload(legacy, 'lordaeron-previous-rules-backup.json')}><Icon name="download"/>Download previous game</button></p>}
  <BackupText value={exported}/>
 </section>;
}
