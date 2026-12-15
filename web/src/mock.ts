// Mock Room so the screens run without the game server: open /screen?mock=build or /?mock=submit&me=p1.
// It's a shared Room plus the PR fields proposed in web/CONTRACT.md, animated over time.
// Sample data only.

import type { Room, TreeNode, Memory, NodeStatus } from '../../shared/types';
import type { Review, MergeStep, MergeState, ViewPhase } from './view';

type MockNode = TreeNode & { prNumber?: number; prUrl?: string; review?: Review; merge?: MergeStep };
export type MockRoom = Room & { merge?: MergeState };

const PLAYERS = [
  { id: 'p1', name: 'Jugal' },
  { id: 'p2', name: 'Agam' },
  { id: 'p3', name: 'Priya' },
  { id: 'p4', name: 'Mei' },
  { id: 'p5', name: 'Tomás' },
  { id: 'p6', name: 'Ana' },
];

interface Script {
  id: string;
  player: string;
  prompt: string;
  steps: [number, string][]; // [seconds after start, ticker line]
  doneAt: number;
  end: NodeStatus;
  memory?: Memory[];
  applied?: string;
  snyk?: TreeNode['snyk'];
  review?: Review;
  merge: MergeStep;
}

const zero = { high: 0, medium: 0, low: 0 };
const clean = { code: zero, deps: zero, newCode: zero, newDeps: zero, depsScanned: false, issues: [] };

const SCRIPTS: Script[] = [
  {
    id: 'k3f9qa', player: 'p1', prompt: 'Confetti when someone signs the guestbook',
    steps: [[0, 'Reading the app'], [3, 'Recalling past rounds'], [6, 'Editing App.jsx'], [10, 'Adding canvas-confetti'], [14, 'Building with vite'], [17, 'Scanning with Snyk'], [20, 'Opening the PR']],
    doneAt: 22, end: 'ready',
    memory: [{ text: 'Round 1: a full-screen overlay blocked the sign form. Keep effects pointer-events: none.', source: 'round', ref: 'r1-7xq2' }],
    applied: 'Confetti canvas has pointer-events: none',
    snyk: { ...clean, depsScanned: true },
    review: { state: 'approved', summary: 'Small, self-contained change.', findings: [{ severity: 'low', title: 'Confetti runs on every render of the list', file: 'src/App.jsx', line: 42 }] },
    merge: { order: 1, outcome: 'clean' },
  },
  {
    id: 'b8m2zt', player: 'p2', prompt: 'Play a little chime sound on each new message',
    steps: [[0, 'Reading the app'], [2, 'Recalling past rounds'], [5, 'Editing App.jsx'], [9, 'Adding chime.mp3'], [15, 'Building with vite'], [19, 'Scanning with Snyk'], [24, 'Opening the PR']],
    doneAt: 26, end: 'ready',
    snyk: clean,
    review: { state: 'commented', findings: [{ severity: 'medium', title: 'Autoplay is blocked until the first tap; sound never plays on load', file: 'src/App.jsx', line: 18 }] },
    merge: { order: 2, outcome: 'conflict', note: 'Confetti and chime both edited App.jsx. Kept both.' },
  },
  {
    id: 'q7w1dn', player: 'p3', prompt: 'Dark mode toggle in the header',
    steps: [[0, 'Reading the app'], [2, 'Recalling past rounds'], [4, 'Editing styles.css'], [8, 'Editing Header.jsx'], [11, 'Building with vite'], [13, 'Scanning with Snyk'], [15, 'Opening the PR']],
    doneAt: 16, end: 'ready',
    memory: [
      { text: 'Round 1 dark mode broke the form styles. Scope CSS to the page body.', source: 'round', ref: 'r1-4hd9' },
      { text: 'Checkpoint 8a1c: theme lives in CSS variables on :root.', source: 'checkpoint', ref: '8a1c3e' },
    ],
    applied: 'Scoped dark theme to body.dark',
    snyk: clean,
    review: { state: 'approved', findings: [] },
    merge: { order: 3, outcome: 'clean' },
  },
  {
    id: 'x2p5hv', player: 'p4', prompt: 'Show messages as markdown with links',
    steps: [[0, 'Reading the app'], [3, 'Recalling past rounds'], [6, 'Editing Message.jsx'], [12, 'Rendering HTML from markdown'], [16, 'Building with vite'], [19, 'Scanning with Snyk'], [23, 'Opening the PR']],
    doneAt: 25, end: 'ready',
    memory: [{ text: 'Snyk caught unescaped messages in App.jsx last round. Never use dangerouslySetInnerHTML.', source: 'snyk', ref: 'r2-snyk-3' }],
    snyk: {
      code: { high: 1, medium: 0, low: 0 }, deps: zero, newCode: { high: 1, medium: 0, low: 0 }, newDeps: zero, depsScanned: true,
      issues: [{ source: 'code', severity: 'high', title: 'Cross-site scripting: message HTML rendered without sanitizing', file: 'src/Message.jsx', line: 12, introduced: true, blame: { stepIndex: 4, summary: 'Edit src/Message.jsx' } }],
    },
    review: { state: 'changes_requested', summary: 'Sanitize before rendering.', findings: [{ severity: 'critical', title: 'User HTML reaches dangerouslySetInnerHTML', file: 'src/Message.jsx', line: 12 }] },
    merge: { order: 4, outcome: 'clean', note: 'Fixed the XSS first: sanitized with DOMPurify.' },
  },
  {
    id: 'm4c8ru', player: 'p5', prompt: 'Emoji reactions on each message',
    steps: [[0, 'Reading the app'], [2, 'Recalling past rounds'], [5, 'Editing Message.jsx'], [9, 'Editing seed.json'], [14, 'Building with vite']],
    doneAt: 18, end: 'broken',
    snyk: clean,
    merge: { order: 5, outcome: 'waiting' }, // build failed: no PR, not merged
  },
  {
    id: 'h6t3ye', player: 'p6', prompt: 'A counter of how many people signed today',
    steps: [[0, 'Reading the app'], [4, 'Recalling past rounds'], [8, 'Editing App.jsx'], [13, 'Building with vite'], [16, 'Scanning with Snyk'], [20, 'Opening the PR']],
    doneAt: 21, end: 'ready',
    memory: [{ text: 'Merge conflicts keep landing in App.jsx. Put new UI in its own component.', source: 'round', ref: 'r2-merge' }],
    applied: 'New SignCounter.jsx instead of editing App.jsx',
    snyk: clean,
    review: { state: 'approved', findings: [] },
    merge: { order: 6, outcome: 'clean' },
  },
];

