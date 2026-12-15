// Mock Room so the screens run without the game server: open /screen?mock=build or /?mock=submit&me=p1.
// It's a shared Room plus the PR fields proposed in web/CONTRACT.md, animated over time.
// Sample data only.

import type { Room, TreeNode, Memory, NodeStatus, Provenance } from '../../shared/types';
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
  files: string[];                  // files the agent edited, in order (becomes provenance.steps)
  checkpointId: string;
}

const zero = { high: 0, medium: 0, low: 0 };
const clean = { code: zero, deps: zero, newCode: zero, newDeps: zero, depsScanned: false, issues: [] };

const SCRIPTS: Script[] = [
  {
    id: 'k3f9qa', player: 'p1', prompt: 'Confetti when someone signs the guestbook',
    steps: [[0, 'Reading the app'], [3, 'Recalling past rounds'], [6, 'Editing App.jsx'], [10, 'Adding canvas-confetti'], [14, 'Building with vite'], [17, 'Scanning with Snyk'], [20, 'Opening the PR']],
    doneAt: 22, end: 'ready',
    memory: [
      { text: 'Round 1: a full-screen overlay blocked the sign form. Keep effects pointer-events: none.', source: 'round', ref: 'r1-7xq2' },
      { text: 'Merge conflicts keep landing in App.jsx. Put new UI in its own component.', source: 'round', ref: 'r2-merge' },
    ],
    applied: 'Confetti lives in its own Confetti.jsx, canvas has pointer-events: none',
    snyk: {
      code: zero, deps: { high: 0, medium: 0, low: 1 }, newCode: zero, newDeps: { high: 0, medium: 0, low: 1 }, depsScanned: true,
      issues: [{ source: 'deps', severity: 'low', title: 'canvas-confetti 1.6.0: prototype pollution in an options merge (fixed in 1.9.3)', file: 'package.json', introduced: true }],
    },
    review: {
      state: 'approved', summary: 'Small, self-contained change. One note on render cost.',
      findings: [{ severity: 'low', title: 'Confetti fires on every render of the message list, not only after a new signature', file: 'src/Confetti.jsx', line: 14 }],
    },
    files: ['src/App.jsx', 'package.json', 'src/Confetti.jsx'], checkpointId: '01MA2C7Q4XK9RT3VB8N5WZ1F6D',
    merge: { order: 1, outcome: 'clean' },
  },
  {
    id: 'b8m2zt', player: 'p2', prompt: 'Play a little chime sound on each new message',
    steps: [[0, 'Reading the app'], [2, 'Recalling past rounds'], [5, 'Editing App.jsx'], [9, 'Adding chime.mp3'], [15, 'Building with vite'], [19, 'Scanning with Snyk'], [24, 'Opening the PR']],
    doneAt: 26, end: 'ready',
    memory: [{ text: 'Snyk flagged an inline event handler in App.jsx in round 2. Attach listeners in useEffect.', source: 'snyk', ref: 'r2-sn41' }],
    applied: 'Chime listener added in useEffect',
    snyk: {
      code: { high: 0, medium: 1, low: 0 }, deps: zero, newCode: zero, newDeps: zero, depsScanned: false,
      issues: [{ source: 'code', severity: 'medium', title: 'Message text written to the page title without encoding', file: 'src/App.jsx', line: 61, introduced: false }],
    },
    review: {
      state: 'commented', summary: 'Works, but the first chime never plays.',
      findings: [
        { severity: 'medium', title: 'Browsers block autoplay until the first tap, so the chime never plays on load', file: 'src/App.jsx', line: 18 },
        { severity: 'low', title: 'chime.mp3 is 480 KB; a short clip would be under 30 KB', file: 'public/chime.mp3' },
      ],
    },
    files: ['src/App.jsx', 'public/chime.mp3', 'src/App.jsx'], checkpointId: '01MA2C9H2PZ7QW4MXK8D3RT5VB',
    merge: { order: 2, outcome: 'conflict', note: 'Confetti and chime both edited App.jsx. Kept both.' },
  },
  {
    id: 'q7w1dn', player: 'p3', prompt: 'Dark mode toggle in the header',
    steps: [[0, 'Reading the app'], [2, 'Recalling past rounds'], [4, 'Editing styles.css'], [8, 'Editing Header.jsx'], [11, 'Building with vite'], [13, 'Scanning with Snyk'], [15, 'Opening the PR']],
    doneAt: 16, end: 'ready',
    memory: [
      { text: 'Round 1 dark mode broke the form styles. Scope CSS to the page body.', source: 'round', ref: 'r1-4hd9' },
      { text: 'The theme lives in CSS variables on :root.', source: 'checkpoint', ref: '01M9XMKJT89KC4PNAX3R3XMY0V' },
    ],
    applied: 'Scoped dark theme to body.dark',
    snyk: { ...clean, depsScanned: false },
    review: { state: 'approved', summary: 'Clean. Theme scoped to body.dark as the house rules ask.', findings: [] },
    files: ['src/styles.css', 'src/Header.jsx'], checkpointId: '01MA2CB5N8VD2XQ7KT4WZ9H3MR',
    merge: { order: 3, outcome: 'clean' },
  },
  {
    id: 'x2p5hv', player: 'p4', prompt: 'Show messages as markdown with links',
    steps: [[0, 'Reading the app'], [3, 'Recalling past rounds'], [6, 'Editing Message.jsx'], [12, 'Rendering HTML from markdown'], [16, 'Building with vite'], [19, 'Scanning with Snyk'], [23, 'Opening the PR']],
    doneAt: 25, end: 'ready',
    // no memory: this is what an agent does without a lesson to recall
    snyk: {
      code: { high: 1, medium: 0, low: 0 }, deps: { high: 0, medium: 1, low: 0 },
      newCode: { high: 1, medium: 0, low: 0 }, newDeps: { high: 0, medium: 1, low: 0 }, depsScanned: true,
      issues: [
        { source: 'code', severity: 'high', title: 'Cross-site scripting: message HTML rendered without sanitizing', file: 'src/Message.jsx', line: 12, introduced: true },
        { source: 'deps', severity: 'medium', title: 'marked 4.0.9: regular expression denial of service (fixed in 4.0.10)', file: 'package.json', introduced: true },
      ],
    },
    review: {
      state: 'changes_requested', summary: 'Sanitize before rendering.',
      findings: [
        { severity: 'critical', title: 'User HTML reaches dangerouslySetInnerHTML', file: 'src/Message.jsx', line: 12 },
        { severity: 'medium', title: 'Links open in the same tab and lose the guestbook', file: 'src/Message.jsx', line: 15 },
        { severity: 'low', title: 'marked is pinned to an old version', file: 'package.json' },
      ],
    },
    files: ['src/Message.jsx', 'package.json', 'src/Message.jsx'], checkpointId: '01MA2CD3K7WQ9ZT5RX2VB8N4HP',
    merge: { order: 4, outcome: 'clean', note: 'Fixed the XSS first: sanitized with DOMPurify.' },
  },
  {
    id: 'm4c8ru', player: 'p5', prompt: 'Emoji reactions on each message',
    steps: [[0, 'Reading the app'], [2, 'Recalling past rounds'], [5, 'Editing Message.jsx'], [9, 'Editing seed.json'], [14, 'Building with vite']],
    doneAt: 18, end: 'broken',
    memory: [{ text: 'Seed messages are read once at build time; a bad seed.json breaks the whole build.', source: 'checkpoint', ref: '01M9XNKACT9PMB1JJCY5RGV1HS' }],
    snyk: clean,
    files: ['src/Message.jsx', 'src/seed.json'], checkpointId: '01MA2CF8T2HX5NQ9VW3KD7RZ4B',
    merge: { order: 5, outcome: 'waiting' }, // build failed: no PR, not merged
  },
  {
    id: 'h6t3ye', player: 'p6', prompt: 'A counter of how many people signed today',
    steps: [[0, 'Reading the app'], [4, 'Recalling past rounds'], [8, 'Editing App.jsx'], [13, 'Building with vite'], [16, 'Scanning with Snyk'], [20, 'Opening the PR']],
    doneAt: 21, end: 'ready',
    memory: [
      { text: 'Merge conflicts keep landing in App.jsx. Put new UI in its own component.', source: 'round', ref: 'r2-merge' },
      { text: 'Round 2 counter used the browser clock and showed tomorrow for late signers. Use the message date.', source: 'round', ref: 'r2-9pc1' },
    ],
    applied: 'New SignCounter.jsx instead of editing App.jsx',
    snyk: { ...clean, depsScanned: false },
    review: {
      state: 'approved',
      findings: [{ severity: 'low', title: '"Today" uses UTC, so the count resets at 4 PM local time', file: 'src/SignCounter.jsx', line: 9 }],
    },
    files: ['src/SignCounter.jsx', 'src/App.jsx'], checkpointId: '01MA2CH6R4ZB8KW2TX9QN5VD3M',
    merge: { order: 6, outcome: 'clean' },
  },
];

