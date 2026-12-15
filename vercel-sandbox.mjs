// Vercel Sandbox adapter exposing the subset of the novita-sandbox API that spike.mjs uses.
// Enable with SANDBOX=vercel. Auth: VERCEL_OIDC_TOKEN from `vercel env pull .env.local`
// (local, expires after 12 h) or automatic inside a Vercel deployment.
// VERCEL_SANDBOX_SNAPSHOT (from sandbox/vercel-snapshot.mjs) skips installing Snyk and Entire.
//
// Secrets go only in `env` (never in args): Vercel may store and return command arguments.

import { Writable } from 'node:stream';
import dotenv from 'dotenv';
import { Sandbox as VercelSandbox } from '@vercel/sandbox';

dotenv.config({ path: '.env.local', quiet: true });

const PORTS = [3000];

class CommandExitError extends Error {
  constructor(exitCode, stdout, stderr) {
    super(`command exited with ${exitCode}: ${stderr.slice(-300)}`);
    this.exitCode = exitCode;
    this.stdout = stdout;
    this.stderr = stderr;
  }
}

function sink(onChunk) {
  return new Writable({
    write(chunk, _enc, cb) { onChunk(chunk.toString()); cb(); },
  });
}

class VercelSandboxAdapter {
  // The default image runs as `ubuntu` with HOME=/vercel.
  static APP_DIR = '/vercel/app';

  constructor(sbx) {
    this.sbx = sbx;
    this.sandboxId = sbx.name;
    this.commands = { run: (cmd, opts) => this.#run(cmd, opts) };
  }

  static async create(_template, { timeoutMs = 30 * 60_000 } = {}) {
    const snapshotId = process.env.VERCEL_SANDBOX_SNAPSHOT;
    const sbx = await VercelSandbox.create({
      ports: PORTS,
      timeout: Math.min(timeoutMs, 45 * 60_000), // Hobby max session is 45 min
      persistent: false,
      ...(snapshotId ? { source: { type: 'snapshot', snapshotId } } : {}),
    });
    return new VercelSandboxAdapter(sbx);
  }

  async #run(cmd, { envs = {}, cwd, timeoutMs = 60_000, onStdout, background = false } = {}) {
    const params = { cmd: 'bash', args: ['-c', cmd], env: envs, cwd, timeoutMs };
    if (background) {
      // No timeout for long-running servers; they live as long as the sandbox.
      await this.sbx.runCommand({ ...params, timeoutMs: undefined, detached: true });
      return { exitCode: 0, stdout: '', stderr: '' };
    }
    let stdout = '';
    let stderr = '';
    const done = await this.sbx.runCommand({
      ...params,
      stdout: sink((s) => { stdout += s; onStdout?.(s); }),
      stderr: sink((s) => { stderr += s; }),
    });
    if (done.exitCode === 0) return { exitCode: 0, stdout, stderr };
    throw new CommandExitError(done.exitCode ?? 1, stdout, stderr);
  }

  getHost(port) {
    return new URL(this.sbx.domain(port)).host;
  }

  previewUrl(port) {
    return this.sbx.domain(port);
  }

  async kill() {
    await this.sbx.stop();
    await this.sbx.delete().catch(() => {});
  }
}

export { VercelSandboxAdapter as Sandbox };
