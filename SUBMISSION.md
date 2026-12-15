# Forkcast: submission summary

**Track 3: Multi-Agent Teams With Shared Memory**

**One line:** a live game where the audience steers an app. Judges scan a QR code, submit feature
requests from their phones, and every request is built by its own coding agent in its own sandbox,
in parallel. The agents share one Cognee memory, so each round learns from every earlier round
(what was built, what broke, what Snyk caught), even after a full restart.

- Repo: https://github.com/vitdetCpu/forkcast (orchestrator, game server, screens)
- App the agents edit: https://github.com/vitdetCpu/forkcast-playground (every build is a `node/<id>` branch)
- **Decision checkpoint:** `01M9Y0D38PG928MGWQ2DC653F9` (commit `5e723d8`, the move of build
  sandboxes to Luxor)

## The problem

Teams now run many coding agents at once, and those agents share no context. They redo work,
repeat the same mistakes and reintroduce the same security bugs, and nobody can see why a change
exists. Forkcast makes every agent change **traceable** (Entire: how it was built), **checked**
(Snyk: what's risky, and which agent step wrote it) and **remembered** (Cognee: what the team
built, rejected and learned).

## How it works

1. **Lobby:** judges scan the QR code (one ngrok URL) and join with a name.
2. **Submit:** each judge sends a feature request ("Add a dark mode toggle").
3. **Build:** every request gets its own sandbox and its own Claude Code agent, all in parallel
   (about 60 s for two builds in our last run). Each build:
   - **recalls** related memories from Cognee and gives them to the agent as lessons (shown live
     as 🧠 lines on the card);
   - edits the React app, commits on its own branch with an Entire checkpoint;
   - runs `vite build` (the health check) and Snyk Code, marks each issue **new** or
     **inherited** and blames new ones on the exact agent edit that wrote them;
   - pushes the branch and serves its build at `/preview/<id>/`;
   - **writes** what happened back into Cognee.
4. **Merge:** the big screen shows every card with its preview, Snyk results, review and
   "Why it did this" (the memories it recalled and the lesson it says it applied).
5. **Ask Forkcast:** anyone can ask "why does the guestbook have an admin page?" and get an answer
   from the knowledge graph, with its sources.

## Cognee: memory is load-bearing

**Datasets** (one per source, so every recall and answer shows where it came from):

| Dataset | What goes in |
|---|---|
| `forkcast_rounds` | every request and its outcome: built green/amber, broke the build, failed, files changed |
| `forkcast_checkpoints` | the Entire checkpoint for every build: agent steps and files |
| `forkcast_security` | every new Snyk issue: file, line, severity and the agent step that wrote it |

**How agents use memory at runtime:**

- **Before every build**, the orchestrator recalls the closest memories across all three datasets
  (Cognee `CHUNKS` search, about 1 s, with a distance cutoff so unrelated rounds aren't injected)
  and adds them to the agent's instructions as "lessons from earlier rounds".
- **After every build**, including failures, it writes what happened (`remember`, cognified in the
  background).
- **Ask Forkcast** answers in sentences from the knowledge graph (`GRAPH_COMPLETION`).

**Evidence it changes behaviour:** a second "admin ping tool" request recalled the Snyk issues the
first ping tool introduced. The agent replied *"Lesson applied: Fixed both flagged Snyk issues"*,
and neither issue came back. The first ping tool, built before any memory existed, had shipped both.

**Memory across a fresh start:** Cognee runs in Docker with a persistent volume. We restarted
and recreated the Cognee containers: recall and Ask still returned the earlier rounds.

**Models:** Cognee's LLM and embeddings run through AIsa (`qwen3.7-flash`, `jina-embeddings-v3`),
the same provider as the coding agents.

## Entire

- **Inside every build sandbox:** `entire enable --agent claude-code` before the agent runs, so each
  build's agent session becomes a checkpoint on its commit. `entire checkpoint explain HEAD --json`
  feeds each card's provenance (files, steps, tokens) and the `forkcast_checkpoints` dataset.
- **On this repo:** Entire is enabled, so our coding sessions are checkpoints (21 so far), pushed
  with the code. The repo is mirrored on Entire.
- **Decision checkpoint:** `01M9Y0D38PG928MGWQ2DC653F9`, the switch of build sandboxes to Luxor
  (after Novita, local Docker and Vercel Sandbox, all still available as adapters).

## Security (Snyk)

Snyk Code runs inside every build sandbox (and Snyk Open Source when dependencies change). Each new
issue is matched to the lines the agent changed (`git diff -U0`) and blamed on the agent edit that
wrote it ("← written by Edit App.jsx"). Issues on untouched lines are shown as inherited and don't
change the card's colour. Every new issue goes into `forkcast_security`, so later agents avoid it.

## Bonuses

- **Visible memory:** 🧠 lines on every card, and "Why it did this" with each memory's source.
- **App explains its own development:** Ask Forkcast, answered from Cognee with sources.
- **MCP:** Ask Forkcast calls Cognee's MCP server (`cognee-mcp`, `recall` tool) as an MCP client.
- **Isolation:** datasets are namespaced by a prefix (`COGNEE_DATASET`) per game or team.
- **Learning from outcomes:** failures, broken builds and Snyk findings are all written back and
  recalled by later builds.

## Stack

Node + Express + Socket.IO (game server) · Vite + React (big screen and phones) · Claude Code
headless (agents) · AIsa (every model call) · Cognee + cognee-mcp in Docker (memory) · Luxor and
Vercel Sandbox (build sandboxes) · Snyk (scans) · Entire (provenance) · ngrok (one URL for phones
and previews).

## Run it

```bash
npm install && npm run web:build
./scripts/cognee-up.sh          # Cognee API :8000 + MCP :8001
npm run server                  # http://localhost:4000/screen (big screen), / (phones)
ngrok http 4000                 # set PUBLIC_URL to the ngrok URL for the QR code
```

Keys go in `.env` (see `.env.example`). Details: [README.md](README.md).

## Known limits

- Builds are not yet opened as pull requests or merged by a main agent (planned in SCOPE §8c):
  each round builds on the playground's `main`.
- The free `qwen3.7-flash` model is slow on some runs (20–130 s per agent).
