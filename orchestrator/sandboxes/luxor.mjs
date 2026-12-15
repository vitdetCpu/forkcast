// Luxor sandbox adapter (@luxorai/sandbox), same interface as vercel.mjs and local.mjs.
// Auth: LUXOR_API_KEY (read by the SDK from the environment; never passed in code or args).
// The base image (Ubuntu, user `tenki`, HOME=/home/tenki) already has Node, git and Claude Code;
// pipeline.mjs installs Snyk and Entire on first use. The sandbox only builds: `vite build` runs
// inside it and pipeline.mjs copies dist/ back, so the game server hosts every preview.
//
// Secrets go only in `env` of a command (never in its args or the create-time env, which Luxor
// treats as plain configuration).

import { LuxorSandbox } from '@luxorai/sandbox';

const TAG = 'forkcast';
const LIVE = new Set(['CREATING', 'RUNNING', 'RESUMING']);
const MAX_SESSION_MS = 24 * 60 * 60_000;

class CommandExitError extends Error {
  constructor(exitCode, stdout, stderr, reason) {
    super(`command ${reason === 'timeout' ? 'timed out' : `exited with ${exitCode}`}: ${stderr.slice(-300)}`);
    this.exitCode = exitCode;
    this.stdout = stdout;
    this.stderr = stderr;
  }
}

let client;
const luxor = () => (client ??= new LuxorSandbox());
const text = (bytes) => Buffer.from(bytes ?? []).toString('utf8');

export class Sandbox {
  homeDir = '/home/tenki';
  appDir = '/home/tenki/app';

  constructor(session) {
    this.session = session;
    this.sandboxId = session.id;
    this.commands = { run: (cmd, opts) => this.#run(cmd, opts) };
  }

  static async create({ name, timeoutMs = 30 * 60_000 } = {}) {
    await (await Sandbox.connect(name))?.kill(); // a stale one from an earlier attempt
    try {
      const session = await luxor().create({
        name,
        cpuCores: 4,
        memoryMb: 8192,
        diskSizeGb: 20,          // npm install + vite + Snyk need more than the 5 GiB default
        maxDurationMs: Math.min(timeoutMs, MAX_SESSION_MS),
        tags: [TAG],
        metadata: { app: TAG, createdAt: String(Date.now()) }, // listLive needs the age
        waitReady: true,
      });
      return new Sandbox(session);
    } catch (err) {
      await err?.session?.close().catch(() => {}); // admitted but never became ready
      throw err;
    }
  }

  /** Live Forkcast sandbox by name, or null. */
  static async connect(name) {
    if (!name) return null;
    try {
      const sessions = await luxor().list({ tags: [TAG] });
      const session = sessions.find((s) => s.name === name && LIVE.has(s.state));
      return session ? new Sandbox(session) : null;
    } catch {
      return null;
    }
  }

  /** Running sandboxes whose name starts with prefix: [{ name, createdAt }]. */
  static async listLive(prefix) {
    const sessions = await luxor().list({ tags: [TAG] });
    return sessions
      .filter((s) => s.name?.startsWith(prefix) && LIVE.has(s.state))
      .map((s) => ({ name: s.name, createdAt: createdAt(s) }));
  }

  async #run(cmd, { envs = {}, cwd, timeoutMs = 60_000, onStdout, background = false } = {}) {
    if (background) {
      // Long-running servers: detach inside the guest so exec returns at once.
      await this.session.exec('bash', {
        args: ['-c', `nohup bash -c ${quote(cmd)} >/tmp/bg.log 2>&1 &`], env: envs, cwd, timeoutMs: 30_000,
      });
      return { exitCode: 0, stdout: '', stderr: '' };
    }
    const decoder = new TextDecoder();
    const res = await this.session.exec('bash', {
      args: ['-c', cmd],
      env: envs,
      cwd,
      timeoutMs,
      onOutput: onStdout && ((o) => { if (!o.isStderr) onStdout(decoder.decode(o.data, { stream: !o.isFinal })); }),
    });
    const stdout = text(res.stdout);
    const stderr = text(res.stderr);
    if (res.exitCode === 0 && res.status === 'SUCCEEDED') return { exitCode: 0, stdout, stderr };
    throw new CommandExitError(res.exitCode || 1, stdout, stderr, res.reason);
  }

  /** Public URL for a port. Unused by the pipeline (the game server hosts previews), kept for parity. */
  async previewUrl(port) {
    return (await this.session.exposePort(port)).previewUrl;
  }

  async kill() {
    await this.session.close().catch(() => {});
  }
}

/** Sessions carry no creation time, so create() stores one in metadata. Unknown counts as new (never evicted). */
function createdAt(s) {
  const t = Number(s.metadata?.createdAt);
  return Number.isFinite(t) && t > 0 ? t : Date.now();
}

const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
