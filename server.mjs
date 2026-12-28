// Static file server + WebSocket multiplayer for DUST PROTOCOL.
// Run: npm start  ->  http://localhost:8137
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createMatch } from './src/host/match.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_PORT = 8137;
const PORT_ENV = process.env.PORT ? Number(process.env.PORT) : null;
const MAX_PORT_TRIES = 10;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
};

const MAX_MESSAGE_BYTES = 16 * 1024;

const match = createMatch();

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('method not allowed');
      return;
    }
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/') path = '/index.html';
    // Only public game assets are served; project files stay private.
    if (path.includes('\\') || path.includes('\0')) throw new Error('forbidden');
    const segments = path.split('/').filter(Boolean);
    if (segments.some(part => part.startsWith('.'))) throw new Error('forbidden');
    const publicAsset = path === '/index.html'
      || (/^\/src\/.+\.js$/.test(path))
      || path === '/lib/three.module.min.js'
      || (/^\/assets\/audio\/.+\.mp3$/.test(path));
    if (!publicAsset) throw new Error('forbidden');
    const file = resolve(ROOT, '.' + path);
    const withinRoot = relative(ROOT, file);
    if (isAbsolute(withinRoot) || withinRoot === '..' || withinRoot.startsWith('..' + sep)) {
      throw new Error('forbidden');
    }
    let data = await readFile(file);
    // Tells the page that there is a server to play with others on.
    if (path === '/index.html') data = Buffer.from(data.toString().replace('name="multiplayer" content="off"', 'name="multiplayer" content="on"'));
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE_BYTES });

wss.on('connection', (ws) => {
  const id = match.connect({ send: (text) => { if (ws.readyState === 1) ws.send(text); }, close: () => ws.close() });
  if (id === null) return;
  ws.on('message', (data) => match.receive(id, data));
  ws.on('close', () => match.leave(id));
  ws.on('error', () => match.leave(id));
});

function listen(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port);
  });
}

async function start() {
  const startPort = PORT_ENV || DEFAULT_PORT;
  let port = startPort;

  for (let attempt = 0; attempt < MAX_PORT_TRIES; attempt++) {
    try {
      port = await listen(startPort + attempt);
      break;
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err;

      const tried = startPort + attempt;
      if (PORT_ENV) {
        console.error(`\nPort ${tried} is already in use.`);
        console.error('Another DUST PROTOCOL server may already be running.');
        console.error(`Open http://localhost:${tried} or stop the other process:\n`);
        console.error(`  netstat -ano | findstr :${tried}`);
        console.error(`  taskkill /PID <PID> /F\n`);
        process.exit(1);
      }

      if (attempt === 0) {
        console.warn(`Port ${tried} is already in use — trying the next port…`);
        console.warn(`(If the game is already running, open http://localhost:${tried})\n`);
      }

      if (attempt === MAX_PORT_TRIES - 1) {
        console.error(`No free port found between ${startPort} and ${startPort + MAX_PORT_TRIES - 1}.`);
        process.exit(1);
      }
    }
  }

  if (port !== startPort) {
    console.log(`Started on port ${port} instead of ${startPort}.`);
  }
  console.log(`DUST PROTOCOL running at http://localhost:${port}`);
  console.log(`Multiplayer WebSocket on ws://localhost:${port}`);
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  process.exit(1);
});
