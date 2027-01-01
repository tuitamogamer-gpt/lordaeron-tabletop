/** Which build is running, so that a player can tell whether the page they see is the latest one. Vite defines it; plain Node (the render check) has none. */
declare const __BUILD__: { version: string; commit: string; date: string };
export const BUILD = typeof __BUILD__ === 'undefined' ? { version: '', commit: 'dev', date: '' } : __BUILD__;
