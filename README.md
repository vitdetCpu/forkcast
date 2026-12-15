# Forkcast

A live game where the audience steers an app. Each round, players submit and vote on feature
ideas, coding agents build the winners in parallel sandboxes, and every build becomes a new fork
in a growing tree. See [SCOPE.md](SCOPE.md) for the game, the judging criteria and the build order.

The app being changed is the **Hackathon Guestbook** in
[`vitdetCpu/forkcast-playground`](https://github.com/vitdetCpu/forkcast-playground). Every node is
a `node/<id>` branch pushed there.

## What's here

| Path | What it is |
|---|---|
| `orchestrator/index.mjs` | `createOrchestrator()`, implementing `Orchestrator` from `shared/types.ts`: `build`, `pause`, `resume`, `kill` |
| `orchestrator/pipeline.mjs` | One node build: sandbox, agent, commit, Entire provenance, Snyk scan, push, preview |
| `orchestrator/parse.mjs` | Snyk and git diff parsing, blame, node color |
| `orchestrator/sandboxes/` | Sandbox adapters: `vercel.mjs` (default) and `local.mjs` (Docker) |
| `orchestrator/memory/` | Team memory: `cognee.mjs` (Cognee REST API) and `file.mjs` (local fallback) |
| `scripts/cognee-up.sh` | Starts Cognee in Docker with AIsa models |
| `server/` | Game server: Express + Socket.IO, game state machine, mock orchestrator and fixtures |
| `shared/types.ts` | The contract between game server, clients and orchestrator. Tell your teammate before changing it. |
| `spike.mjs` | Command-line wrapper to run builds by hand |
| `sandbox/vercel-snapshot.mjs` | One-time: Vercel Sandbox snapshot with Snyk and Entire preinstalled |
| `sandbox/Dockerfile` | Prebuilt image for local Docker sandboxes |

## How a build works

1. Create sandbox `fc-<nodeId>` from the snapshot, clone the playground and check out the parent.
2. Branch `node/<nodeId>` and run `entire enable` so the agent session is recorded.
3. Run Claude Code headless on the prompt, streaming each tool call as a `tick` event.
4. Commit (excluding Entire's own `.claude/` and `.entire/` files) and read
   `entire checkpoint explain HEAD --json` for provenance.
5. Start the app with an empty environment, and run Snyk Code at the same time. The dependency
   scan runs only if `package*.json` changed.
6. Mark each issue **new** (on a line this node added or changed) or **inherited**, and blame new
   ones on the agent edit that wrote them.
7. Push the branch, health-check the preview, emit `result`, then status `ready` or `broken`.

Node color comes from new issues only: high is **red**, medium is **amber**, otherwise **green**,
and **broken** if the app doesn't answer.

Because a node is just sandbox `fc-<id>` plus branch `node/<id>`, `pause`/`resume`/`kill` need
only the node ID. `resume` rebuilds a fresh sandbox from the branch in about 6 s. Before each
build or resume, the oldest idle sandboxes are stopped to stay under `MAX_LIVE_SANDBOXES`
(default 8, since Vercel Hobby allows 10 at once). `onEvict(nodeId)` reports which ones.

## Memory

The agents share a team memory, so each round learns from the earlier ones.

- **Before a build**, the orchestrator recalls memories related to the prompt, passes them to the
  agent as "lessons from earlier rounds", and emits them as a `memory` event (the 🧠 lines).
  The lesson the agent says it applied is saved in `provenance.memory.applied`.
- **After every build**, including failures, it remembers what happened. A `round` memory says
  whether it built and what it changed, a `snyk` memory records each new issue and the step
  that wrote it, and a `checkpoint` memory records the node's Entire checkpoint.
- The game server can add its own memories (winners, pruned forks) with
  `orch.memory.add({ text, source, ref })`, and answer questions with `orch.memory.ask(question)`.

`MEMORY=cognee` uses [Cognee](https://cognee.ai) through its REST API. Start it with
`./scripts/cognee-up.sh`, which runs `cognee/cognee:main` in Docker with AIsa's free
`qwen3.7-flash` and `jina-embeddings-v3`. Memory lives in the `forkcast_cognee_storage` volume
and survives restarts.

- Memories go into three datasets, so every 🧠 line and answer shows its source:
  `forkcast_rounds` (what was built, won, lost, kept or pruned), `forkcast_checkpoints` (Entire
  checkpoints) and `forkcast_security` (Snyk issues with blame). `COGNEE_DATASET` changes the
  `forkcast` prefix, which isolates one game or team from another.
- Recall uses `CHUNKS` search across the three datasets (about 1 s) and drops hits with a distance
  above `COGNEE_MAX_DISTANCE` (0.42).
- `ask` uses `GRAPH_COMPLETION` (about 15 s) through Cognee's **MCP server** (`COGNEE_MCP_URL`,
  started by the same script) as an MCP client, with REST as fallback. Writes and pre-build recall
  stay on REST: REST recall returns the score and dataset per hit, and MCP `remember` in background
  mode stored Cognee's own status notes as memories in testing.
- Writes run in the background, because cognify takes 30–40 s.
- Every memory is also written to `state/memory.jsonl`, which is used if Cognee is down.

`MEMORY=file` uses only `state/memory.jsonl` with keyword recall, and `MEMORY=none` turns memory off.

## Game server

`server/` runs the game: one room, phases `lobby → submit → vote → build → review`, players,
submissions and votes. It builds the top-voted ideas in parallel through the orchestrator, folds
their events into `room.nodes`, and records outcomes in memory (ideas that lost the vote, the fork
kept as the new trunk, forks pruned and why). The room is saved to `state/room.json`.

```bash
npm run server          # real builds (SANDBOX / MEMORY from .env), http://localhost:4000
npm run server:mock     # replays server/fixtures: no sandboxes, no model calls (for the screens)
```

Socket.IO contract: see the header of `server/index.mjs` (matches WORK.md, plus `info`,
`host:reset`, `host:hide` and `resume`). REST mirrors: `GET /api/room`, `GET /api/info`,
`POST /api/ask`, `POST /api/next`. Built screens in `web/dist` are served at `/` and `/screen`.
Timers: `SUBMIT_SECONDS` (60), `VOTE_SECONDS` (30), `REVIEW_SECONDS` (0 = host advances), `WINNERS` (2).

## Setup

```bash
npm install
cp .env.example .env          # fill in the keys (ask your teammate; never commit them)
vercel link && vercel env pull .env.local    # Vercel Sandbox auth (token lasts 12 h)
node sandbox/vercel-snapshot.mjs             # once; put the printed id in .env
```

| Variable | Needed for |
|---|---|
| `PLAYGROUND_REPO` | Repo the agents edit (`owner/name`) |
| `GH_PAT` | Pushing `node/<id>` branches. Use a fine-grained token with Contents: write on the playground repo only. |
| `SNYK_TOKEN` | Snyk scans |
| `AISA_API_KEY` | Agent model through AIsa (default `qwen3.7-flash`, free tier). `AISA_MODEL` to change it. |
| `NOVITA_API_KEY` | Alternative agent model through Novita (used if no AIsa key) |
| `USE_ANTHROPIC=1` + `ANTHROPIC_API_KEY` | Use Anthropic's API directly instead |
| `VERCEL_SANDBOX_SNAPSHOT` | Snapshot id from `sandbox/vercel-snapshot.mjs` |
| `SANDBOX` | `vercel` (default) or `local` |
| `MEMORY` | `cognee`, `file` (default) or `none`. `COGNEE_URL` defaults to `http://localhost:8000`. |

For local Docker sandboxes instead: `docker build -t forkcast-sandbox sandbox`, then `SANDBOX=local`.
Previews are then only on `http://127.0.0.1:<port>`.

## Usage

From the command line:

```bash
node spike.mjs "Add a dark mode toggle in the top right corner"   # build from main
PARENT=<commit sha> node spike.mjs "Show the message count"         # chain off a node
node spike.mjs --pause <nodeId>
node spike.mjs --resume <nodeId>                                     # prints a new preview URL
KILL=1 node spike.mjs "..."                                          # stop the sandbox afterwards
```

Each build is saved to `runs/<nodeId>.json` (gitignored), which doubles as mock data for the UI.

From code:

```js
import { createOrchestrator } from './orchestrator/index.mjs';

const orch = createOrchestrator({ onEvict: (nodeId) => markPaused(nodeId) });
const run = await orch.build({ nodeId, parentSha, prompt }, (event) => {
  // event: { type: 'status' | 'tick' | 'result', nodeId, ... } as in shared/types.ts
});
const previewUrl = await orch.resume(nodeId);
```

`build` never rejects. Failures arrive as status `failed` with a `tick` explaining why.

## Security notes

- Keys live in `.env` / `.env.local` (gitignored). They are passed to sandbox commands only through
  environment variables, never in command arguments.
- The agent never sees `GH_PAT` or `SNYK_TOKEN`. Each is given only to the one command that needs it.
- The preview app runs with an empty environment, and any server the agent left running is killed
  first so it can't keep serving with the agent's API key.
- Agents run with `--dangerously-skip-permissions` on prompts the audience writes, so keep
  `GH_PAT` limited to the playground repo.