/** What the agent did, as Entire records it: read the app, edit each file, build. */
function provenanceOf(s: Script): Provenance {
  const steps: Provenance['steps'] = [
    { tool: 'Read', file: 'src/App.jsx', summary: 'Read src/App.jsx' },
    { tool: 'Read', file: 'src/Message.jsx', summary: 'Read src/Message.jsx' },
    { tool: 'Read', file: 'CLAUDE.md', summary: 'Read the house rules' },
    ...s.files.map((f, i) => ({
      tool: s.files.indexOf(f) < i ? 'Edit' : f.endsWith('.mp3') ? 'Write' : 'Edit',
      file: f, summary: `${f.endsWith('.mp3') ? 'Add' : 'Edit'} ${f}`,
    })),
    { tool: 'Bash', summary: 'Build with vite' },
  ];
  return {
    model: 'claude-sonnet-5-5', filesChanged: [...new Set(s.files)], steps,
    checkpointId: s.checkpointId,
    memory: s.memory ? { recalled: s.memory, applied: s.applied } : undefined,
  };
}

/** Blame each new code issue on the last step that edited its file (as orchestrator/parse.mjs does). */
function withBlame(snyk: TreeNode['snyk'], prov: Provenance): TreeNode['snyk'] {
  if (!snyk) return snyk;
  const issues = snyk.issues.map((i) => {
    if (!i.introduced || i.source !== 'code' || !i.file) return i;
    let idx = -1;
    prov.steps.forEach((st, k) => { if (st.tool !== 'Read' && st.file === i.file) idx = k; });
    return idx >= 0 ? { ...i, blame: { stepIndex: idx, summary: prov.steps[idx].summary } } : i;
  });
  return { ...snyk, issues };
}

