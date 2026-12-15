// One node build: sandbox -> agent -> commit -> provenance -> scan -> push -> preview.
// Emits BuildEvents (shared/types.ts) as it goes; returns the full record for logging/mock data.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { describe, parseSarif, parseOss, changedLines, attributeIssues, countIssues, colorFor } from './parse.mjs';

// Every command gets this PATH so globally installed CLIs are found.
export const PATH_PREFIX = 'export PATH="$HOME/.npm-global/bin:$HOME/.local/bin:$HOME/bin:$HOME/.entire/bin:$PATH"; ';

export const sandboxName = (nodeId) => `fc-${nodeId}`;
export const branchName = (nodeId) => `node/${nodeId}`;

/** Run a shell command in the sandbox. Non-zero exit throws unless allowFail is set. */
export async function sh(sbx, cmd, { envs = {}, cwd, timeoutMs = 120_000, onStdout, allowFail = false } = {}) {
  try {
    return await sbx.commands.run(PATH_PREFIX + cmd, { envs, cwd: cwd ?? sbx.appDir, timeoutMs, onStdout });
  } catch (err) {
    if (allowFail && err && err.exitCode !== undefined) return err;
    throw err;
  }
}

function setupScript(repo, app, ref) {
  return `
set -e
mkdir -p $HOME/.npm-global && npm config set prefix $HOME/.npm-global
# Prebaked images/snapshots already have these; skip the slow installs.
if ! command -v claude >/dev/null || ! command -v snyk >/dev/null; then
  npm i -g @anthropic-ai/claude-code snyk >/dev/null 2>&1
fi
command -v entire >/dev/null || curl -fsSL https://entire.io/install.sh | bash >/dev/null 2>&1 || echo "WARN entire install failed"
git config --global user.email forkcast@example.com
git config --global user.name Forkcast
rm -rf ${app}
git clone -q https://github.com/${repo}.git ${app}
cd ${app} && git checkout -q ${ref} && npm install --silent
echo "node $(node -v) | claude $(claude --version 2>/dev/null) | snyk $(snyk --version 2>/dev/null) | entire $(command -v entire || echo MISSING)"
`;
}

/**
 * Build the app (`npm run build` = vite build, which is the health check) and copy dist/ back as a
 * base64 tarball over stdout, so it works with any sandbox adapter. Extracted to
 * <previewDir>/<nodeId>/ and served by the game server at /preview/<nodeId>/.
 */
export async function buildApp(sbx, cfg, nodeId) {
  const build = await sh(sbx, 'npm run build --silent 2>&1 | tail -15', { allowFail: true, timeoutMs: 180_000 });
  const ok = await sh(sbx, 'test -f dist/index.html', { allowFail: true });
  if (ok.exitCode !== 0) return { healthy: false, previewUrl: null, log: build.stdout.trim().split('\n').slice(-3).join(' ') };
  const tar = await sh(sbx, 'tar czf - -C dist . | base64 | tr -d "\\n"', { timeoutMs: 60_000 });
  const dir = path.resolve(cfg.previewDir, nodeId);
  await extract(Buffer.from(tar.stdout.trim(), 'base64'), dir);
  return { healthy: true, previewUrl: `/preview/${nodeId}/` };
}

function extract(tgz, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return new Promise((resolve, reject) => {
    const tar = spawn('tar', ['xzf', '-', '-C', dir]);
    let err = '';
    tar.stderr.on('data', (d) => { err += d; });
    tar.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`tar exit ${code}: ${err.slice(0, 200)}`))));
    tar.stdin.end(tgz);
  });
}

/** Fresh sandbox with the repo checked out at `ref`. */
export async function prepareSandbox(Sandbox, cfg, nodeId, ref) {
  const sbx = await Sandbox.create({ name: sandboxName(nodeId), timeoutMs: cfg.sandboxTimeoutMs });
  const setup = await sh(sbx, setupScript(cfg.repo, sbx.appDir, ref), { cwd: sbx.homeDir, timeoutMs: 300_000 });
  return { sbx, toolLine: setup.stdout.trim().split('\n').pop() };
}

/** Recall never blocks a build: errors or a slow memory service yield no memories. */
async function recallSafely(memory, job) {
  if (!memory) return [];
  try {
    const timeout = new Promise((r) => setTimeout(() => r([]), 15_000));
    return (await Promise.race([memory.recall(job), timeout])) || [];
  } catch {
    return [];
  }
}

