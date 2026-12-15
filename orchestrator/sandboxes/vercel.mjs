// Vercel Sandbox adapter. Auth: VERCEL_OIDC_TOKEN (automatic inside a Vercel deployment; locally
// from `vercel env pull .env.local`, expires after 12 h). VERCEL_SANDBOX_SNAPSHOT (built by
// sandbox/vercel-snapshot.mjs) has Snyk and Entire preinstalled; the default image already has
// Node, git and Claude Code.
//
// Secrets go only in `env` (never in args): Vercel may store and return command arguments.

import { Writable } from 'node:stream';
import { Sandbox as VercelSandbox } from '@vercel/sandbox';

const PORTS = [3000];
const MAX_SESSION_MS = 45 * 60_000; // Hobby plan limit

class CommandExitError extends Error {
  constructor(exitCode, stdout, stderr) {
    super(`command exited with ${exitCode}: ${stderr.slice(-300)}`);
    this.exitCode = exitCode;
    this.stdout = stdout;
    this.stderr = stderr;
  }
}

const sink = (onChunk) => new Writable({ write(chunk, _enc, cb) { onChunk(chunk.toString()); cb(); } });

export class Sandbox {
  // The default image runs as `ubuntu` with HOME=/vercel.
  homeDir = '/vercel';
  appDir = '/vercel/app';

  constructor(sbx) {
    this.sbx = sbx;
    this.sandboxId = sbx.name;
    this.commands = { run: (cmd, opts) => this.#run(cmd, opts) };
  }

  static async create({ name, timeoutMs = 30 * 60_000 } = {}) {
    await (await Sandbox.connect(name))?.kill(); // a stale one from an earlier attempt
    const snapshotId = process.env.VERCEL_SANDBOX_SNAPSHOT;
    const sbx = await VercelSandbox.create({
      name,
      ports: PORTS,
      timeout: Math.min(timeoutMs, MAX_SESSION_MS),
      persistent: false,
      tags: { app: 'forkcast' },
      ...(snapshotId ? { source: { type: 'snapshot', snapshotId } } : {}),
    });
    return new Sandbox(sbx);
  }

  /** Existing sandbox by name, or null. */
  static async connect(name) {
    if (!name) return null;
    try {
      return new Sandbox(await VercelSandbox.get({ name }));
    } catch {
      return null;
    }
  }

  /** Running sandboxes whose name starts with prefix: [{ name, createdAt }]. */
  static async listLive(prefix) {
    const page = await VercelSandbox.list({ namePrefix: prefix, sortBy: 'name' }); // API requires sortBy with namePrefix
    const all = await page.toArray();
    return all
      .map((s) => s.sandboxes ?? s).flat()
      .filter((s) => s.status === 'running' || s.status === 'pending')
      .map((s) => ({ name: s.name, createdAt: s.createdAt }));
  }

  async #run(cmd, { envs = {}, cwd, timeoutMs = 60_000, onStdout, background = false } = {}) {
    const params = { cmd: 'bash', args: ['-c', cmd], env: envs, cwd };
    if (background) {
      // No timeout for long-running servers; they live as long as the sandbox.
      await this.sbx.runCommand({ ...params, detached: true });
      return { exitCode: 0, stdout: '', stderr: '' };
    }
    let stdout = '';
    let stderr = '';
    const done = await this.sbx.runCommand({
      ...params,
      timeoutMs,
      stdout: sink((s) => { stdout += s; onStdout?.(s); }),
      stderr: sink((s) => { stderr += s; }),
    });
    if (done.exitCode === 0) return { exitCode: 0, stdout, stderr };
    throw new CommandExitError(done.exitCode ?? 1, stdout, stderr);
  }

  previewUrl(port) {
    return this.sbx.domain(port);
  }

  async kill() {
    await this.sbx.stop().catch(() => {});
    await this.sbx.delete().catch(() => {});
  }
}
