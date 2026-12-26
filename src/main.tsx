import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import App from './Campaign';
import AppErrorBoundary, { announceUpdate, reloadForUpdate } from './campaign/AppErrorBoundary';
import './campaign/map-navigation.css';
import './campaign/checkpoints.css';
import './styles.css';
import './campaign/styles.css';
import './campaign/design-system.css';
import './campaign/desktop.css';
import './campaign/warcraft.css';
import './campaign/tabletop.css';
import './campaign/map.css';
import './campaign/command-table.css';
import './campaign/character-sheet.css';
import './campaign/combat.css';
import './campaign/full-cards.css';
import './campaign/upgrade.css';
import './campaign/ui-polish.css';
import './campaign/rules-text.css';
import './campaign/premium-ui.css';
import './campaign/ability-cards.css';
import './campaign/quest-visibility.css';
import './campaign/table-overview.css';
import './campaign/thumbnail-cards.css';
import './campaign/desktop-panels.css';
import './campaign/card-gallery.css';
import './campaign/combat-choices.css';
import './campaign/character-dossier.css';
import './campaign/catalog-flow.css';
import './campaign/equipment-flow.css';
import './campaign/setup-flow.css';
import './campaign/smooth-ui.css';
import './campaign/raster-cards.css';
import './campaign/dice.css';
import './campaign/combat-area.css';
import './campaign/screen-fit.css';
import './campaign/saves.css';
import './campaign/decision-flow.css';
import './campaign/readability.css';
import './campaign/board-table.css';
import './campaign/board-3d.css';
import './campaign/scan-assets.css';
import './campaign/audio.css';
import './campaign/combat-board.css';
import './campaign/combat-play.css';
import './campaign/resource-tokens.css';
import './campaign/combat-round.css';
import './campaign/challenge-dialog.css';
import './campaign/stage.css';
import './campaign/party-plan.css';
import './campaign/visible-choices.css';
import './campaign/responsive.css';
import './campaign/finish.css';
import './campaign/party-items.css';
import './campaign/design-polish.css';
import './campaign/onboarding.css';
import './campaign/party-switch.css';
import './campaign/online.css';
import './campaign/battle-motion.css';
import './campaign/combat-room.css';
import './campaign/play-table.css';
import './campaign/action-dialogs.css';
import './campaign/party-setup.css';
import './campaign/kingdom.css';
import './campaign/market-table.css';
import './campaign/table-feel.css';
import './campaign/combat-feedback.css';
import './campaign/chronicle.css';
import './campaign/quest-guide.css';
import './campaign/clean-layout.css';
import { useReducedMotion } from './campaign/useReducedMotion';

function MotionPreference() {
 const reduced = useReducedMotion();
 React.useLayoutEffect(() => {
  document.documentElement.toggleAttribute('data-reduce-motion', reduced);
 }, [reduced]);
 return null;
}

const practice = new URLSearchParams(window.location.search).get('preview') === 'combat';
const BattlePreview = React.lazy(() => import('./campaign/BattlePreview'));
// After a deployment, an open tab can ask for code chunks the server no longer has; reload once and resume from the autosave.
window.addEventListener('vite:preloadError',event=>{if(reloadForUpdate()){event.preventDefault();announceUpdate();}});
createRoot(document.getElementById('root')!).render(<React.StrictMode><AppErrorBoundary>
 <MotionPreference/>
 {practice ? <React.Suspense fallback={<div role="status">Preparing combat…</div>}><BattlePreview /></React.Suspense> : <App />}
</AppErrorBoundary></React.StrictMode>);
