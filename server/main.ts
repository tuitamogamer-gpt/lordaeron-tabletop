/**
 * The game server for a single machine (a VPS): it serves the built game from `dist/`, and the online tables over a WebSocket
 * at /api/ws. Rooms are kept as files under DATA_DIR. Configuration, all optional:
 *   PORT (8080) · HOST (0.0.0.0) · STATIC_DIR (./dist) · DATA_DIR (./.local-data) · TRUST_PROXY_HOST (one reverse proxy) ·
 *   ALLOWED_ORIGINS, comma separated, for a game page served from another address than this server.
 */
import { lookup } from 'node:dns/promises';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { createGzip } from 'node:zlib';
import { WebSocketServer, type WebSocket } from 'ws';
import { Hub, type Peer } from './hub.js';
import { FileStore, type RoomStore } from './store.js';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json' };
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.txt', '.map']);

/** Only a known last hop may supply the client's address. Direct links to the public port have no such hop. */
export function clientAddress(remote: string, forwarded: string | undefined, proxy?: string | boolean) {
 if (!forwarded || !(proxy === true || proxy === remote)) return remote;
 const value = forwarded.split(',').at(-1)?.trim();
 return value && isIP(value) ? value : remote;
}
export interface ServerOptions { staticDir?: string; store?: RoomStore; dataDir?: string; trustProxy?: boolean; proxyHost?: string; allowedOrigins?: string[]; production?: boolean; }
export function createGameServer(options: ServerOptions = {}) {
 const root = resolve(options.staticDir ?? 'dist'), production = options.production ?? process.env.NODE_ENV === 'production';
 // Which game this server serves: the name of its main script, which changes with every build. A page that was opened before an
 // update runs another one; told so when it connects, it reloads itself instead of playing old rules against a new server.
 let served: string | undefined;
 const build = () => { if (served === undefined) { try { served = /\/assets\/(index-[\w-]+\.js)/.exec(readFileSync(join(root, 'index.html'), 'utf8'))?.[1] ?? ''; } catch { served = ''; } } return served || undefined; };
 const heartbeat = 25_000;
 const hub = new Hub(options.store ?? new FileStore(join(resolve(options.dataDir ?? '.local-data'), 'rooms')), { build, heartbeat });
 // A recreated Traefik container can change addresses. Until Docker DNS answers, count its connections together.
 let proxy: string | boolean | undefined = options.trustProxy;
 const refreshProxy = async () => {
  if (!options.proxyHost) return;
  try { proxy = (await lookup(options.proxyHost, { family: 4 })).address; }
  catch { proxy = false; }
 };
 const refresh = options.proxyHost ? setInterval(refreshProxy, 60_000).unref() : undefined;
 void refreshProxy();
 const address = (req: IncomingMessage) => clientAddress(req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? 'unknown', String(req.headers['x-forwarded-for'] ?? ''), proxy);
 const allowed = (req: IncomingMessage) => {
  const origin = req.headers.origin; if (!origin) return true;
  try {
   const host = new URL(origin).host;
   return host === (options.trustProxy && req.headers['x-forwarded-host'] || req.headers.host) || !!options.allowedOrigins?.includes(origin) || !production && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  } catch { return false; }
 };
 async function file(req: IncomingMessage, res: ServerResponse, path: string) {
  let target = normalize(join(root, decodeURIComponent(path)));
  if (target !== root && !target.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  let info = await stat(target).catch(() => undefined);
  // Any address that is not a file is the game itself: it reads the room code from the link.
  if (!info?.isFile()) { if (extname(path)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; } target = join(root, 'index.html'); info = await stat(target).catch(() => undefined); }
  if (!info?.isFile()) { res.writeHead(503, { 'Content-Type': 'text/plain' }).end('The game has not been built. Run "npm run build".'); return; }
  const ext = extname(target).toLowerCase(), etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`, page = ext === '.html';
  // Only Vite's fingerprinted bundles are immutable. The unversioned board and other artwork also live in /assets/.
  const immutable = /^\/assets\/[^/]+-[\w-]{8}\.(?:js|css|woff2?)$/.test(path);
  const headers: Record<string, string | number> = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', ETag: etag, 'X-Content-Type-Options': 'nosniff',
   'Referrer-Policy': 'same-origin',
   ...(COMPRESSIBLE.has(ext) ? { Vary: 'Accept-Encoding' } : {}),
   'Cache-Control': page ? 'no-cache' : immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400' };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return; }
  const done = (e?: Error | null) => { if (e) res.destroy(); };
  if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
   res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
   if (req.method === 'HEAD') { res.end(); return; }
   pipeline(createReadStream(target), createGzip(), res, done); return;
  }
  // Audio and large images are asked for in ranges by some browsers.
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
   const start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2])), end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
   if (start > end || start >= info.size) { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end(); return; }
   res.writeHead(206, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${info.size}`, 'Content-Length': end - start + 1 });
   if (req.method === 'HEAD') { res.end(); return; }
   pipeline(createReadStream(target, { start, end }), res, done); return;
  }
  res.writeHead(200, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': info.size });
  if (req.method === 'HEAD') { res.end(); return; }
  pipeline(createReadStream(target), res, done);
 }
 const server = createServer((req, res) => {
  const url = URL.parse(req.url ?? '/', 'http://localhost');
  if (!url) { res.writeHead(400).end(); return; }
  if (url.pathname === '/api/health') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ ok: true, multiplayer: true, rooms: hub.rooms, activeRooms: hub.activeRooms, build: build() })); return; }
  if (url.pathname.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'application/json' }).end('{"error":"Not found"}'); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  file(req, res, url.pathname).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); });
 });
 const wss = new WebSocketServer({ noServer: true, maxPayload: 32_768, perMessageDeflate: false }), connections = new Map<string, number>();
 // Rooms opened from one address in the last hour: a table for friends needs a few, a flood of them is refused.
 const opened = new Map<string, number[]>(), mayOpen = (from: string) => { const now = Date.now(), recent = (opened.get(from) ?? []).filter(t => now - t < 3600_000); if (recent.length >= 30) { opened.set(from, recent); return false; } recent.push(now); opened.set(from, recent); if (opened.size > 5000) for (const [k, v] of opened) if (!v.some(t => now - t < 3600_000)) opened.delete(k); return true; };
 server.on('upgrade', (req, socket, head) => {
  const from = address(req);
  if (stopping || req.url?.split('?')[0] !== '/api/ws' || !allowed(req) || (connections.get(from) ?? 0) >= 24) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => {
   connections.set(from, (connections.get(from) ?? 0) + 1);
   connect(ws, from, () => { const n = (connections.get(from) ?? 1) - 1; if (n > 0) connections.set(from, n); else connections.delete(from); });
  });
 });
 const alive = new WeakMap<WebSocket, boolean>(), pending = new Set<Promise<void>>();
 let stopping: Promise<void> | undefined;
 function connect(ws: WebSocket, from: string, closed: () => void) {
  const peer: Peer = { send: message => { if (ws.readyState === 1) ws.send(JSON.stringify(message)); }, close: () => ws.close(1000) };
  // A table is a few messages a second at its busiest; a flood is a broken or hostile client.
  let windowStart = Date.now(), count = 0, queue = Promise.resolve();
  alive.set(ws, true); ws.on('pong', () => alive.set(ws, true));
  ws.on('message', raw => {
   if (stopping || peer.closed || ws.readyState !== 1) return;
   const now = Date.now(); if (now - windowStart > 10_000) { windowStart = now; count = 0; }
   if (++count > 400) { ws.close(1008, 'Too many messages'); return; }
   let message: unknown; try { message = JSON.parse(raw.toString()); } catch { ws.close(1007, 'Invalid message'); return; }
   if ((message as { t?: unknown } | null)?.t === 'create' && !mayOpen(from)) { peer.send({ t: 'error', message: 'Too many rooms were opened from this address. Try again in an hour.' }); return; }
   // One connection's messages are handled in the order they were sent.
   pending.delete(queue);
   const tail = queue = queue.then(() => hub.receive(peer, message)).catch(() => ws.terminate());
   pending.add(tail);
   void tail.then(() => pending.delete(tail));
  });
  ws.on('close', () => { closed(); hub.leave(peer); });
  ws.on('error', () => ws.close());
 }
 const beat = setInterval(() => {
  for (const ws of wss.clients) {
   if (alive.get(ws) === false) { ws.terminate(); continue; }
   if (ws.readyState !== 1) continue;
   alive.set(ws, false); ws.ping();
   // Browser JavaScript cannot see WebSocket pings. A quiet table still needs a detectable heartbeat.
   ws.send('{"t":"pulse"}');
  }
 }, heartbeat);
 const sweeping = setInterval(() => { void hub.sweep(); }, 60_000);
 beat.unref(); sweeping.unref();
 // Stop accepting work first. Drain every connection's queue before dropping the sockets on a deploy.
 const shutdown = async () => {
  clearInterval(beat); clearInterval(sweeping); clearInterval(refresh);
  const closed = new Promise<void>(done => server.close(() => done()));
  await Promise.all(pending);
  await hub.flush();
  for (const ws of wss.clients) { ws.close(1001); ws.terminate(); }
  wss.close(); server.closeAllConnections();
  await closed;
 };
 const close = () => stopping ??= shutdown();
 return { server, hub, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
 const dev = process.argv.includes('--dev');
 const port = Number(process.env.PORT ?? (dev ? process.env.GAME_SERVER_PORT || 5174 : 8080)), host = process.env.HOST ?? (dev ? '127.0.0.1' : '0.0.0.0'), dataDir = process.env.DATA_DIR ?? '.local-data';
 const store = new FileStore(join(resolve(dataDir), 'rooms'));
 // The Hostinger Docker Manager template sets GAME_REPO and GAME_REF and keeps the old direct port open.
 const dockerManager = process.env.GAME_REPO && process.env.GAME_REF;
 const proxyHost = process.env.TRUST_PROXY_HOST ?? (dockerManager && !process.env.TRUST_PROXY ? 'traefik' : undefined);
 const game = createGameServer({ staticDir: process.env.STATIC_DIR ?? 'dist', store, trustProxy: process.env.TRUST_PROXY === '1', proxyHost, allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',').map(v => v.trim()).filter(Boolean) });
 // Rooms nobody has touched for a month are removed.
 const prune = () => { void store.prune(Date.now() - 30 * 24 * 3600_000).catch(e => console.error('prune failed', e)); };
 prune(); setInterval(prune, 24 * 3600_000).unref();
 game.server.listen(port, host, () => console.log(`Lordaeron game server on http://${host}:${port} · rooms in ${resolve(dataDir)}`));
 let stopping = false;
 for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { if (stopping) return; stopping = true; void game.close().finally(() => process.exit(0)); });
}
