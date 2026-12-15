// Local Docker sandbox adapter (SANDBOX=local). Free; preview URL is http://127.0.0.1:<port>,
// so it's for development only. Image: sandbox/Dockerfile (docker build -t forkcast-sandbox sandbox).
//
// Secrets are passed to `docker exec` as `-e NAME` (value read from the docker client's env),
// so they never appear in process argv. No host directories are mounted into the container.

import { spawn, execFileSync } from 'node:child_process';

// Prebaked image from sandbox/Dockerfile; falls back to plain node (slow setup) if not built.
const IMAGE = process.env.LOCAL_SANDBOX_IMAGE || (imageExists('forkcast-sandbox') ? 'forkcast-sandbox' : 'node:20-bookworm');

function imageExists(name) {
  try { execFileSync('docker', ['image', 'inspect', name], { stdio: 'ignore' }); return true; } catch { return false; }
}
const USER = 'user';

class CommandExitError extends Error {
  constructor(exitCode, stdout, stderr) {
    super(`command exited with ${exitCode}: ${stderr.slice(-300)}`);
    this.exitCode = exitCode;
    this.stdout = stdout;
    this.stderr = stderr;
  }
}

function docker(args) {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

function execArgs(container, cmd, { envs = {}, cwd, detach = false }) {
  const args = ['exec', '-u', USER];
  if (detach) args.push('-d');
  if (cwd) args.push('-w', cwd);
  for (const key of Object.keys(envs)) args.push('-e', key);
  args.push(container, 'bash', '-c', cmd);
  return args;
}

class LocalSandbox {
  homeDir = `/home/${USER}`;
  appDir = `/home/${USER}/app`;

  constructor(container) {
    this.sandboxId = container;
    this.commands = { run: (cmd, opts) => this.#run(cmd, opts) };
  }

  static async create({ name = `fc-${Date.now().toString(36)}` } = {}) {
    await (await LocalSandbox.connect(name))?.kill(); // a stale one from an earlier attempt
    docker(['run', '-d', '--name', name, '-p', '127.0.0.1::3000', IMAGE, 'sleep', 'infinity']);
    docker(['exec', '-u', 'root', name, 'bash', '-c',
      `id -u ${USER} >/dev/null 2>&1 || useradd -m -d /home/${USER} -s /bin/bash ${USER}; chmod 1777 /tmp`]);
    return new LocalSandbox(name);
  }

  /** Existing container by name, or null. */
  static async connect(name) {
    try { docker(['container', 'inspect', name]); return new LocalSandbox(name); } catch { return null; }
  }

  /** Running containers whose name starts with prefix: [{ name, createdAt }]. */
  static async listLive(prefix) {
    const out = docker(['ps', '--filter', `name=^${prefix}`, '--format', '{{.Names}}']);
    if (!out) return [];
    return out.split('\n').map((name) => ({
      name,
      createdAt: Date.parse(docker(['container', 'inspect', '-f', '{{.Created}}', name])),
    }));
  }

  #run(cmd, { envs = {}, cwd, timeoutMs = 60_000, onStdout, background = false } = {}) {
    const env = { ...process.env, ...envs };
    if (background) {
      execFileSync('docker', execArgs(this.sandboxId, cmd, { envs, cwd, detach: true }), { env });
      return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' });
    }
    return new Promise((resolve, reject) => {
      const child = spawn('docker', execArgs(this.sandboxId, cmd, { envs, cwd }), { env });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => { const s = d.toString(); stdout += s; onStdout?.(s); });
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(Object.assign(new Error(`command timed out after ${timeoutMs}ms`), { stdout, stderr }));
      }, timeoutMs);
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve({ exitCode: 0, stdout, stderr });
        else reject(new CommandExitError(code ?? 1, stdout, stderr));
      });
    });
  }

  previewUrl(port) {
    // `docker port` prints e.g. "127.0.0.1:55012"
    return `http://${docker(['port', this.sandboxId, `${port}/tcp`]).split('\n')[0]}`;
  }

  async kill() {
    docker(['rm', '-f', this.sandboxId]);
  }
}

export { LocalSandbox as Sandbox };
