// ORCH=mock: replays real recorded runs (server/fixtures/*.json) as BuildEvents, with delays,
// so the screens can be built and tested without sandboxes or model calls.
// Memory is read-only here: recall and ask are real, but replayed runs are never written to it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createMockOrchestrator({ memory: real = null, speed = Number(process.env.MOCK_SPEED || 1) } = {}) {
  const memory = real && { kind: `${real.kind} (read-only)`, recall: real.recall, ask: real.ask, add: async () => {}, remember: async () => {} };
  const fixtures = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
  let turn = 0;
  const wait = (ms) => sleep(ms / speed);

  return {
    config: { sandbox: 'mock', model: 'replay', memory: memory?.kind ?? 'none' },
    memory,

    async build(job, emit) {
      const fx = fixtures[turn++ % fixtures.length];
      const { nodeId } = job;
      emit({ type: 'status', nodeId, status: 'building' });
      await wait(1500);
      emit({ type: 'tick', nodeId, line: 'sandbox ready in 2.1s' });
      const recalled = memory ? await memory.recall(job).catch(() => []) : fx.provenance?.memory?.recalled ?? [];
      if (recalled.length) emit({ type: 'memory', nodeId, recalled });
      for (const s of fx.provenance?.steps ?? []) {
        await wait(900);
        emit({ type: 'tick', nodeId, line: s.summary });
      }
      emit({ type: 'status', nodeId, status: 'scanning' });
      await wait(2500);
      const snyk = fx.snyk;
      const fresh = snyk.issues.filter((i) => i.introduced).length;
      emit({ type: 'tick', nodeId, line: `snyk: ${fresh} new, ${snyk.issues.length - fresh} inherited` });
      const provenance = { ...fx.provenance, memory: { recalled, applied: fx.provenance?.memory?.applied } };
      // Recorded sandboxes are gone; show the locally built starting app instead.
      emit({ type: 'result', nodeId, commitSha: fx.commitSha, previewUrl: '/preview/main/', snyk, provenance });
      emit({ type: 'status', nodeId, status: fx.healthy ? 'ready' : 'broken' });
      const record = { ...fx, nodeId, prompt: job.prompt, parent: job.parentSha, provenance };
      return record;
    },

    async pause() {},
    async kill() {},
    async resume() { return '/preview/main/'; },
  };
}
