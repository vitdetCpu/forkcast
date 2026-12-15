# Forkcast: scope

**One line:** A live game where the audience steers an app. Judges scan a QR code, join a room and submit feature requests. Every request is built by its own coding agent in its own sandbox and opened as a pull request. A main agent then merges all the PRs into the app. A shared memory means the agents learn from every past round (what merged cleanly, what conflicted, what broke, what Snyk caught), even after a restart.

**The goal is an app that is fun to watch, meaningful, and clean.** Everything below is judged against what the judges see and feel during the demo. If they won't see it, it doesn't get built.

**Track: 3, Multi-Agent Teams With Shared Memory.** Parallel coding agents share one Cognee graph, so they stop repeating each other's mistakes.

---

## 0. Hard requirements (official problem statement)
Submissions close at **4:30 PM**. Table judging runs from 4:45, and the Top 5 demo on stage at 6:00.

| Requirement | How Forkcast meets it |
|---|---|
| 1. Two small sources in Cognee | `rounds` (prompts, who submitted, outcome: merged / conflict resolved / broken / failed, files touched) and `checkpoints` (Entire `checkpoint explain` per node). Plus `security` (Snyk issues blamed to the agent step that wrote them). |
| 2. Recall at runtime | Every build agent recalls before it codes. The review screen recalls to explain each node. |
| 3. Memory across a fresh start | Rounds played at the **4:45 tables** are remembered at the **6:00 stage demo** after a full restart (see §6). |
| 4. Built with Entire, plus one decision checkpoint | This repo mirrored on Entire with `entire enable` before agent changes. Demo one real decision checkpoint (see §7). |
| 5. Memory is load-bearing | Without Cognee, agents walk into the same merge conflicts in the same files, reintroduce bugs that already broke a build, and repeat security issues Snyk already flagged. |

**Weights:** Cognee depth 25%, technical execution 25%, real-world impact 20%, Entire 15%, demo/storytelling 10%, security (Snyk) 5%. Projects where memory feels bolted on are scored down.

## 1. What makes it meaningful (real-world impact, 20%)
**The bottleneck:** teams now run many coding agents at once, and those agents share no context. They redo work, undo decisions, and repeat the same security mistakes, and nobody can see why a change exists.

**Forkcast's answer:** every change is traceable (Entire: how it was built), checked (Snyk: what's risky, and which agent step caused it), and **remembered** (Cognee: what the team wanted, rejected and learned). Each round, the agents get better at this team.

Closing line: *"This is the app you built, and it remembers how."*

## 2. What makes it fun to watch
- **It's a game.** Rounds, countdowns, and judges' names on screen. Every request gets built, so every judge gets a payoff.
- **A board of working agents.** One card per request, each with its agent working live. Cards turn into PRs as they finish.
- **Race tension**: several agents build at once, with a live ticker of what each one is doing.
- **The merge**: the main agent merges every PR into the app, one by one, resolving conflicts on screen ("Jugal's confetti and Agam's sounds both edited app.js. Keeping both.").
- **"It remembers" moments**: a node lights up with what its agent recalled ("Round 1's dark mode broke the form styles, so I'm scoping CSS to the page body"). This is the moment that wins the Cognee score.
- **Gotcha moments**: Snyk flags an issue and points at the exact agent step that wrote it.
- **Payoffs**: a card turning green, a judge's phone buzzing, the merged app going live with everyone's features in it.

## 3. What makes it clean
1. **One idea per screen**, and one idea per phase.
2. **Readable from the back of the room.** Large type, high contrast, dark theme, nothing under ~20px on the big screen.
3. **Calm by default, loud only at payoff.**
4. **Status color does the talking**: building (neutral) → ready (green), broken (amber), failed or high-risk (red), merged (purple). Plus one **memory color** (🧠) for anything recalled from Cognee.
5. **No terminal aesthetics.** The ticker shows short human steps, never raw logs or JSON.
6. **Nothing technical needs explaining.**

---

## 4. The game loop and screens
Phases: `lobby → submit → build → merge`, then the next round builds on the merged app. (No vote phase: every request is built. `shared/types.ts` still says `vote`/`review`; see §8c.)

