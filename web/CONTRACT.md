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

## Gaps found running the screens against `npm run server:mock` (Dec 15)
Screens handle all of these today; nothing here blocks a demo. Listed so the server can close them.

1. **No merge yet.** The room has no `merge`, and nodes have no `prNumber`, `prUrl` or `review`.
   The merge view falls back to "This round's builds" with `/preview/main/` (the app so far), and
   cards say "Built · no PR yet". Once `room.merge` or any `prNumber` arrives, the merge view switches over.
2. **Ticker lines are raw tool calls** (`Bash $ find /vercel/app -type f ...`, `Bash $ node server.js & ...`).
   The screens now rewrite them (`humanStep` in `web/src/view.ts`: "Looking around the code",
   "Trying the app", "Installing express-rate-limit", "Editing app.js"). Better at the source:
   send short human lines in `tick` events.
3. **Saved rooms keep dead preview URLs.** A room saved before V11 had
   `previewUrl: https://sb-….vercel.run/` on its nodes; after a restart that sandbox is gone and the
   card's preview is blank. Suggest: on load, drop non-`/preview/` URLs (or reset old rooms).
4. **Ask with Cognee down** returns `{ ok: false, error: 'fetch failed' }`. The screen shows
   "Memory is not reachable right now". For the checkpoint ID on screen, please return the
   checkpoint as a source `{ source: 'checkpoint', ref: '<Entire checkpoint ID>' }`; the screen
   also picks up a checkpoint ID quoted in the answer text.
5. **Only `WINNERS` requests get built** (default 2). §8c builds every request; until the vote phase
   is dropped, run with `WINNERS` at least the player count.