const SUBMIT_AT = [1.5, 3, 4, 6, 8, 9.5]; // seconds into the submit phase each request arrives
const MERGE_EVERY = 3.5;                  // seconds per PR in the merge phase

const preview = (s: Script) => `/mock-preview/?feature=${encodeURIComponent(s.prompt)}`;

function buildNode(s: Script, t: number, round: number, base: number): MockNode {
  const shown = s.steps.filter(([at]) => at <= t).map(([, line]) => line);
  const done = t >= s.doneAt;
  const last = shown[shown.length - 1] ?? '';
  const status: NodeStatus = done ? s.end : t < 0.5 ? 'queued' : /Scanning/.test(last) ? 'scanning' : 'building';
  const recalled = t >= 3 && s.memory ? s.memory : [];
  const ok = s.end === 'ready';
  const n: MockNode = {
    id: s.id, parentId: 'main', round, prompt: s.prompt, playerId: s.player,
    playerName: PLAYERS.find((p) => p.id === s.player)!.name,
    status, branch: `node/${s.id}`, paused: false,
    ticker: done ? [...shown, ok ? 'PR opened' : 'vite build failed'] : shown,
    memory: recalled.length ? { recalled, applied: s.applied } : undefined,
    startedAt: base, finishedAt: done ? base + s.doneAt * 1000 : undefined,
  };
  if (done) {
    n.snyk = s.snyk;
    n.previewUrl = ok ? preview(s) : undefined;
    if (ok) {
      n.prNumber = 20 + SCRIPTS.indexOf(s);
      n.prUrl = `https://github.com/vitdetCpu/forkcast-playground/pull/${n.prNumber}`;
      n.review = t >= s.doneAt + 3 ? s.review : { state: 'pending', findings: [] };
    }
  }
  return n;
}

/** The room `t` seconds into `phase`. */
export function mockRoom(phase: ViewPhase, t: number): MockRoom {
  const round = 3;
  const now = Date.now();
  const base = now - t * 1000;
  const players = Object.fromEntries(PLAYERS.map((p) => [p.id, p]));
  const room: MockRoom = {
    code: 'QKZT', phase: phase === 'merge' ? 'review' : phase, round, parentId: 'main',
    phaseEndsAt: null, nodes: {}, submissions: {}, players,
  };

  if (phase === 'lobby') {
    const joined = Math.min(PLAYERS.length, 2 + Math.floor(t / 2));
    room.players = Object.fromEntries(PLAYERS.slice(0, joined).map((p) => [p.id, p]));
    return room;
  }

  const subsUntil = phase === 'submit' ? t : Infinity;
  SCRIPTS.forEach((s, i) => {
    if (SUBMIT_AT[i] > subsUntil) return;
    room.submissions[`s${i}`] = { id: `s${i}`, round, playerId: s.player, text: s.prompt, voterIds: [], hidden: false };
  });

  if (phase === 'submit') {
    room.phaseEndsAt = base + 60_000;
    return room;
  }

  if (phase === 'build') {
    room.phaseEndsAt = null;
    for (const s of SCRIPTS) room.nodes[s.id] = buildNode(s, t, round, base);
    return room;
  }

  // merge: every build is finished; PRs merge one by one in order.
  const mergeable = SCRIPTS.filter((s) => s.end === 'ready');
  const step = Math.floor(t / MERGE_EVERY);
  for (const s of SCRIPTS) {
    const n = buildNode(s, 999, round, base);
    const i = mergeable.indexOf(s);
    if (i >= 0) n.merge = i < step ? s.merge : i === step ? { order: s.merge.order, outcome: 'merging' } : { order: s.merge.order, outcome: 'waiting' };
    room.nodes[s.id] = n;
  }
  const done = step >= mergeable.length;
  room.merge = {
    status: done ? 'done' : 'running',
    current: done ? undefined : mergeable[step]?.id,
    previewUrl: '/mock-preview/?feature=Merged%20app&merged=1',
    summary: done ? '5 PRs merged. 1 conflict resolved, 1 security issue fixed before merging.' : undefined,
  };
  return room;
}

export const MOCK_PHASES: ViewPhase[] = ['lobby', 'submit', 'build', 'merge'];
export const MOCK_PLAYERS = PLAYERS;
