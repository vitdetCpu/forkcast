// Forkcast game server: Express + Socket.IO, one room. Serves the built screens from web/dist.
//   npm run server                 real builds (orchestrator; SANDBOX/MEMORY from .env)
//   ORCH=mock npm run server       replays server/fixtures, no sandboxes or model calls
// Env: PORT (4000), PUBLIC_URL (join link in the QR; default http://<LAN IP>:PORT),
//      SUBMIT_SECONDS (60), VOTE_SECONDS (30), REVIEW_SECONDS (0 = host advances), WINNERS (2)
//
// Socket.IO contract (WORK.md):
//   server -> all:  'room' (Room) on every change, 'node' (TreeNode) on node updates,
//                   'info' ({ code, joinUrl, orchestrator }) on connect
//   phone:          'join' ({ code?, playerId?, name }) ack { ok, playerId }
//                   'submit' ({ text }) · 'vote' ({ submissionId }) · 'keep' ({ nodeId })  ack { ok, error? }
//   big screen:     'host:next' () · 'host:reset' () · 'host:hide' ({ submissionId, hidden })
//                   'resume' ({ nodeId }) ack { ok, previewUrl }
//                   'ask' ({ question }) ack { ok, answer, sources: Memory[] }

import dotenv from 'dotenv';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { createGame, GameError } from './game.mjs';
import { buildLocally } from './previews.mjs';

dotenv.config({ quiet: true });
dotenv.config({ path: '.env.local', quiet: true });

const PORT = Number(process.env.PORT || 4000);
const lanIp = Object.values(os.networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address ?? 'localhost';
const JOIN_URL = process.env.PUBLIC_URL || `http://${lanIp}:${PORT}`;
const log = (msg) => console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);

// ---- orchestrator (real or mock) -----------------------------------------------------------
let game;
let orch;
if (process.env.ORCH === 'mock') {
  const { createMockOrchestrator } = await import('./mock-orchestrator.mjs');
  const memory = process.env.MEMORY === 'none' ? null
    : process.env.MEMORY === 'cognee' ? (await import('../orchestrator/memory/cognee.mjs')).createCogneeMemory()
    : (await import('../orchestrator/memory/file.mjs')).createFileMemory();
  orch = createMockOrchestrator({ memory });
} else {
  const { createOrchestrator } = await import('../orchestrator/index.mjs');
  orch = createOrchestrator({ onEvict: (nodeId) => game?.markPaused(nodeId) });
}
log(`orchestrator: ${JSON.stringify(orch.config)}`);

// ---- http + sockets ------------------------------------------------------------------------
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } }); // Vite dev server runs on another port

game = createGame({
  orch,
  durations: {
    submit: Number(process.env.SUBMIT_SECONDS ?? 60),
    vote: Number(process.env.VOTE_SECONDS ?? 30),
    review: Number(process.env.REVIEW_SECONDS ?? 0),
  },
  winners: Number(process.env.WINNERS || 2),
  onChange: (room) => io.emit('room', room),
  onNode: (node) => io.emit('node', node),
  log,
});

const info = () => ({ code: game.room.code, joinUrl: `${JOIN_URL}/?room=${game.room.code}`, orchestrator: orch.config });

async function ask(question) {
  const q = String(question || '').trim().slice(0, 300);
  if (!q) throw new GameError('ask a question');
  if (!orch.memory) throw new GameError('memory is off');
  const [sources, answer] = await Promise.all([
    orch.memory.recall({ prompt: q }).catch(() => []),
    orch.memory.ask ? orch.memory.ask(q) : Promise.resolve(null),
  ]);
  return { answer: answer || sources.map((s) => s.text).join('\n') || 'Nothing in memory about that yet.', sources };
}

/** Wrap a handler so it always acks { ok, ...result } or { ok: false, error }. */
const handle = (fn) => async (payload, ack) => {
  if (typeof payload === 'function') { ack = payload; payload = {}; }
  try {
    const result = await fn(payload ?? {});
    ack?.({ ok: true, ...(result ?? {}) });
  } catch (err) {
    if (!(err instanceof GameError)) log(`error: ${err.stack || err}`);
    ack?.({ ok: false, error: err.message });
  }
};

io.on('connection', (socket) => {
  socket.emit('info', info());
  socket.emit('room', game.room);
  const me = () => socket.data.playerId;

  socket.on('join', handle(({ playerId, name }) => {
    const res = game.join({ playerId, name });
    socket.data.playerId = res.playerId;
    return res;
  }));
  socket.on('submit', handle(({ text }) => game.submit({ playerId: me(), text })));
  socket.on('vote', handle(({ submissionId }) => game.vote({ playerId: me(), submissionId })));
  socket.on('keep', handle(({ nodeId }) => game.keep({ playerId: me(), nodeId })));

  socket.on('host:next', handle(() => game.next()));
  socket.on('host:reset', handle(() => { game.reset(); io.emit('info', info()); }));
  socket.on('host:hide', handle(({ submissionId, hidden }) => game.hide({ submissionId, hidden })));
  socket.on('resume', handle(async ({ nodeId }) => ({ previewUrl: await game.resume(nodeId) })));
  socket.on('ask', handle(({ question }) => ask(question)));
});

// REST mirrors, handy for curl and for anything that isn't a socket.
app.use(express.json());
app.get('/api/room', (_req, res) => res.json(game.room));
app.get('/api/info', (_req, res) => res.json(info()));
const rest = (fn) => async (req, res) => {
  try { res.json({ ok: true, ...((await fn(req.body ?? {})) ?? {}) }); }
  catch (err) { res.status(err instanceof GameError ? 400 : 500).json({ ok: false, error: err.message }); }
};
app.post('/api/ask', rest(({ question }) => ask(question)));
app.post('/api/next', rest(() => game.next()));

// Built apps: every build's dist/ at /preview/<id>/, the playground's main at /preview/main/.
const PREVIEW_DIR = process.env.PREVIEW_DIR || 'state/previews';
app.use('/preview', express.static(path.resolve(PREVIEW_DIR), { extensions: ['html'] }));

// The screens (Sean's web/ app), built with Vite. SPA fallback for /screen and /.
const dist = path.resolve('web/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  app.get('/', (_req, res) => res.type('text').send(`Forkcast server is up. Room ${game.room.code}. web/dist not built yet.`));
}

server.listen(PORT, () => {
  log(`forkcast server on http://localhost:${PORT}  (phones: ${info().joinUrl})`);
  log(`room ${game.room.code}, phase ${game.room.phase}, round ${game.room.round}`);
  // Build the starting app so the trunk has a preview. Not awaited: the game is usable meanwhile.
  if (process.env.PLAYGROUND_REPO) {
    buildLocally({ repo: process.env.PLAYGROUND_REPO, previewDir: PREVIEW_DIR, log })
      .then(({ previewUrl, commitSha }) => game.setMain({ previewUrl, commitSha }))
      .catch((err) => log(`could not build main preview: ${err.message}`));
  }
});
