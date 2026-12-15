# Contract changes the screens need (Sean → Vidit)

The screens in `web/` follow SCOPE §8c (lobby → submit → build → merge, one PR per request).
They already run against today's server: `vote` shows as submit, `review` shows as merge, and
any field below that is missing is skipped. Nothing breaks before these land; the PR and merge
parts of the screens just stay empty until then.

The screens read everything through `web/src/view.ts`, so the names below are a proposal. Rename
freely and tell Sean; it's a one-file change on the screen side.

## `shared/types.ts`

```ts
export type Phase = 'lobby' | 'submit' | 'build' | 'merge';          // drop 'vote', 'review' → 'merge'
export type NodeStatus =
  | 'queued' | 'building' | 'scanning' | 'ready' | 'broken' | 'failed'
  | 'merged';                                                       // replaces 'pruned'

export interface TreeNode {
  // ...existing fields, minus votes / keepVoterIds...
  prNumber?: number;
  prUrl?: string;
  review?: Review;       // Luxor Code Reviewer, read back from the GitHub API
  merge?: MergeStep;     // what the main agent did with this PR
}

export interface Review {
  state: 'pending' | 'approved' | 'changes_requested' | 'commented';
  summary?: string;
  findings: { severity: 'critical' | 'high' | 'medium' | 'low'; title: string; file?: string; line?: number }[];
}

export interface MergeStep {
  order?: number;        // merge order, used to sort the merge view
  outcome: 'waiting' | 'merging' | 'clean' | 'conflict' | 'broken';
  note?: string;         // one human line, e.g. "Confetti and chime both edited App.jsx. Kept both."
}

export interface Room {
  // ...existing fields...
  merge?: {
    status: 'idle' | 'running' | 'done' | 'failed';
    current?: string;    // node id being merged now
    previewUrl?: string; // '/preview/main/'
    summary?: string;    // one line for the big screen when done
  };
}
```

## Server behaviour the screens assume
- Every submission in the round becomes a node (no vote). `node.playerId` is set, so a phone finds its own card.
- `previewUrl` on a node is a same-origin path (`/preview/<id>/`) so it works through the one ngrok tunnel.
- `merge.note` and `ticker` lines are short human sentences, never raw logs or JSON (they go on a projector).
- Ask Forkcast: `POST /api/ask { question }` → `{ ok, answer, sources: Memory[] }` (already matches).
- `'info'.joinUrl` is the URL in the QR code (set `PUBLIC_URL` to the ngrok URL).

## Building the screens
`cd web && npm install && npm run build` writes `web/dist`, which `server/index.mjs` already serves.
Optional: a root script `"web:build": "npm --prefix web run build"` in `package.json`.