| Phase | Big screen (projector) | Judge's phone |
|---|---|---|
| **lobby** | QR code + 4-letter room code, players joining, current app | Enter name |
| **submit** | Countdown, submissions appearing (names shown) | "What should this app do next?" + example chips |
| **build** | PR board: one card per request with its working agent, live ticker, status color, 🧠 memory lines; the PR number and preview when ready | Your request's progress, including any 🧠 moment, then a link to its preview |
| **merge** | The main agent merges the PRs one by one: conflicts and how it resolved them, then the live merged app. Each card: Snyk badge, "Why it did this" | Your feature in the merged app |

### Big screen during build (the hero moment)
```
┌──────────────────────────────────────────────────────────────────────┐
│  FORKCAST   Round 3 · Building           ⏱ 1:42      Room  QKZT  ▣  │
│                                                                      │
│  ┌─ Jugal ───────────┐  ┌─ Agam ────────────┐  ┌─ Priya ──────────┐ │
│  │ "confetti"        │  │ "sounds"          │  │ "dark mode"      │ │
│  │ ◐ Editing app.js… │  │ ◐ Scanning…       │  │ ● PR #14 ready   │ │
│  │ 🧠 R1 dark mode   │  │                   │  │   Snyk: clean    │ │
│  │ broke the form    │  │                   │  │                  │ │
│  └───────────────────┘  └───────────────────┘  └──────────────────┘ │
│                                                                      │
│  Next: main agent merges every PR into the app                       │
│  🧠 Memories: 41   ·   Merged: 9   ·   Issues caught: 2              │
└──────────────────────────────────────────────────────────────────────┘
```
- **Click a card** to see the live preview, Snyk results (with "← written by step 4: Edit app.js"), and **"Why it did this"**: the memories it recalled, each tagged with its source (a past round, a checkpoint, or a Snyk finding). This is the visible-memory bonus.
- **Ask Forkcast** (merge/lobby): "Why does the guestbook have reactions?" is answered from memory with the checkpoint ID. This is the "app explains its own development" bonus.

---