const SUBMIT_AT = [1.5, 3, 4, 6, 8, 9.5]; // seconds into the submit phase each request arrives
const MERGE_EVERY = 3.5;                  // seconds per PR in the merge phase

const preview = (s: Script) => `/mock-preview/index.html?feature=${encodeURIComponent(s.prompt)}`;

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
    n.provenance = provenanceOf(s);
    n.snyk = withBlame(s.snyk, n.provenance);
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
    previewUrl: '/mock-preview/index.html?feature=Merged%20app&merged=1',
    summary: done ? '5 PRs merged. 1 conflict resolved, 1 security issue fixed before merging.' : undefined,
  };
  return room;
}

export const MOCK_PHASES: ViewPhase[] = ['lobby', 'submit', 'build', 'merge'];
export const MOCK_PLAYERS = PLAYERS;

// ---- Ask Forkcast (S7) sample answers, used by ?mock and when the game server is not running ----

const DECISION_CHECKPOINT = '01MA1ZK3W8QH5RT2VX9ND4BM7C'; // sample: the "switch to Luxor" decision

export function mockAnswer(question: string): { answer: string; sources: Memory[] } {
  const q = question.toLowerCase();
  if (/reaction|emoji/.test(q)) {
    return {
      answer: 'Tomás asked for emoji reactions in round 3. The agent edited seed.json and the build broke, so it never merged. A later round kept reactions in their own component and left the seed file alone.',
      sources: [
        { text: 'Emoji reactions broke the build by editing seed.json.', source: 'round', ref: 'r3-m4c8' },
        { text: 'Seed messages are read once at build time; a bad seed.json breaks the whole build.', source: 'checkpoint', ref: '01M9XNKACT9PMB1JJCY5RGV1HS' },
      ],
    };
  }
  if (/dark|theme/.test(q)) {
    return {
      answer: 'Dark mode broke the sign form in round 1 because the styles were global. When Priya asked again in round 3, the agent recalled that and scoped the theme to body.dark.',
      sources: [
        { text: 'Round 1 dark mode broke the form styles. Scope CSS to the page body.', source: 'round', ref: 'r1-4hd9' },
        { text: 'The theme lives in CSS variables on :root.', source: 'checkpoint', ref: '01M9XMKJT89KC4PNAX3R3XMY0V' },
      ],
    };
  }
  if (/xss|secur|snyk|markdown|safe/.test(q)) {
    return {
      answer: 'Snyk caught a cross-site scripting bug in the markdown build: message HTML went to the page unsanitized. The main agent sanitized it with DOMPurify before merging, and later agents recall that lesson.',
      sources: [
        { text: 'Cross-site scripting in src/Message.jsx, written by step 6.', source: 'snyk', ref: 'r3-x2p5' },
        { text: 'Merged after sanitizing with DOMPurify.', source: 'round', ref: 'r3-merge' },
      ],
    };
  }
  return {
    answer: 'The builds moved to Luxor sandboxes in one tracked session: each agent builds in its own sandbox, and the game server hosts the built app, so every preview works through one link.',
    sources: [
      { text: 'Decision: switch build sandboxes to Luxor, copy dist/ back, host previews on the game server.', source: 'checkpoint', ref: DECISION_CHECKPOINT },
    ],
  };
}

export const ASK_EXAMPLES = [
  'Why does the guestbook have reactions?',
  'Why is dark mode scoped to the body?',
  'What did Snyk catch?',
  'Why Luxor?',
];
