// Forkcast orchestrator: implements `Orchestrator` from shared/types.ts.
//
//   import { createOrchestrator } from './orchestrator/index.mjs';
//   const orch = createOrchestrator({ onEvict: (nodeId) => markPaused(nodeId) });
//   await orch.build({ nodeId, parentSha, prompt }, (event) => saveEvent(event));
//
// Each node's sandbox is named fc-<nodeId> and its code is pushed to branch node/<nodeId>, so
// pause/resume/kill need no state beyond the nodeId and work across serverless invocations.
//
// Config comes from env (or opts.env):
//   PLAYGROUND_REPO (owner/name), GH_PAT, SNYK_TOKEN
//   SANDBOX = vercel (default) | luxor | local
//   Agent model: AISA_API_KEY (+ AISA_MODEL), or USE_ANTHROPIC=1 + ANTHROPIC_API_KEY,
//                or NOVITA_API_KEY (+ NOVITA_MODEL). First one configured wins, in that order,
//                unless USE_ANTHROPIC=1 or AGENT_PROVIDER=novita.
//   MAX_LIVE_SANDBOXES (default 8; Vercel Hobby allows 10 at once)
//   MEMORY = file (default, state/memory.jsonl) | cognee (COGNEE_URL) | none. Or pass opts.memory ({ recall, remember, add }).

import fs from 'node:fs';
import path from 'node:path';
import { runBuild, prepareSandbox, buildApp, sandboxName, branchName } from './pipeline.mjs';
import { createFileMemory } from './memory/file.mjs';
import { createCogneeMemory } from './memory/cognee.mjs';

const PREFIX = 'fc-';
const MIN_AGE_TO_EVICT_MS = 3 * 60_000; // never evict a sandbox that may still be building elsewhere

const RULES = [
  'You are editing a small Vite + React guestbook app in this folder (see CLAUDE.md).',
  'Make the smallest change that fully implements the request.',
  'Keep `npm run build` passing. No backend or server code.',
  'Do not touch .git, .claude, .entire or CLAUDE.md. Do not commit or push.',
  'Finish in under 10 edits.',
].join(' ');

function agentConfig(env) {
  if (env.USE_ANTHROPIC === '1') {
    return { modelLabel: 'anthropic', agentEnv: { ANTHROPIC_API_KEY: required(env, 'ANTHROPIC_API_KEY') } };
  }
  const preferNovita = env.AGENT_PROVIDER === 'novita' && env.NOVITA_API_KEY;
  const gateway = env.AISA_API_KEY && !preferNovita
    ? { url: 'https://api.aisa.one', key: env.AISA_API_KEY, model: env.AISA_MODEL || 'qwen3.7-flash' } // free tier
    : env.NOVITA_API_KEY
      ? { url: 'https://api.novita.ai/anthropic', key: env.NOVITA_API_KEY, model: env.NOVITA_MODEL || 'qwen/qwen3-coder-480b-a35b-instruct' }
      : null;
  if (!gateway) throw new Error('No agent model configured: set AISA_API_KEY, NOVITA_API_KEY or USE_ANTHROPIC=1');
  return {
    modelLabel: gateway.model,
    agentEnv: {
      ANTHROPIC_BASE_URL: gateway.url,
      ANTHROPIC_AUTH_TOKEN: gateway.key,
      ANTHROPIC_MODEL: gateway.model,
      ANTHROPIC_SMALL_FAST_MODEL: gateway.model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: gateway.model,
    },
  };
}

function required(env, key) {
  if (!env[key]) throw new Error(`Missing ${key}`);
  return env[key];
}

function memoryFor(env, given) {
  if (given !== undefined) return given;
  if (env.MEMORY === 'none') return null;
  if (env.MEMORY === 'cognee') return createCogneeMemory({ url: env.COGNEE_URL, dataset: env.COGNEE_DATASET });
  return createFileMemory();
}

/**
 * @param {{ env?: Record<string, string|undefined>, sandbox?: 'vercel'|'local',
 *           memory?: { recall: Function, remember: Function, add?: Function } | null,
 *           onEvict?: (nodeId: string) => void|Promise<void> }} [opts]
 * @returns {import('../shared/types').Orchestrator & { config: object }}
 */
