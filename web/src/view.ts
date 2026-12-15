// View types for the screens, mapped from the shared Room (shared/types.ts).
// The shared contract still has vote/review/pruned; the screens follow SCOPE §8c
// (lobby → submit → build → merge, one PR per request). Fields the server doesn't send yet
// (prNumber, prUrl, review, merge) are read if present, so nothing breaks before Vidit adds them.
// The proposed contract change is in web/CONTRACT.md.

import type { Room, TreeNode, Memory, Issue, Counts, Provenance } from '../../shared/types';

export type { Memory, Issue, Counts, Provenance };

export type ViewPhase = 'lobby' | 'submit' | 'build' | 'merge';
export type CardStatus =
  | 'queued' | 'building' | 'scanning' | 'ready' | 'broken' | 'failed'
  | 'merging' | 'merged';
export type Tone = 'neutral' | 'green' | 'amber' | 'red' | 'purple';

/** One finding from Luxor Code Reviewer on the PR. */
export interface ReviewFinding {
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  file?: string;
  line?: number;
}
export interface Review {
  state: 'pending' | 'approved' | 'changes_requested' | 'commented';
  summary?: string;
  findings: ReviewFinding[];
}
/** What the main agent did with this PR in the merge phase. */
export interface MergeStep {
  order?: number;
  outcome: 'waiting' | 'merging' | 'clean' | 'conflict' | 'broken';
  note?: string; // "Kept both: confetti and sounds both edited App.jsx"
}

export interface Card {
  id: string;
  playerId: string | null;
  playerName: string;
  prompt: string;
  status: CardStatus;
  tone: Tone;
  ticker: string[];
  memories: Memory[];
  applied?: string;
  prNumber?: number;
  prUrl?: string;
  previewUrl?: string;
  review?: Review;
  merge?: MergeStep;
  snyk?: TreeNode['snyk'];
  provenance?: Provenance;
  startedAt?: number;
  finishedAt?: number;
}

export interface ViewSubmission { id: string; playerId: string; playerName: string; text: string }
export interface ViewPlayer { id: string; name: string }

export interface MergeState {
  status: 'idle' | 'running' | 'done' | 'failed';
  current?: string;   // node id being merged
  previewUrl?: string; // merged app, /preview/main/
  summary?: string;
}

export interface ViewRoom {
  code: string;
  phase: ViewPhase;
  phaseEndsAt: number | null;
  round: number;
  players: ViewPlayer[];
  submissions: ViewSubmission[];
  cards: Card[];
  merge: MergeState;
  stats: { memories: number; merged: number; issues: number };
}

// ---- mapping ------------------------------------------------------------------------------

/** Fields the screens can use once the server sends them (proposed in web/CONTRACT.md). */
type NodeExtras = Partial<{ prNumber: number; prUrl: string; review: Review; merge: MergeStep }>;
type RoomExtras = Partial<{ merge: MergeState }>;

const PHASES: Record<string, ViewPhase> = {
  lobby: 'lobby', submit: 'submit', vote: 'submit', build: 'build', review: 'merge', merge: 'merge',
};

function cardStatus(n: TreeNode & NodeExtras): CardStatus {
  const s = n.status as string;
  if (n.merge?.outcome === 'clean' || n.merge?.outcome === 'conflict' || s === 'merged' || s === 'conflict') return 'merged';
  if (n.merge?.outcome === 'merging') return 'merging';
  if (s === 'pruned') return 'ready';
  return s as CardStatus;
}

const total = (c?: Counts) => (c ? c.high + c.medium + c.low : 0);

export function toneOf(status: CardStatus, snyk?: TreeNode['snyk'], merge?: MergeStep): Tone {
  const newHigh = (snyk?.newCode.high ?? 0) + (snyk?.newDeps.high ?? 0);
  const newMed = (snyk?.newCode.medium ?? 0) + (snyk?.newDeps.medium ?? 0);
  if (status === 'merged') return merge?.outcome === 'broken' ? 'amber' : 'purple';
  if (status === 'failed' || newHigh > 0) return 'red';
  if (status === 'broken' || newMed > 0) return 'amber';
  if (status === 'ready') return 'green';
  return 'neutral';
}

export function toCard(n: TreeNode & NodeExtras): Card {
  const status = cardStatus(n);
  return {
    id: n.id,
    playerId: n.playerId,
    playerName: n.playerName,
    prompt: n.prompt,
    status,
    tone: toneOf(status, n.snyk, n.merge),
    ticker: n.ticker ?? [],
    memories: n.memory?.recalled ?? n.provenance?.memory?.recalled ?? [],
    applied: n.memory?.applied ?? n.provenance?.memory?.applied,
    prNumber: n.prNumber,
    prUrl: n.prUrl,
    previewUrl: n.previewUrl,
    review: n.review,
    merge: n.merge,
    snyk: n.snyk,
    provenance: n.provenance,
    startedAt: n.startedAt,
    finishedAt: n.finishedAt,
  };
}

export function toView(room: Room & RoomExtras): ViewRoom {
  const players = Object.values(room.players);
  const nameOf = (id: string) => room.players[id]?.name ?? 'someone';
  const cards = Object.values(room.nodes)
    .filter((n) => n.id !== 'main' && n.parentId !== null && n.round === room.round)
    .map((n) => toCard(n as TreeNode & NodeExtras))
    .sort((a, b) => (a.merge?.order ?? 99) - (b.merge?.order ?? 99) || (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const submissions = Object.values(room.submissions)
    .filter((s) => s.round === room.round && !s.hidden)
    .map((s) => ({ id: s.id, playerId: s.playerId, playerName: nameOf(s.playerId), text: s.text }));
  const allNodes = Object.values(room.nodes);
  return {
    code: room.code,
    phase: PHASES[room.phase] ?? 'lobby',
    phaseEndsAt: room.phaseEndsAt,
    round: room.round,
    players,
    submissions,
    cards,
    merge: room.merge ?? { status: 'idle', previewUrl: '/preview/main/' },
    stats: {
      memories: allNodes.reduce((sum, n) => sum + (n.memory?.recalled.length ?? 0), 0),
      merged: allNodes.filter((n) => cardStatus(n as TreeNode & NodeExtras) === 'merged').length,
      issues: allNodes.reduce(
        (sum, n) => sum + total(n.snyk?.newCode) + total(n.snyk?.newDeps) + ((n as NodeExtras).review?.findings.length ?? 0),
        0,
      ),
    },
  };
}