export async function runBuild({ Sandbox, cfg, job, emit }) {
  const { nodeId, prompt } = job;
  const parent = job.parentSha || 'main';
  const branch = branchName(nodeId);
  const t0 = Date.now();
  const tick = (line) => emit({ type: 'tick', nodeId, line });
  const status = (s) => emit({ type: 'status', nodeId, status: s });

  status('building');
  const { sbx, toolLine } = await prepareSandbox(Sandbox, cfg, nodeId, parent);
  tick(`sandbox ready in ${((Date.now() - t0) / 1000).toFixed(1)}s (${toolLine})`);
  await sh(sbx, `git checkout -q -b ${branch}`);
  await sh(sbx, 'entire enable --agent claude-code --skip-push-sessions --telemetry=false', { allowFail: true, timeoutMs: 60_000 });

  // Recall what the team learned in earlier rounds and hand it to the agent.
  const recalled = await recallSafely(cfg.memory, job);
  if (recalled.length) {
    emit({ type: 'memory', nodeId, recalled });
    tick(`recalled ${recalled.length} memories`);
  }
  const rules = recalled.length
    ? `${cfg.rules}\n\nLessons from earlier rounds of this team (apply any that are relevant to this change, and say in one line which lesson you applied):\n${recalled.map((m) => `- ${m.text}`).join('\n')}`
    : cfg.rules;

  // Agent. Prompt and rules go in env vars to avoid shell quoting problems.
  const steps = [];
  let buf = '';
  let summary = null;
  let sessionId = null;
  const onStdout = (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('{')) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      if (ev.type === 'system' && ev.session_id) sessionId = ev.session_id;
      if (ev.type === 'assistant') {
        for (const c of ev.message?.content || []) {
          if (c.type !== 'tool_use') continue;
          const step = { tool: c.name, file: c.input?.file_path?.replace(sbx.appDir + '/', ''), summary: describe(c, sbx.appDir) };
          steps.push(step);
          tick(step.summary);
        }
      }
      if (ev.type === 'result') summary = ev;
    }
  };
  const agentStart = Date.now();
  const agent = await sh(
    sbx,
    'claude -p "$FORKCAST_PROMPT" --append-system-prompt "$FORKCAST_RULES" --dangerously-skip-permissions --max-turns 25 --output-format stream-json --verbose',
    {
      envs: { ...cfg.agentEnv, FORKCAST_PROMPT: prompt, FORKCAST_RULES: rules, IS_SANDBOX: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
      timeoutMs: cfg.agentTimeoutMs,
      onStdout,
      allowFail: true,
    },
  );
  const agentSeconds = Number(((Date.now() - agentStart) / 1000).toFixed(1));
  if (agent.exitCode !== 0) tick(`agent exit ${agent.exitCode}: ${(agent.stderr || '').trim().split('\n').pop()?.slice(0, 200)}`);
  tick(`agent done in ${agentSeconds}s, ${steps.length} tool calls`);

  // Commit. Entire's hooks attach the session. Its own config is per-sandbox setup, not the change.
  await sh(sbx, "git add -A -- . ':(exclude).claude' ':(exclude).entire' && git commit -q -m \"forkcast $NODE_ID: $FORKCAST_PROMPT\"", {
    envs: { NODE_ID: nodeId, FORKCAST_PROMPT: prompt.slice(0, 200) },
    allowFail: true,
  });
  const sha = (await sh(sbx, 'git rev-parse HEAD')).stdout.trim();
  const parentSha = (await sh(sbx, `git rev-parse ${parent}`)).stdout.trim();
  if (sha === parentSha) {
    tick('agent made no changes');
    status('failed');
    await sbx.kill().catch(() => {});
    return { nodeId, prompt, parent, failed: 'no changes', agentSeconds, steps };
  }
  tick((await sh(sbx, `git diff --shortstat ${parent} HEAD`, { allowFail: true })).stdout.trim());

  status('scanning');
  const [explainJson, explainShort] = await Promise.all([
    sh(sbx, 'entire checkpoint explain HEAD --json', { allowFail: true, timeoutMs: 60_000 }),
    sh(sbx, 'entire checkpoint explain HEAD --short', { allowFail: true, timeoutMs: 60_000 }),
  ]);
  let checkpoint = null;
  try { checkpoint = JSON.parse(explainJson.stdout); } catch {}
  const tokenUsage = checkpoint?.sessions?.[0]?.token_usage;

  // Start the app now so the health check overlaps the scans.
  // Reinstall only if this node changed dependencies (setup already installed the parent's).
  const pkgChanged = (await sh(sbx, `git diff --name-only ${parent} HEAD -- package.json package-lock.json`, { allowFail: true })).stdout.trim() !== '';
  if (pkgChanged) await sh(sbx, 'npm install --silent', { allowFail: true, timeoutMs: 120_000 });
  const app = buildApp(sbx, cfg, nodeId); // runs alongside the scans

  // Scan. Exit code 1 means issues found. Dependency scan only when package files changed.
  const snykEnv = { envs: { SNYK_TOKEN: cfg.snykToken || '' }, allowFail: true, timeoutMs: 180_000 };
  const [code, oss] = await Promise.all([
    sh(sbx, 'snyk code test --json', snykEnv),
    pkgChanged ? sh(sbx, 'snyk test --json', snykEnv) : null,
  ]);
  const codeIssues = parseSarif(code.stdout);
  const ossIssues = oss ? parseOss(oss.stdout) : [];
  if (!codeIssues) tick(`snyk code failed (exit ${code.exitCode})`);
  if (!ossIssues) tick(`snyk test failed (exit ${oss.exitCode})`);
  const issues = [...(codeIssues || []), ...(ossIssues || [])];
  const changed = changedLines((await sh(sbx, `git diff -U0 ${parent} HEAD`, { allowFail: true })).stdout);
  attributeIssues(issues, changed, steps);
  const introduced = issues.filter((i) => i.introduced);
  const snyk = {
    code: countIssues(issues, 'code'), deps: countIssues(issues, 'deps'),             // whole tree
    newCode: countIssues(introduced, 'code'), newDeps: countIssues(introduced, 'deps'), // this node
    depsScanned: pkgChanged,
    issues,
  };
  tick(`snyk: ${introduced.length} new, ${issues.length - introduced.length} inherited`);

  // Push. Token lives only in this command's env.
  if (cfg.ghPat) {
    const push = await sh(sbx, `git push -q "https://x-access-token:$GH_PAT@github.com/${cfg.repo}.git" ${branch}`, {
      envs: { GH_PAT: cfg.ghPat },
      allowFail: true,
    });
    tick(push.exitCode === 0 ? `pushed ${branch}` : `push failed: ${(push.stderr || '').slice(0, 200)}`);
  }

  const built = await app;
  const healthy = built.healthy;
  tick(healthy ? 'build passed' : `build failed: ${built.log?.slice(0, 200) || ''}`);

  const provenance = {
    sessionId,
    model: cfg.modelLabel,
    tokens: tokenUsage ? tokenUsage.input_tokens + tokenUsage.output_tokens : undefined,
    filesChanged: checkpoint?.files_touched || [...new Set(steps.map((s) => s.file).filter(Boolean))],
    steps,
    explain: (explainShort.stdout || explainShort.stderr || '').slice(0, 20_000),
    checkpointId: checkpoint?.checkpoint_id,
    memory: { recalled, applied: summary?.result?.match(/^.*lesson.*$/im)?.[0]?.replace(/[*_`#>]/g, '').trim().slice(0, 300) },
    turns: summary?.num_turns,
    costUsd: summary?.total_cost_usd,
    agentSeconds,
  };
  emit({ type: 'result', nodeId, commitSha: sha, previewUrl: built.previewUrl, snyk, provenance });
  status(healthy ? 'ready' : 'broken');
  // The preview is served from disk now, so the sandbox is no longer needed.
  if (!cfg.keepSandbox) await sbx.kill().catch(() => {});

  return {
    nodeId, prompt, parent, branch, commitSha: sha, sandboxId: sbx.sandboxId, previewUrl: built.previewUrl,
    healthy, color: colorFor(healthy, snyk), agentSeconds,
    totalSeconds: Number(((Date.now() - t0) / 1000).toFixed(1)),
    snyk, provenance, checkpoint,
  };
}
