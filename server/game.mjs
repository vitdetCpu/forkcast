// Forkcast game: one room, phases lobby -> submit -> build -> merge -> submit ... (SCOPE §8c:
// every request is built, no voting). Requests are built in sequence, each on top of the last
// one that passed, so every passing request ends up in the live app at /preview/main/.
// Holds the Room (shared/types.ts), runs builds through the orchestrator, and records outcomes
// in team memory. No transport here: index.mjs wires it to Socket.IO.

import fs from 'node:fs';
import path from 'node:path';

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O on a projector
const FINAL = new Set(['ready', 'broken', 'failed', 'pruned', 'merged']);
const id6 = () => Math.random().toString(36).slice(2, 8);

export class GameError extends Error {}

export function createGame({
  orch,
  file = path.resolve('state/room.json'),
  previewDir = path.resolve(process.env.PREVIEW_DIR || 'state/previews'),
  durations = { submit: 60, review: 0 },           // seconds; 0 = host advances by hand
  winners = Infinity,                                // ideas built per round (all, per SCOPE §8c)
  onChange = () => {},
  onNode = () => {},
  log = console.log,
}) {
  let room = load() ?? newRoom();
  let timer = null;
  publishTrunk();
  save();

  /** The live app at /preview/main/ is the current trunk's build (no PR merge agent yet). */
  function publishTrunk() {
    const src = path.join(previewDir, room.parentId);
    if (room.parentId === 'main' || !fs.existsSync(path.join(src, 'index.html'))) return;
    const dst = path.join(previewDir, 'main');
    fs.rmSync(dst, { recursive: true, force: true });
    fs.cpSync(src, dst, { recursive: true });
  }

  /** Builds are done (each passing one is already live): summarise the round. */
  function enterMerge() {
    publishTrunk();
    const nodes = roundNodes();
    const live = nodes.filter((n) => n.status === 'merged');
    room.merge = {
      status: 'done',
      round: room.round,
      current: room.parentId,
      previewUrl: '/preview/main/',
      summary: live.length
        ? `${live.length} of ${nodes.length} requests are live: ${live.map((n) => n.playerName).join(', ')}`
        : 'No build passed this round',
    };
    setPhase('merge', durations.review);
  }

  function newRoom() {
    const code = Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
    return {
      code, phase: 'lobby', phaseEndsAt: null, round: 0, parentId: 'main',
      nodes: {
        main: {
          id: 'main', parentId: null, round: 0, prompt: 'The Hackathon Guestbook', playerId: null,
          playerName: 'starter', status: 'ready', branch: 'main', paused: true, ticker: [],
        },
      },
      submissions: {}, players: {},
    };
  }

  function load() {
    try {
      const r = JSON.parse(fs.readFileSync(file, 'utf8'));
      // Builds don't survive a restart; timers are re-armed on the next phase change.
      for (const n of Object.values(r.nodes)) {
        if (!FINAL.has(n.status)) { n.status = 'failed'; n.ticker = [...n.ticker, 'interrupted by a server restart'].slice(-20); }
      }
      if (r.phase === 'build' || r.phase === 'review') r.phase = 'merge';
      if (r.phase === 'vote') r.phase = 'submit';
      // Sandbox preview URLs from before static previews are dead after a restart.
      for (const n of Object.values(r.nodes)) if (n.previewUrl && !n.previewUrl.startsWith('/preview/')) delete n.previewUrl;
      r.phaseEndsAt = null;
      log(`loaded room ${r.code} (round ${r.round}, ${Object.keys(r.nodes).length} nodes)`);
      return r;
    } catch {
      return null;
    }
  }

  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(room, null, 1));
    onChange(room);
  }

  const remember = (text, ref) =>
    orch.memory?.add({ source: 'round', ref, text }).catch((e) => log(`memory write failed: ${e.message}`));

  function setPhase(phase, seconds = 0) {
    clearTimeout(timer);
    room.phase = phase;
    room.phaseEndsAt = seconds ? Date.now() + seconds * 1000 : null;
    if (seconds) timer = setTimeout(() => { try { next(); } catch (e) { log(`auto-advance: ${e.message}`); } }, seconds * 1000);
    log(`round ${room.round}: ${phase}`);
  }

  const roundSubs = () => Object.values(room.submissions).filter((s) => s.round === room.round && !s.hidden);
  const roundNodes = () => Object.values(room.nodes).filter((n) => n.round === room.round && n.id !== 'main');

  // ---- phase transitions ---------------------------------------------------------------

  function next() {
    switch (room.phase) {
      case 'lobby':
        room.round += 1;
        setPhase('submit', durations.submit);
        break;
      case 'submit':
        if (!roundSubs().length) { setPhase('submit', durations.submit); break; } // nobody wrote anything yet
        startBuilds();
        break;
      case 'build':
        if (roundNodes().some((n) => !FINAL.has(n.status))) throw new GameError('builds are still running');
        enterMerge();
        break;
      case 'merge':
        room.round += 1;
        setPhase('submit', durations.submit);
        break;
    }
    save();
  }

  /**
   * Every request is built, one after another, each on top of the previous one that passed, so
   * every passing request ends up in the live app (/preview/main/ updates after each one).
   */
  function startBuilds() {
    const subs = roundSubs().slice(0, winners); // submission order: first to submit builds first
    setPhase('build');
    const nodes = subs.map((s) => {
      const node = {
        id: id6(), parentId: room.parentId, round: room.round, prompt: s.text,
        playerId: s.playerId, playerName: room.players[s.playerId]?.name ?? 'someone',
        status: 'queued', branch: '', paused: false, ticker: [],
      };
      node.branch = `node/${node.id}`;
      room.nodes[node.id] = node;
      return node;
    });
    nodes.forEach((n, i) => { if (i) n.ticker = [`waiting for ${nodes[i - 1].playerName}'s build to finish`]; });
    save();
    chain(nodes);
  }

  async function chain(nodes) {
    for (const node of nodes) {
      const parent = room.nodes[room.parentId];
      node.parentId = parent.id;
      try {
        await orch.build({ nodeId: node.id, parentSha: parent.commitSha || 'main', prompt: node.prompt }, (e) => apply(node.id, e));
      } catch (err) {
        apply(node.id, { type: 'status', nodeId: node.id, status: 'failed' });
        apply(node.id, { type: 'tick', nodeId: node.id, line: `build failed: ${err.message}` });
      }
      if (node.status === 'ready' && node.commitSha) {
        // In the live app now; the next request builds on top of it.
        node.status = 'merged';
        room.parentId = node.id;
        publishTrunk();
        remember(`Round ${room.round}: "${node.prompt}" by ${node.playerName} was built on top of "${parent.prompt}" and is live in the app (node ${node.id}).`, node.id);
      } else {
        const why = node.status === 'broken' ? 'broke the build' : 'failed to build';
        remember(`Round ${room.round}: "${node.prompt}" by ${node.playerName} ${why}, so it was left out of the app (node ${node.id}).`, node.id);
      }
      onNode(node);
      save();
    }
    if (room.phase === 'build') { enterMerge(); save(); }
  }

  /** Fold a BuildEvent into its node. */
  function apply(nodeId, e) {
    const n = room.nodes[nodeId];
    if (!n) return;
    if (e.type === 'status') {
      n.status = e.status;
      if (e.status === 'building') n.startedAt = Date.now();
      if (FINAL.has(e.status)) n.finishedAt = Date.now();
    } else if (e.type === 'tick') {
      n.ticker = [...n.ticker, e.line].slice(-20);
    } else if (e.type === 'memory') {
      n.memory = { recalled: e.recalled };
    } else if (e.type === 'result') {
      Object.assign(n, { commitSha: e.commitSha, previewUrl: e.previewUrl, snyk: e.snyk, provenance: e.provenance, sandboxId: `fc-${nodeId}` });
      if (e.provenance?.memory) n.memory = { recalled: e.provenance.memory.recalled, applied: e.provenance.memory.applied };
    }
    onNode(n);
    save();
  }

  // ---- player actions ------------------------------------------------------------------

  const need = (phase) => { if (room.phase !== phase) throw new GameError(`not in ${phase} phase`); };
  const player = (playerId) => {
    const p = room.players[playerId];
    if (!p) throw new GameError('join first');
    return p;
  };

  return {
    get room() { return room; },
    next,

    join({ name, playerId }) {
      const clean = String(name || '').trim().slice(0, 24);
      if (playerId && room.players[playerId]) {
        if (clean) room.players[playerId].name = clean;
      } else {
        if (!clean) throw new GameError('name required');
        playerId = id6() + id6();
        room.players[playerId] = { id: playerId, name: clean };
      }
      save();
      return { playerId };
    },

    /** One idea per player per round; submitting again replaces it. */
    submit({ playerId, text }) {
      need('submit');
      player(playerId);
      const clean = String(text || '').trim().slice(0, 140);
      if (!clean) throw new GameError('write an idea first');
      const mine = Object.values(room.submissions).find((s) => s.round === room.round && s.playerId === playerId);
      if (mine) mine.text = clean;
      else {
        const id = id6();
        room.submissions[id] = { id, round: room.round, playerId, text: clean, voterIds: [], hidden: false };
      }
      save();
    },

    /** One vote per player per round; voting again moves it. */
    vote({ playerId, submissionId }) {
      need('vote');
      player(playerId);
      const target = room.submissions[submissionId];
      if (!target || target.round !== room.round) throw new GameError('no such idea');
      for (const s of roundSubs()) s.voterIds = s.voterIds.filter((v) => v !== playerId);
      target.voterIds.push(playerId);
      save();
    },

    /** Review: vote for the fork to keep. */
    keep({ playerId, nodeId }) {
      need('merge');
      player(playerId);
      const target = room.nodes[nodeId];
      if (!target || target.round !== room.round || target.id === 'main') throw new GameError('no such fork');
      for (const n of roundNodes()) n.keepVoterIds = (n.keepVoterIds ?? []).filter((v) => v !== playerId);
      target.keepVoterIds.push(playerId);
      save();
    },

    hide({ submissionId, hidden = true }) {
      const s = room.submissions[submissionId];
      if (!s) throw new GameError('no such idea');
      s.hidden = hidden;
      save();
    },

    /** Fresh sandbox for a node whose sandbox was paused or evicted. */
    async resume(nodeId) {
      const n = room.nodes[nodeId];
      if (!n || !n.commitSha) throw new GameError('nothing to resume');
      n.previewUrl = await orch.resume(nodeId);
      n.paused = false;
      onNode(n);
      save();
      return n.previewUrl;
    },

    markPaused(nodeId) {
      const n = room.nodes[nodeId];
      if (!n) return;
      n.paused = true;
      onNode(n);
      save();
    },

    /** The starting app (playground main) was built: give the trunk its preview. */
    setMain({ previewUrl, commitSha }) {
      Object.assign(room.nodes.main, { previewUrl, commitSha, paused: false });
      publishTrunk(); // the local build of main just overwrote /preview/main/; put the trunk back
      onNode(room.nodes.main);
      save();
    },

    /** Start over with a new room code. Memory is kept. */
    reset() {
      clearTimeout(timer);
      room = newRoom();
      save();
    },
  };
}