## 5. The base app
**The Hackathon Guestbook** ([`forkcast-playground`](https://github.com/vitdetCpu/forkcast-playground)), **rebuilt as a Vite + React app**. Forkcast only supports React apps. Messages are seed data in the app (no backend), so every build is a static `vite build` with `base: './'`, and a build is `ready` only if `vite build` passes. (Today it is Express plus plain HTML/JS; converting it is a task for Vidit, who owns the repo.) Agents follow its `CLAUDE.md`: smallest change, under 10 edits, never commit. Each build is a `node/<id>` branch pushed there and opened as a PR against `main`.

To make it look good on stage:
- **Seed messages** so previews don't look empty (a JSON file in the app).
- **Polish the starting look** for a projector.
- **Steer prompts toward visible changes** with the example chips.

## 6. The fresh-start story (requirement 3)
1. **4:45, table judging:** judges play a round or two. Prompts, outcomes, merge conflicts, Snyk findings and checkpoints all go into Cognee.
2. **Full restart** of Forkcast. Agents start with empty context.
3. **6:00, stage demo:** a new round's agent recalls something from the tables. The node shows 🧠 *"At 4:50, a 'night mode' PR broke the form. Avoiding the same CSS."* Or *"Snyk caught unescaped messages in app.js last round, so I'm using textContent."*
4. **Ask Forkcast:** "Why does it have reactions?" gets an answer citing the checkpoint.

## 7. Entire: our decision checkpoint (15%)
- Mirror **this repo** on Entire and run `entire enable` before the next coding-agent change. Commit small and often. (Build nodes also get their own Entire checkpoints inside the sandboxes, which is already in `spike.mjs`.)
- **Write down checkpoint IDs at real decisions.** Strong candidates already exist in the history:
  - Sandbox provider: Novita → local Docker → Vercel Sandbox adapter.
  - Snyk blame only on lines the agent changed (`git diff -U0`).
  - Recall-before-build, once we show agents repeating a broken build without it.
- Load the chosen checkpoint's `explain` excerpt into Cognee (`data/checkpoint_<id>.md`) for Ask Forkcast.
- **Repo is public and checkpoints include transcripts.** Sample data only. Check `entire checkpoint explain <id> --full` before pushing.

## 8. Under the hood (only what powers the above)

### Final tech stack (agreed)
| Function | Tool |
|---|---|
| Game server | Node + Express + Socket.IO, one process |
| Room state | In memory, plus a JSON snapshot on disk |
| Big screen and phones | Vite + React, built and served by Express |
| PR board | Plain React (no React Flow) |
| Pull requests | GitHub API with `GH_PAT` on the playground repo: open a PR per build; Luxor reviews it; the main agent merges them |
| QR join | `qrcode` npm package |
| Build sandboxes | **Luxor Agent Cloud** sandboxes (`@luxorai/sandbox`, key in `LUXOR_API_KEY`), new adapter `orchestrator/sandboxes/luxor.mjs`. Each is its own VM; the base image already has Node 24 and Claude Code. Sandboxes only build; they don't host previews. Each sandbox is closed once its build files are copied out. |
| Hosting | **ngrok**, one tunnel to the game server on the demo laptop (Hobbyist plan, $10/mo, removes the browser warning page). The game server serves the phone pages, the big screen, and every build's static files at `/preview/<id>/`. The QR code holds the ngrok URL. |
| PR review | **Luxor Code Reviewer** GitHub App on `forkcast-playground`. It reviews each build's PR when it opens (summary plus inline comments, Critical/High/Medium/Low) and approves clean ones. $1 per review. No API: we read its review and comments back through the GitHub API. |
| Coding agent | Claude Code headless (`orchestrator/pipeline.mjs`) |
| Model provider (everything) | **AIsa**, one key (`AISA_API_KEY`). Claude Code via `https://api.aisa.one` (free `qwen3.7-flash` for practice, `claude-sonnet-5-5` for the demo; Claude draws on paid balance) |
| Memory | **Cognee** in a long-lived Daytona sandbox (auto-stop off), MCP server over HTTP. The orchestrator recalls before each build and writes after each node and after review. |
| Memory datasets | `rounds`, `checkpoints`, `security`, plus seed data |
| Cognee's model | AIsa OpenAI-compatible endpoint `https://api.aisa.one/v1`, embeddings `text-embedding-3-small` |
| Ontology (bonus) | Small OWL file: Round, Node, Player, Prompt, File, SnykIssue, Checkpoint |
| Ask Forkcast | Cognee recall, phrased by a short Claude call through AIsa |
| Security scan | Snyk inside each build sandbox (already in the pipeline) |
| Provenance | Entire: enabled on this repo, and `checkpoint explain` for each node |
| Dev runner | `concurrently` |

- **Build pipeline (exists: `orchestrator/`):** sandbox → check out parent on `node/<id>` → `entire enable` → Claude Code headless (model via Novita, AIsa or Anthropic) → commit → `entire checkpoint explain` → `vite build` (the health check) → copy `dist/` back to the game server → Snyk code (and deps if changed) with blame to agent steps → push branch → open PR → status `ready` / `broken` / `failed`. Then **Luxor Code Reviewer** reviews each PR, and the screen shows its findings. Then the **merge step**: a main agent (Claude Code in one Luxor sandbox on `main`) reads the Luxor reviews, fixes or notes blocking findings, merges every PR, resolves conflicts, runs `vite build` and Snyk on the result, pushes, and the merged build is served at `/preview/main/`.
- **Sandboxes:** decided: **Luxor** (replaces Daytona, see §8c). Existing Vercel and local Docker adapters stay as fallbacks.
- **Memory: Cognee (to add).**
  - *Write:* after each node, remember the prompt, player, outcome, files touched, Snyk issues with blame, and the Entire explain. After the merge, record which PRs merged cleanly, which conflicted and how the main agent resolved them, and whether the merged app passed its checks (`improve`, the learning bonus).
  - *Read:* before each build, recall what similar prompts did, what broke, which files keep causing merge conflicts, and what Snyk caught in the touched files. Pass the top few memories into the agent's prompt and stream them to the screen as 🧠 lines.
  - *How:* Cognee is Python and the orchestrator is Node. Run the **Cognee MCP server in a long-lived Daytona sandbox** and call it over HTTP from the orchestrator as an MCP client (MCP bonus).
- **Contract:** add to `shared/types.ts` (tell your teammate first) something like `TreeNode.memory?: { recalled: { text: string; source: 'round' | 'checkpoint' | 'snyk'; ref?: string }[] }` and a `BuildEvent` of type `'memory'`.
- **Security (5%):** Snyk scan of this repo before submission. Fix what it finds.

## 8b. Decisions (12:55)
- **Owners.** Vidit: Cognee implementation (memory sandbox, recall/write in the orchestrator) and the game server. Sean: sandbox adapter (now Luxor) and the React screens (big screen + phone).
- **Decision checkpoint for the demo:** the switch to Luxor (was Daytona). The adapter is committed in a tracked session, and its `explain` excerpt goes into Cognee as `data/checkpoint_<id>.md` for Ask Forkcast.
- **Seed data** so memory is not empty before round 1: the checkpoint excerpt, plus a short house-rules note for the guestbook (style, ideas that broke before).
- **Restart demo at the tables, not only on stage.** Play two rounds before 4:30, restart Forkcast, show a 🧠 recall at the table.
- **Repo:** Vidit (owner) makes it public and mirrors it on Entire.
- **Bonuses:** ontology file and memory isolation per room: yes. Entire Trail: only if time after 4:00.

## 8c. Decisions (update)
- **Every request is built.** No vote phase. One agent and one sandbox per request.
- **Every build becomes a PR** on `forkcast-playground`, not a fork in a tree. Nothing is pruned.
- **A main agent merges all PRs** into `main` after the build phase, resolving conflicts. The next round builds on the merged `main`.
- **Big screen** shows a PR board with the working agents, then the merge.
- **Luxor replaces Daytona** for build sandboxes, and **Luxor Code Reviewer** reviews every PR before the main agent merges. Its findings show on each card and go into memory (what the reviewer flagged, in which files), so later agents avoid the same issues. Snyk stays for security scans (5% of the score).
- **Open, Vidit's call:** the Cognee server was planned for a long-lived Daytona sandbox. It could move to a sticky Luxor sandbox (no timeout) so we use one provider.
- **React apps only.** The guestbook becomes a Vite + React app with no backend. A build passes if `vite build` passes.
- **Hosting through one ngrok tunnel** to the game server, which also serves every build's static files. Phones reach the game and all previews through the QR code's ngrok URL, even off the venue Wi-Fi. This also removes the open question about whether Luxor preview links are public. Risk: if ngrok drops, everything drops; the backup is the recorded run.
- **Needs changes in Vidit's code and the shared contract** (not done yet): `Phase` without `vote`, `review` becomes `merge`; `NodeStatus` gets `merged` / `conflict` instead of `pruned`; `TreeNode` gets `prUrl` / `prNumber`, drops `votes` / `keepVoterIds`; the server builds every submission (not only the top-voted), opens a PR per build, runs the merge step, and records merge outcomes in memory instead of kept/pruned forks.

## 9. Out of scope
Accounts, settings, history pages, admin dashboards, raw logs, multi-room support, native apps, and anything judges won't see.

## 10. Build order (stop anywhere and still have a submission)
| By | Step |
|---|---|
| ✅ | Base app, one-node build pipeline, Snyk blame, Entire provenance, sandbox adapters |
| 12:45 | This repo on Entire + `entire enable`. Cognee up, success check (load, quit, ask). Pick the sandbox. |
| 1:45 | Game server: room, phases, phone join/submit, builds via the orchestrator, PR per build, merge step |
| 2:30 | Cognee write after each node, recall before each build, 🧠 lines on screen |
| 3:15 | Big screen PR board, merge view, card detail ("Why it did this", Snyk blame), Ask Forkcast |
| 4:00 | Restart test (memory survives), Snyk scan of this repo, decision checkpoint chosen |
| 4:30 | **Submit:** demo, public repo on Entire with checkpoints, summary, decision checkpoint ID |
| 4:45–6:00 | Table rounds feed memory for the stage demo. Record a backup run. |

## 11. Submission checklist (due 4:30)
- Working prototype (local demo is fine).
- Public GitHub repo mirrored on Entire, checkpoints pushed, sample data only.
- Project summary: problem, Track 3, Cognee datasets, how agents use memory at runtime, how we used Entire, bonuses done.
- Decision checkpoint ID.
- Optional demo video (recommended for Top 5).
