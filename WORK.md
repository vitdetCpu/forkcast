# Forkcast: who builds what

Two people, no overlap. Each owns their folders; touch the other person's only after telling them.
`shared/types.ts` is shared: change it only after telling the other person.

Deadline: **submit by 4:30 PM**. Table judging 4:45. Top 5 on stage 6:00.

---

## Vidit: memory and game server

**Owns:** `orchestrator/memory/`, `scripts/cognee-up.sh`, `server/` (new), the Entire mirror.

| # | Task | Done when | Status |
|---|---|---|---|
| V1 | Cognee memory: recall before each build, remember after | 🧠 memories arrive as `memory` events | ✅ done |
| V2 | **Game server** in `server/`: Express + Socket.IO, one room, 4-letter code, phases `lobby → submit → vote → build → review`, timers, players, submissions, votes | Phones can join, submit and vote. Big screen sees phases change. | ✅ done (`npm run server`, `npm run server:mock`) |
| V3 | Server starts builds through `createOrchestrator()` for the top-voted ideas, folds `BuildEvent`s into `room.nodes` | Nodes appear and update live in `room` | ✅ done |
| V4 | Review outcome: record the kept fork (new trunk) and the pruned ones into memory (`improve`, the learning bonus) | Next round's recall mentions what won or lost | ✅ done |
| V5 | Ask Forkcast endpoint: question → Cognee recall over checkpoints and rounds → short answer with the checkpoint ID | `POST /api/ask` returns an answer citing a checkpoint | ✅ done |
| V6 | Memory quality: separate datasets per source (`rounds`, `checkpoints`, `security`), MCP server instead of REST (MCP bonus), isolation per room | Answers show which source they came from | ✅ done: datasets `forkcast_rounds/_checkpoints/_security`, Ask via Cognee MCP (writes + recall stay REST, see README), isolation by `COGNEE_DATASET` prefix |
| V7 | Make sure the demo's recall comes from **Cognee**, not the file fallback (if the app works the same without Cognee, we're disqualified) | Demo with `MEMORY=cognee`, fallback only on errors | not started |
| V8 | Make the repo public and mirror it on Entire (`entire repo mirror add`) | Repo visible on entire.io with checkpoints | not started |
| V9 | **Plan change (SCOPE §8c), proposed by Sean:** drop the vote phase and build every submission; open a PR per build on the playground repo; add a merge phase where a main agent merges all PRs into `main` and resolves conflicts; record merge outcomes (clean / conflict and how it was resolved / broken) in memory instead of kept/pruned forks | A round ends with every request merged into `main`, and the next round's recall mentions a past conflict | needs Vidit's OK |
| V10 | **Proposed by Sean:** convert `forkcast-playground` to Vite + React (no backend, seed messages in a JSON file, `base: './'`), and update its agent `CLAUDE.md` for React | `npm run build` in the playground makes a working `dist/` | ✅ done (playground `5f3533e`) |
| V11 | **Proposed by Sean:** game server serves each build's `dist/` at `/preview/<id>/` and the merged app at `/preview/main/`; run behind one ngrok tunnel | A phone off Wi-Fi opens a preview through the ngrok URL | ✅ done (ngrok itself not set up yet) |

## Sean: sandboxes and screens

**Owns:** `orchestrator/sandboxes/luxor.mjs` (new), `web/` (new React app), `data/` seed files.

