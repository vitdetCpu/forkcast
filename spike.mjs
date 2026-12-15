// Forkcast spike: build ONE branch end to end in a sandbox.
// Usage: node spike.mjs "Add a dark mode toggle"
// Env (.env): SNYK_TOKEN, GH_PAT, PLAYGROUND_REPO (owner/name)
// Sandbox:    SANDBOX=vercel | local (Docker) | novita (default; NOVITA_API_KEY). LOCAL_SANDBOX=1 = local.
// Model:      USE_AISA=1 + AISA_API_KEY, USE_ANTHROPIC=1 + ANTHROPIC_API_KEY, else Novita (NOVITA_MODEL)
// Optional:   PARENT (sha or branch), KILL=1

import 'dotenv/config';
import fs from 'node:fs';
const SANDBOX = process.env.SANDBOX || (process.env.LOCAL_SANDBOX === '1' ? 'local' : 'novita');
const { Sandbox } = SANDBOX === 'vercel' ? await import('./vercel-sandbox.mjs')
  : SANDBOX === 'local' ? await import('./local-sandbox.mjs')
  : await import('novita-sandbox');

const REPO = need('PLAYGROUND_REPO');
if (SANDBOX === 'novita' || (process.env.USE_AISA !== '1' && process.env.USE_ANTHROPIC !== '1')) need('NOVITA_API_KEY');
const PROMPT = process.argv.slice(2).join(' ') || 'Add a dark mode toggle in the top right corner';
const PARENT = process.env.PARENT || 'main';
const MODEL = process.env.USE_AISA === '1'
  ? process.env.AISA_MODEL || 'qwen3.7-flash' // free tier; claude-* needs a paid AIsa balance
  : process.env.NOVITA_MODEL || 'qwen/qwen3-coder-480b-a35b-instruct';
const NODE_ID = Math.random().toString(36).slice(2, 8);
const BRANCH = `node/${NODE_ID}`;
const APP = Sandbox.APP_DIR || '/home/user/app';

const RULES = [
  'You are editing a small Express guestbook app in this folder.',
  'Make the smallest change that fully implements the request.',
  'Keep `node server.js` working on process.env.PORT.',
  'Do not touch .git, .claude, .entire or CLAUDE.md. Do not commit or push.',
  'Finish in under 10 edits.',
].join(' ');

// Every command gets this PATH so globally installed CLIs are found.
const P = 'export PATH="$HOME/.npm-global/bin:$HOME/.local/bin:$HOME/bin:$HOME/.entire/bin:$PATH"; ';

const t0 = Date.now();
const lap = (msg) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s] ${msg}`);

function need(key) {
  if (!process.env[key]) {
    console.error(`Missing ${key} in .env`);
    process.exit(1);
  }
  return process.env[key];
}

// Run a shell command. Non-zero exit throws unless allowFail is set.
async function sh(sbx, cmd, { envs = {}, cwd = APP, timeoutMs = 120_000, onStdout, allowFail = false } = {}) {
  try {
    return await sbx.commands.run(P + cmd, { envs, cwd, timeoutMs, onStdout });
  } catch (err) {
    if (allowFail && err && err.exitCode !== undefined) return err;
    throw err;
  }
}

const SETUP = `
set -e
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - >/dev/null
  sudo apt-get install -y nodejs >/dev/null
fi
mkdir -p $HOME/.npm-global && npm config set prefix $HOME/.npm-global
# Prebaked images already have these; skip the slow installs.
if ! command -v claude >/dev/null || ! command -v snyk >/dev/null; then
  npm i -g @anthropic-ai/claude-code snyk >/dev/null 2>&1