export function createOrchestrator(opts = {}) {
  const env = opts.env ?? process.env;
  const kind = opts.sandbox ?? env.SANDBOX ?? 'vercel';
  const cfg = {
    repo: required(env, 'PLAYGROUND_REPO'),
    ghPat: env.GH_PAT,
    snykToken: env.SNYK_TOKEN,
    rules: RULES,
    sandboxTimeoutMs: 30 * 60_000,
    agentTimeoutMs: 240_000,
    maxLive: Number(env.MAX_LIVE_SANDBOXES || 8),
    previewDir: env.PREVIEW_DIR || 'state/previews',  // built apps, served at /preview/<id>/
    keepSandbox: env.KEEP_SANDBOX === '1',            // default: stop each sandbox once its build is copied
    memory: memoryFor(env, opts.memory),
    ...agentConfig(env),
  };
  const building = new Set();
  let adapter;
  const Sandbox = async () => (adapter ??= (await import(`./sandboxes/${kind}.mjs`)).Sandbox);

  // Keep under the concurrent-sandbox limit by stopping the oldest idle node sandboxes.
  async function makeRoom() {
    const S = await Sandbox();
    const live = await S.listLive(PREFIX);
    const excess = live.length - cfg.maxLive + 1;
    if (excess <= 0) return;
    const idle = live
      .filter((s) => !building.has(s.name.slice(PREFIX.length)) && Date.now() - s.createdAt > MIN_AGE_TO_EVICT_MS)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, excess);
    for (const s of idle) {
      await (await S.connect(s.name))?.kill();
      await opts.onEvict?.(s.name.slice(PREFIX.length));
    }
  }

  async function stop(nodeId) {
    const S = await Sandbox();
    await (await S.connect(sandboxName(nodeId)))?.kill();
  }

  return {
    config: { sandbox: kind, model: cfg.modelLabel, repo: cfg.repo, maxLive: cfg.maxLive, memory: cfg.memory?.kind ?? 'none' },

    /** Team memory, for the game server to record outcomes (won / pruned) and answer questions. */
    memory: cfg.memory,

    /** Resolves when done (never rejects): failures are emitted as status 'failed'. Returns the run record. */
    async build(job, emit) {
      building.add(job.nodeId);
      let record;
      try {
        await makeRoom();
        record = await runBuild({ Sandbox: await Sandbox(), cfg, job, emit });
      } catch (err) {
        emit({ type: 'tick', nodeId: job.nodeId, line: `build failed: ${err?.message || err}` });
        emit({ type: 'status', nodeId: job.nodeId, status: 'failed' });
        await stop(job.nodeId).catch(() => {});
        record = { nodeId: job.nodeId, prompt: job.prompt, failed: err?.message || String(err), error: err };
      } finally {
        building.delete(job.nodeId);
      }
      // Every outcome teaches the team something, including failures.
      await cfg.memory?.remember(record).catch((e) => emit({ type: 'tick', nodeId: job.nodeId, line: `memory write failed: ${e.message}` }));
      return record;
    },

    /** Frees the node's sandbox. Its code stays on branch node/<id>, so resume can rebuild it. */
    pause: stop,

    /** Preview URL for a node: its saved build, or rebuilt from branch node/<id> if missing. */
    async resume(nodeId) {
      if (fs.existsSync(path.resolve(cfg.previewDir, nodeId, 'index.html'))) return `/preview/${nodeId}/`;
      await makeRoom();
      const { sbx } = await prepareSandbox(await Sandbox(), cfg, nodeId, branchName(nodeId));
      try {
        const built = await buildApp(sbx, cfg, nodeId);
        if (!built.healthy) throw new Error(`node ${nodeId} no longer builds: ${built.log}`);
        return built.previewUrl;
      } finally {
        await sbx.kill().catch(() => {});
      }
    },

    /** Same as pause for now; the branch is kept on GitHub. */
    kill: stop,
  };
}