| # | Task | Done when | Status |
|---|---|---|---|
| S1 | **Luxor adapter** `orchestrator/sandboxes/luxor.mjs` (`@luxorai/sandbox`), same interface as `vercel.mjs`. Base image has Node and Claude Code; add Snyk and Entire with a template. The sandbox runs `vite build` and the adapter copies `dist/` back (no preview hosting in the sandbox). Commit it in a tracked session: **this is our demo decision checkpoint.** | `SANDBOX=luxor node spike.mjs "..."` builds the React guestbook and copies `dist/` back | adapter ✅ (`5e723d8`): clone + install + vite build + `dist/` back in 23 s. Blocked: needs `luxor` in the loader in `orchestrator/index.mjs` (shared), and Luxor credits (restricted network blocks AIsa, Snyk API, entire.io) |
| S1b | **Luxor Code Reviewer**: install the GitHub App on `forkcast-playground`, then read each PR's Luxor review back through the GitHub API and show its findings on the card | A build's card shows the reviewer's verdict and top findings | screen side ✅ (reads `node.review`, see `web/CONTRACT.md`); GitHub App + read-back not started |
| S2 | `web/` app: Vite + React, built and served by the game server. Two routes: `/screen` (projector) and `/` (phone). | Runs against a mock `Room` | ✅ done: `cd web && npm run dev`, mock with `?mock=lobby\|submit\|build\|merge` (phone: `&me=p1`) |
| S3 | **Big screen**: lobby (QR + room code + players), submit (countdown, live submissions) | Readable from the back of the room, nothing under ~20px | ✅ done |
| S4 | **PR board**: one card per request with its working agent, status colour, live ticker, 🧠 memory lines, PR number when ready; then the merge view (PRs merging one by one, conflicts resolved) | Matches the build mock-up in SCOPE.md §4 | ✅ done (PR/merge fields wait on `web/CONTRACT.md`) |
| S5 | **Card detail**: click a card for preview iframe, Snyk issues with blame ("← written by step 4"), "Why it did this" (recalled memories with source) | All three visible for one node | ✅ done: click a card (build) or row (merge); also shows Luxor review by severity |
| S6 | **Phone**: join with name, submit with example chips, your request's progress (with 🧠 moment), link to its preview and then the merged app | A full round playable from a phone | ✅ done (checked against `npm run server:mock`) |
| S7 | Ask Forkcast box on the big screen (calls V5) | Answer with checkpoint ID on screen | ✅ done: 🧠 Ask Forkcast button or `A` in lobby/merge; sample answers in `?mock` |
| S8 | Seed data in `data/`: the S1 decision checkpoint excerpt (`checkpoint_<id>.md`, ID on line 1) and a short house-rules note for the guestbook | Loaded into Cognee before round 1 | after S1 |

## Together

| # | Task | When |
|---|---|---|
| T1 | Agree the Socket.IO contract below (5 minutes) | **now**, before V2 and S2 |
| T2 | Wire screens to the real server | after V2 + S2 |
| T3 | Restart test: play 2 rounds, restart Forkcast, show a 🧠 recall | by 4:00 |
| T4 | Snyk scan of this repo, fix findings | by 4:00 |
| T5 | Submission: summary, decision checkpoint ID, optional video | by 4:30 |
| T6 | Table rounds feed memory for the stage demo; record a backup run | 4:45 – 6:00 |

---

## Socket.IO contract (proposal, agree in T1)

Server → everyone: the whole room on every change. Small room, so no diffs.
```ts
'room'        (room: Room)                         // after any change
'node'        (node: TreeNode)                     // optional fast path for ticker updates
```
Phone → server:
```ts
'join'        ({ code, playerId?, name }) → ack { playerId }   // playerId kept in localStorage
'submit'      ({ text }) → ack { ok, error? }
'vote'        ({ submissionId })                    // vote phase
'keep'        ({ nodeId })                          // review phase: vote for the fork to keep
```
Big screen → server (host controls):
```ts
'host:next'   ()                                    // advance phase
'ask'         ({ question }) → ack { answer, sources: Memory[] }
```

**Node colour** is worked out on the screen, not stored:
`failed` or a new high Snyk issue (`snyk.newCode.high + snyk.newDeps.high > 0`) → red ·
`broken` or a new medium issue → amber · `ready` → green · `building`/`scanning`/`queued` → neutral ·
`pruned` → faded. 🧠 colour for anything from `node.memory.recalled`.

Until the server exists, the screens use a mock `Room` built from `runs/<nodeId>.json`.
