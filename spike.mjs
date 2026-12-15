// Forkcast CLI: drive the orchestrator by hand.
//   node spike.mjs "Add a dark mode toggle"      build one node (PARENT=<sha|branch>, default main)
//   node spike.mjs --resume <nodeId>             fresh sandbox from branch node/<id>, prints preview
//   node spike.mjs --pause <nodeId>              stop the node's sandbox
// Env: .env + .env.local (see orchestrator/index.mjs for keys). SANDBOX=vercel (default) | local.
// KILL=1 stops the sandbox after a build. Each build is saved to runs/<id>.json (mock data).

import dotenv from 'dotenv';
import fs from 'node:fs';

dotenv.config({ quiet: true });
dotenv.config({ path: '.env.local', quiet: true });
if (process.env.LOCAL_SANDBOX === '1') process.env.SANDBOX ??= 'local';

const { createOrchestrator } = await import('./orchestrator/index.mjs');

const t0 = Date.now();
const lap = (msg) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s] ${msg}`);

let orch;
try {
  orch = createOrchestrator({ onEvict: (id) => lap(`evicted idle node ${id} to stay under the sandbox limit`) });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
const [flag, arg] = process.argv.slice(2);

if (flag === '--pause' || flag === '--resume') {
  if (!arg) { console.error(`usage: node spike.mjs ${flag} <nodeId>`); process.exit(1); }
  lap(`${flag.slice(2)} ${arg} (${orch.config.sandbox})`);
  if (flag === '--pause') await orch.pause(arg);
  else lap(`preview: ${await orch.resume(arg)}`);
  lap('done');
  process.exit(0);
}

const prompt = process.argv.slice(2).join(' ') || 'Add a dark mode toggle in the top right corner';
const job = { nodeId: Math.random().toString(36).slice(2, 8), parentSha: process.env.PARENT || 'main', prompt };
lap(`node ${job.nodeId}: "${prompt}" from ${job.parentSha}`);
lap(`sandbox: ${orch.config.sandbox} | model: ${orch.config.model}`);

const run = await orch.build(job, (e) => {
  if (e.type === 'status') lap(`status -> ${e.status}`);
  if (e.type === 'tick') lap(`  ${e.line}`);
  if (e.type === 'memory') for (const m of e.recalled) lap(`  🧠 [${m.source}] ${m.text}`);
  if (e.type === 'result') {
    for (const i of e.snyk.issues) {
      lap(`  ${i.severity.toUpperCase()} [${i.source}] ${i.introduced ? 'NEW' : 'inherited'} ${i.title}${i.file ? ` (${i.file}:${i.line})` : ''}${i.blame ? `  <- ${i.blame.summary}` : ''}`);
    }
  }
});

if (run.failed) {
  console.error(`\nBUILD FAILED: ${run.failed}`);
  if (run.error?.cause) console.error('cause:', run.error.cause);
  if (run.error?.stack) console.error(run.error.stack.split('\n').slice(1, 6).join('\n'));
  process.exit(1);
}

fs.mkdirSync('runs', { recursive: true });
fs.writeFileSync(`runs/${job.nodeId}.json`, JSON.stringify(run, null, 2));
if (process.env.KILL === '1') await orch.kill(job.nodeId);

console.log('\n================ RESULT ================');
console.log(`color:    ${run.color.toUpperCase()}`);
console.log(`preview:  ${run.previewUrl}${process.env.KILL === '1' ? ' (sandbox stopped)' : ''}`);
console.log(`agent:    ${run.agentSeconds}s   total: ${run.totalSeconds}s`);
console.log(`saved:    runs/${job.nodeId}.json`);
console.log(`next:     PARENT=${run.commitSha} node spike.mjs "..."`);