fi
command -v entire >/dev/null || curl -fsSL https://entire.io/install.sh | bash >/dev/null 2>&1 || echo "WARN entire install failed"
git config --global user.email forkcast@example.com
git config --global user.name Forkcast
git clone -q https://github.com/${REPO}.git ${APP}
cd ${APP} && npm install --silent
echo "node $(node -v) | claude $(claude --version 2>/dev/null) | snyk $(snyk --version 2>/dev/null) | entire $(command -v entire || echo MISSING)"
`;

function describe(tool) {
  const i = tool.input || {};
  const file = i.file_path || i.path || i.notebook_path;
  if (file) return `${tool.name} ${String(file).replace(APP + '/', '')}`;
  if (i.command) return `${tool.name} $ ${String(i.command).slice(0, 70)}`;
  if (i.pattern) return `${tool.name} ${i.pattern}`;
  return tool.name;
}

function parseSarif(text) {
  try {
    const sarif = JSON.parse(text);
    const results = sarif.runs?.[0]?.results || [];
    const sev = { error: 'high', warning: 'medium', note: 'low' };
    return results.map((r) => {
      const loc = r.locations?.[0]?.physicalLocation;
      return {
        source: 'code',
        severity: sev[r.level] || 'low',
        title: r.message?.text?.slice(0, 140) || r.ruleId,
        rule: r.ruleId,
        file: loc?.artifactLocation?.uri,
        line: loc?.region?.startLine,
      };
    });
  } catch {
    return null;
  }
}

function parseOss(text) {
  try {
    const j = JSON.parse(text);
    const seen = new Set();
    return (j.vulnerabilities || [])
      .filter((v) => !seen.has(v.id) && seen.add(v.id))
      .map((v) => ({
        source: 'deps',
        severity: v.severity === 'critical' ? 'high' : v.severity,
        title: `${v.title} in ${v.packageName}@${v.version}`,
        rule: v.id,
      }));
  } catch {
    return null;
  }
}

// `git diff -U0` -> { file: [[start, end], ...] } of lines added or changed in the new version.
function changedLines(diffText) {
  const map = {};
  let file = null;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++ ')) file = line === '+++ /dev/null' ? null : line.slice(6);
    const m = file && line.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/);
    if (m) {
      const start = Number(m[1]);
      const len = m[2] === undefined ? 1 : Number(m[2]);
      if (len > 0) (map[file] ||= []).push([start, start + len - 1]);
    }
  }
  return map;
}

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

async function main() {
  lap(`node ${NODE_ID}: "${PROMPT}"`);
  lap(`sandbox: ${SANDBOX} | model: ${process.env.USE_ANTHROPIC === '1' ? 'Anthropic API' : MODEL}`);

  // 1. Create the sandbox. No secrets at creation time.
  const sbx = await Sandbox.create('base', { timeoutMs: 30 * 60_000, metadata: { nodeId: NODE_ID } });
  lap(`sandbox ${sbx.sandboxId} created`);

  try {
    // Setup: replaced by a prebaked template later.
    const setup = await sh(sbx, SETUP, { cwd: APP.replace(/\/app$/, ''), timeoutMs: 300_000 });
    lap(`setup done: ${setup.stdout.trim().split('\n').pop()}`);

    // 2. Check out the parent on a new branch.
    await sh(sbx, `git checkout -q -b ${BRANCH} ${PARENT}`);
    lap(`on ${BRANCH} from ${PARENT}`);

    // Entire: install hooks for Claude Code. Non-fatal while we learn its behaviour.
    const en = await sh(sbx, 'entire enable --agent claude-code --skip-push-sessions --telemetry=false', { allowFail: true, timeoutMs: 60_000 });
    lap(`entire enable exit ${en.exitCode}: ${(en.stdout + en.stderr).trim().split('\n').slice(-1)[0] || ''}`);

    // 3. Run the agent. Prompt and rules go in env vars to avoid shell quoting problems.
    const agentEnv =
      process.env.USE_ANTHROPIC === '1'
        ? { ANTHROPIC_API_KEY: need('ANTHROPIC_API_KEY') }
        : process.env.USE_AISA === '1'
        ? {
            ANTHROPIC_BASE_URL: 'https://api.aisa.one',
            ANTHROPIC_AUTH_TOKEN: need('AISA_API_KEY'),
            ANTHROPIC_MODEL: MODEL,
            ANTHROPIC_SMALL_FAST_MODEL: MODEL,
            ANTHROPIC_DEFAULT_HAIKU_MODEL: MODEL,
          }
        : {
            ANTHROPIC_BASE_URL: 'https://api.novita.ai/anthropic',
            ANTHROPIC_AUTH_TOKEN: process.env.NOVITA_API_KEY,
            ANTHROPIC_MODEL: MODEL,
            ANTHROPIC_SMALL_FAST_MODEL: MODEL,
            ANTHROPIC_DEFAULT_HAIKU_MODEL: MODEL,
          };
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
            const step = { tool: c.name, file: c.input?.file_path?.replace(APP + '/', ''), summary: describe(c), input: c.input };
            steps.push(step);
            lap(`  agent: ${step.summary}`);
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
        envs: { ...agentEnv, FORKCAST_PROMPT: PROMPT, FORKCAST_RULES: RULES, IS_SANDBOX: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
        timeoutMs: 240_000,
        onStdout,
        allowFail: true,
      },
    );
    const agentSecs = ((Date.now() - agentStart) / 1000).toFixed(1);
    if (agent.exitCode !== 0) lap(`agent exit ${agent.exitCode}: ${agent.stderr?.slice(-400)}`);
    lap(`agent finished in ${agentSecs}s, ${steps.length} tool calls, turns ${summary?.num_turns ?? '?'}`);

    // 4. Commit. Entire's hooks attach the session to this commit.
    // Entire's own config (.claude/, .entire/) is per-sandbox setup, not part of the node's change.
    await sh(sbx, "git add -A -- . ':(exclude).claude' ':(exclude).entire' && git commit -q -m \"forkcast $NODE_ID: $FORKCAST_PROMPT\"", {
      envs: { NODE_ID, FORKCAST_PROMPT: PROMPT.slice(0, 200) },
      allowFail: true,
    });
    const sha = (await sh(sbx, 'git rev-parse HEAD')).stdout.trim();
    const diff = (await sh(sbx, `git diff --stat ${PARENT} HEAD`, { allowFail: true })).stdout.trim();
    lap(`commit ${sha.slice(0, 8)}\n${diff}`);

    // 5. Provenance from Entire: structured checkpoint for the commit, plus the short text view.
    const [explainJson, explainShort] = await Promise.all([
      sh(sbx, 'entire checkpoint explain HEAD --json', { allowFail: true, timeoutMs: 60_000 }),
      sh(sbx, 'entire checkpoint explain HEAD --short', { allowFail: true, timeoutMs: 60_000 }),
    ]);
    let checkpoint = null;
    try { checkpoint = JSON.parse(explainJson.stdout); } catch {}
    const tokenUsage = checkpoint?.sessions?.[0]?.token_usage;
    lap(checkpoint
      ? `entire checkpoint ${checkpoint.checkpoint_id}: ${checkpoint.files_touched?.length ?? 0} files, ${tokenUsage?.api_call_count ?? '?'} api calls`
      : `entire checkpoint explain failed (exit ${explainJson.exitCode}): ${(explainJson.stderr || explainJson.stdout).slice(0, 300)}`);

    // 6. Start the app now so the health check overlaps the scans.
    //    Reinstall only if this node changed dependencies (setup already installed the parent's).
    const pkgChanged = (await sh(sbx, `git diff --name-only ${PARENT} HEAD -- package.json package-lock.json`, { allowFail: true })).stdout.trim() !== '';
    if (pkgChanged) await sh(sbx, 'npm install --silent', { allowFail: true, timeoutMs: 120_000 });
    // Kill anything the agent left running (it would hold :3000 and carries the agent's API key env).
    // Pattern is anchored so it can't match this bash -c command line itself.
    await sh(sbx, 'pkill -f "^node server.js" || true', { allowFail: true });
    await sbx.commands.run(P + 'env -i PATH="$PATH" HOME="$HOME" PORT=3000 node server.js > /tmp/app.log 2>&1', {
      cwd: APP,
      background: true,
    });
    const previewUrl = sbx.previewUrl ? sbx.previewUrl(3000) : `https://${sbx.getHost(3000)}`;
    const healthCheck = (async () => {
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        try { if ((await fetch(previewUrl)).ok) return true; } catch {}
      }
      return false;
    })();

    // 7. Scan. Exit code 1 means issues found. Dependency scan only when package files changed.
    const snykEnv = { envs: { SNYK_TOKEN: process.env.SNYK_TOKEN || '' }, allowFail: true, timeoutMs: 180_000 };
    const scanStart = Date.now();
    const [code, oss] = await Promise.all([
      sh(sbx, 'snyk code test --json', snykEnv),
      pkgChanged ? sh(sbx, 'snyk test --json', snykEnv) : null,
    ]);
    lap(`scans done in ${((Date.now() - scanStart) / 1000).toFixed(1)}s${pkgChanged ? '' : ' (deps unchanged, dependency scan skipped)'}`);
    const codeIssues = parseSarif(code.stdout);
    const ossIssues = oss ? parseOss(oss.stdout) : [];
    if (!codeIssues) lap(`snyk code failed (exit ${code.exitCode}): ${(code.stdout || code.stderr).slice(0, 300)}`);
    if (!ossIssues) lap(`snyk test failed (exit ${oss.exitCode}): ${(oss.stdout || oss.stderr).slice(0, 300)}`);
    const issues = [...(codeIssues || []), ...(ossIssues || [])];

    // 8. Blame: an issue is new if its line was added or changed by this node; credit the
    //    last agent edit to that file. Issues on untouched lines were inherited from the parent.
    const changed = changedLines((await sh(sbx, `git diff -U0 ${PARENT} HEAD`, { allowFail: true })).stdout);
    for (const issue of issues) {
      if (issue.source === 'deps') { issue.introduced = true; continue; } // only scanned when deps changed
      const ranges = issue.file && changed[issue.file];
      issue.introduced = !!ranges?.some(([a, b]) => issue.line >= a && issue.line <= b);
      if (!issue.introduced) continue;
      const idx = steps.findLastIndex((s) => EDIT_TOOLS.has(s.tool) && s.file && (s.file === issue.file || s.file.endsWith(issue.file)));
      if (idx >= 0) issue.blame = { stepIndex: idx, summary: steps[idx].summary };
    }
    const count = (src, list = issues) => ({
      high: list.filter((i) => i.source === src && i.severity === 'high').length,
      medium: list.filter((i) => i.source === src && i.severity === 'medium').length,
      low: list.filter((i) => i.source === src && i.severity === 'low').length,
    });
    const introduced = issues.filter((i) => i.introduced);
    const snyk = {
      code: count('code'), deps: count('deps'),                              // everything in the tree
      newCode: count('code', introduced), newDeps: count('deps', introduced), // added by this node
      depsScanned: pkgChanged,
      issues,
    };
    lap(`snyk: code ${JSON.stringify(snyk.code)} deps ${JSON.stringify(snyk.deps)} | new code ${JSON.stringify(snyk.newCode)} new deps ${JSON.stringify(snyk.newDeps)}`);
    for (const i of issues) lap(`  ${i.severity.toUpperCase()} [${i.source}] ${i.introduced ? 'NEW' : 'inherited'} ${i.title}${i.file ? ` (${i.file}:${i.line})` : ''}${i.blame ? `  <- ${i.blame.summary}` : ''}`);

    // 9. Push the branch. Token lives only in this command's env.
    if (process.env.GH_PAT) {
      const push = await sh(sbx, `git push -q "https://x-access-token:$GH_PAT@github.com/${REPO}.git" ${BRANCH}`, {
        envs: { GH_PAT: process.env.GH_PAT },
        allowFail: true,
      });
      lap(push.exitCode === 0 ? `pushed ${BRANCH}` : `push failed: ${push.stderr?.slice(0, 200)}`);
    }

    // 10. Health check result (the app was started with an empty environment so no key can leak).
    const healthy = await healthCheck;
    if (!healthy) {
      const log = await sh(sbx, 'tail -20 /tmp/app.log', { allowFail: true });
      lap(`app NOT healthy. /tmp/app.log:\n${log.stdout}`);
    }

    // Color reflects what this node introduced; inherited issues stay listed but don't recolor it.
    const status2 = !healthy ? 'broken'
      : snyk.newCode.high + snyk.newDeps.high > 0 ? 'red'
      : snyk.newCode.medium + snyk.newDeps.medium > 0 ? 'amber'
      : 'green';
    const result = {
      nodeId: NODE_ID,
      prompt: PROMPT,
      parent: PARENT,
      branch: BRANCH,
      commitSha: sha,
      sandboxId: sbx.sandboxId,
      previewUrl,
      healthy,
      color: status2,
      model: process.env.USE_ANTHROPIC === '1' ? 'anthropic' : MODEL,
      agentSeconds: Number(agentSecs),
      totalSeconds: Number(((Date.now() - t0) / 1000).toFixed(1)),
      snyk,
      provenance: {
        sessionId,
        turns: summary?.num_turns,
        costUsd: summary?.total_cost_usd,
        filesChanged: [...new Set(steps.map((s) => s.file).filter(Boolean))],
        steps: steps.map(({ tool, file, summary }) => ({ tool, file, summary })),
        tokens: tokenUsage ? tokenUsage.input_tokens + tokenUsage.output_tokens : undefined,
        checkpoint,
        explain: (explainShort.stdout || explainShort.stderr || '').slice(0, 20_000),
      },
    };
    fs.mkdirSync('runs', { recursive: true });
    fs.writeFileSync(`runs/${NODE_ID}.json`, JSON.stringify(result, null, 2));

    console.log('\n================ RESULT ================');
    console.log(`color:    ${status2.toUpperCase()}`);
    console.log(`preview:  ${previewUrl}`);
    console.log(`agent:    ${agentSecs}s   total: ${result.totalSeconds}s`);
    console.log(`saved:    runs/${NODE_ID}.json  (reuse it as mock data)`);
    console.log(`sandbox:  ${sbx.sandboxId} (alive 30 min${process.env.KILL === '1' ? ', killing now' : ''})`);
    console.log(`parent for next run: PARENT=${sha}`);
  } finally {
    if (process.env.KILL === '1') await sbx.kill();
  }
}

main().catch((err) => {
  console.error('\nSPIKE FAILED:', err?.message || err);
  if (err?.cause) console.error('cause:', err.cause);
  if (err?.stack) console.error(err.stack.split('\n').slice(1, 6).join('\n'));
  if (err?.stderr) console.error(err.stderr.slice(-1000));
  process.exit(1);
});
