// One-time: build a Vercel Sandbox snapshot with Snyk and Entire preinstalled
// (the default image already has Node, git and Claude Code).
// Run from forkcast/:  node sandbox/vercel-snapshot.mjs
// Then put the printed id in .env as VERCEL_SANDBOX_SNAPSHOT=...

import dotenv from 'dotenv';
import { Sandbox } from '@vercel/sandbox';

dotenv.config({ path: '.env.local', quiet: true });

const INSTALL = `
set -e
mkdir -p $HOME/.npm-global && npm config set prefix $HOME/.npm-global
export PATH="$HOME/.npm-global/bin:$HOME/.local/bin:$HOME/bin:$HOME/.entire/bin:$PATH"
npm i -g snyk >/dev/null 2>&1
curl -fsSL https://entire.io/install.sh | bash >/dev/null 2>&1
git config --global user.email forkcast@example.com
git config --global user.name Forkcast
echo "claude $(claude --version) | snyk $(snyk --version) | entire $(command -v entire)"
`;

const t0 = Date.now();
const sbx = await Sandbox.create({ timeout: 15 * 60_000, persistent: false });
console.log(`sandbox ${sbx.name} created`);
try {
  const r = await sbx.runCommand({ cmd: 'bash', args: ['-c', INSTALL], timeoutMs: 10 * 60_000 });
  const out = (await r.stdout()).trim();
  if (r.exitCode !== 0) throw new Error(`install failed (exit ${r.exitCode}): ${out}\n${await r.stderr()}`);
  console.log(out);
  const snap = await sbx.snapshot({ expiration: 0 }); // also stops the session
  console.log(`\nVERCEL_SANDBOX_SNAPSHOT=${snap.snapshotId}`);
  console.log(`built in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
} finally {
  await sbx.stop().catch(() => {});
  await sbx.delete().catch(() => {}); // snapshot is kept (deleteOrphanSnapshots defaults to false)
}
