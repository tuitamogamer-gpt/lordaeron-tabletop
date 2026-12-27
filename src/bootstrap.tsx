import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './campaign/recovery.css';
import AppErrorBoundary, { announceUpdate, reloadForUpdate } from './campaign/AppErrorBoundary';
import { useReducedMotion } from './campaign/useReducedMotion';

function MotionPreference() {
 const reduced = useReducedMotion();
 React.useLayoutEffect(() => {
  document.documentElement.toggleAttribute('data-reduce-motion', reduced);
 }, [reduced]);
 return null;
}

// Resolve just the selected screen. The independent drill needs neither the campaign nor its card catalogue.
const practice = new URLSearchParams(window.location.search).get('preview') === 'combat';
const Screen = practice ? React.lazy(() => import('./campaign/BattlePreview')) : React.lazy(() => import('./main'));
// After a deployment, an open tab can ask for code chunks the server no longer has; reload once and resume from the autosave.
window.addEventListener('vite:preloadError',event=>{if(reloadForUpdate()){event.preventDefault();announceUpdate();}});
createRoot(document.getElementById('root')!).render(<React.StrictMode><AppErrorBoundary practice={practice}>
 <MotionPreference/>
 <React.Suspense fallback={<div className="boot" role="status"><b>LORDAERON</b><small>{practice ? 'Preparing combat…' : 'The war table'}</small><i/></div>}>
  <Screen/>
 </React.Suspense>
</AppErrorBoundary></React.StrictMode>);
