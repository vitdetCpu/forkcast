// Built apps served by the game server at /preview/<id>/ (each build's dist/, copied back by the
// orchestrator into state/previews/<id>/). The playground's main branch is built here, locally,
// so the starting app (and later the merged app) has a preview at /preview/main/.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Clone (or update) the playground's `ref`, build it, copy dist/ to <previewDir>/<id>/. */
export async function buildLocally({ repo, ref = 'main', id = 'main', previewDir = 'state/previews', workDir = 'state/main-src', log = console.log }) {
  const src = path.resolve(workDir);
  const t0 = Date.now();
  if (fs.existsSync(path.join(src, '.git'))) {
    await run('git', ['-C', src, 'fetch', '-q', 'origin', ref]);
    await run('git', ['-C', src, 'checkout', '-q', '-f', 'FETCH_HEAD']);
  } else {
    fs.rmSync(src, { recursive: true, force: true });
    await run('git', ['clone', '-q', '--branch', ref, `https://github.com/${repo}.git`, src]);
  }
  await run('npm', ['install', '--silent', '--no-audit', '--no-fund'], { cwd: src, timeout: 180_000 });
  await run('npm', ['run', 'build', '--silent'], { cwd: src, timeout: 180_000 });
  const out = path.resolve(previewDir, id);
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(src, 'dist'), out, { recursive: true });
  const sha = (await run('git', ['-C', src, 'rev-parse', 'HEAD'])).stdout.trim();
  log(`built ${repo}@${ref} (${sha.slice(0, 8)}) into /preview/${id}/ in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  return { previewUrl: `/preview/${id}/`, commitSha: sha };
}
