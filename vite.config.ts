import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { version } from './package.json';
// Which build is running: the host's commit (Vercel sets it; the Docker build passes BUILD_COMMIT) or, on a developer machine, the checked-out one. Shown in Settings.
const commit = (() => { try { return (process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_COMMIT || execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString()).trim().slice(0, 7); } catch { return 'local'; } })();
const build = { version, commit: commit || 'local', date: new Date().toISOString().slice(0, 10) };
// Keep stable content cacheable across UI changes. Practice only needs React, icons and the dice sheet.
function manualChunks(id: string) {
 if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
 if (id.includes('/node_modules/lucide-react/')) return 'icons';
 if (id.includes('/node_modules/zod/')) return 'schema';
 if (id.includes('/src/data/base/')) return 'catalog';
 if (/\/src\/data\/(raster-card-faces|scan-assets|ability-card-faces|full-cards)\.json$/.test(id)) return 'cards';
 if (id.endsWith('/src/components.tsx') || id.endsWith('/src/campaign/parts.tsx')) return 'pieces';
 if (/\/src\/(rules|ai)\//.test(id) && !id.endsWith('/ai/client.ts')) return 'engine';
}
export default defineConfig({
 define: { __BUILD__: JSON.stringify(build) },
 server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy: { '/api': { target: `http://127.0.0.1:${process.env.GAME_SERVER_PORT || 5174}`, ws: true } } },
 build: { rollupOptions: { output: { manualChunks } } },
});
