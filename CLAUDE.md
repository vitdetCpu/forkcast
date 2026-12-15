# Forkcast

A live game where the audience steers an app: players submit and vote on feature ideas, coding
agents build the winners in parallel sandboxes, and every build becomes a fork in a growing tree.
Agents share one Cognee memory, so they learn from every past round, even after a restart.

- **What and why:** [SCOPE.md](SCOPE.md) (game, screens, judging, final tech stack in §8, decisions in §8b)
- **Who builds what:** [WORK.md](WORK.md). Stay inside your own folders; ask before touching the other person's.
- **How the orchestrator works and how to run it:** [README.md](README.md)

## Owners
- **Vidit:** `orchestrator/memory/`, `scripts/cognee-up.sh`, `server/` (game server), Entire mirror.
- **Sean:** `orchestrator/sandboxes/daytona.mjs`, `web/` (React screens), `data/` (seed files).
- **Shared:** `shared/types.ts`, `orchestrator/index.mjs`, `orchestrator/pipeline.mjs`. Change only after telling the other person.

## Stack
Node + Express + Socket.IO (server) · Vite + React + React Flow (screens) · Daytona (build
sandboxes, Tier 3) · Claude Code headless (agents) · **AIsa** for every model call · Cognee (memory)
· Snyk (scans in the sandbox) · Entire (provenance). Details in SCOPE.md §8.

## Rules
- **Entire is enabled.** Commit small and often: each commit of agent work becomes a checkpoint.
  Checkpoints (with transcripts) are pushed with the code and the repo will be public, so never
  paste keys, tokens or personal data into a session. Sample data only.
- Keys live in `.env` / `.env.local` (gitignored). Pass secrets to sandbox commands only through
  environment variables, never in command arguments.
- Memory must be load-bearing: never make a feature work the same with Cognee removed.
- Screens are for a projector: dark theme, high contrast, nothing under ~20px, no raw logs or JSON.
- Fetch and merge `origin/main` before starting work and before pushing; the other person moves fast.
