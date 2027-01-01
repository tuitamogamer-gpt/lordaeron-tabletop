import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';

const preference = 'lordaeron-table-style-v1';
export type TableStyle = 'sunlit' | 'classic';

export function useTableStyle() {
 const [style, setStyle] = useState<TableStyle>(() => {
  try { return localStorage.getItem(preference) === 'classic' ? 'classic' : 'sunlit'; }
  catch { return 'sunlit'; }
 });
 function change(next: TableStyle) {
  setStyle(next);
  try { localStorage.setItem(preference, next); } catch { /* Keep the choice for this tab. */ }
 }
 return { style, change };
}

const pages = [['board', 'Campaign'], ['cards', 'Card library'], ['heroes', 'Heroes'], ['journal', 'Chronicle'], ['rules', 'Rules']] as const;

/** On the painted table the library and reference pages share a menu so the board has the full width. */
export function TopNavigation({ page, navigate, compact }: { page: string; navigate: (id: string) => void; compact: boolean }) {
 const [expanded, setExpanded] = useState(false);
 const trigger = useRef<HTMLButtonElement>(null);
 const links = useRef<HTMLElement>(null);
 useEffect(() => {
  if (!expanded) return;
  const dismiss = (event: Event) => {
   const target = event.target as Node;
   if (!links.current?.contains(target) && !trigger.current?.contains(target)) setExpanded(false);
  };
  const escape = (event: KeyboardEvent) => {
   if (event.key !== 'Escape') return;
   setExpanded(false);
   trigger.current?.focus();
  };
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
  document.addEventListener('keydown', escape);
  return () => {
   document.removeEventListener('pointerdown', dismiss);
   document.removeEventListener('focusin', dismiss);
   document.removeEventListener('keydown', escape);
  };
 }, [expanded]);
 return <>
  {compact && <button ref={trigger} type="button" className="icon-button table-menu" aria-label="Game menu" aria-controls="campaign-sections"
   aria-expanded={expanded} onClick={() => setExpanded(v => !v)} title="Campaign, library, heroes, chronicle and rules">
   {expanded ? <X size={18}/> : <Menu size={18}/>}
  </button>}
  <nav ref={links} id="campaign-sections" className="topnav" aria-label="Main navigation" data-expanded={expanded}>
   {pages.map(([id, label]) => <button key={id} className={page === id ? 'active' : ''} aria-current={page === id ? 'page' : undefined}
    onClick={() => { setExpanded(false); navigate(id); }}>{label}</button>)}
  </nav>
 </>;
}
