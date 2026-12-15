// Simple persistent team memory: one JSON line per memory in state/memory.jsonl, keyword recall.
// Same interface as the Cognee adapter, so it can be swapped in with MEMORY=cognee.
//
//   memory.recall({ prompt })  -> [{ text, source: 'round'|'checkpoint'|'snyk', ref }]
//   memory.remember(record)    -> stores what a finished build taught us
//   memory.add(entry)          -> store any memory (e.g. game outcomes: won / pruned)

import fs from 'node:fs';
import path from 'node:path';

const STOP = new Set('a an the and or to of in on for with at by from is it this that add make show use'.split(' '));
const stem = (w) => w.slice(0, 5); // crude: message/messages/messaging all match
const words = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 2 && !STOP.has(w)).map(stem) || []);

/** Memories distilled from a finished build record (see pipeline.runBuild). */
export function memoriesFromRecord(r) {
  const out = [];
  const what = `"${r.prompt}"`;
  if (!r.failed && !r.provenance?.steps?.length) return out; // agent never ran: nothing learned
  if (r.failed) {
    out.push({ source: 'round', ref: r.nodeId, text: `${what} failed: ${r.failed}.` });
    return out;
  }
  const files = r.provenance?.filesChanged?.join(', ') || 'no files';
  out.push({
    source: 'round',
    ref: r.nodeId,
    text: r.healthy
      ? `${what} built ${r.color} (node ${r.nodeId}), changing ${files}.`
      : `${what} broke the app (node ${r.nodeId}): server.js stopped answering after changes to ${files}.`,
  });
  for (const i of r.snyk?.issues || []) {
    if (!i.introduced) continue;
    out.push({
      source: 'snyk',
      ref: r.nodeId,
      text: `${what} (node ${r.nodeId}) introduced a ${i.severity} Snyk issue in ${i.file}:${i.line}: ${i.title}${i.blame ? ` (written by "${i.blame.summary}")` : ''}.`,
    });
  }
  if (r.provenance?.checkpointId) {
    out.push({
      source: 'checkpoint',
      ref: r.provenance.checkpointId,
      text: `${what} is Entire checkpoint ${r.provenance.checkpointId}: ${r.provenance.steps?.length ?? 0} agent steps, files ${files}.`,
    });
  }
  return out;
}

export function createFileMemory({ file = path.resolve('state/memory.jsonl'), limit = 4 } = {}) {
  const load = () => {
    try {
      return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    } catch {
      return [];
    }
  };
  const add = async (entry) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify({ ...entry, at: Date.now() }) + '\n');
  };

  return {
    kind: 'file',
    add,

    async recall({ prompt }) {
      const q = words(prompt);
      const scored = load().map((m) => {
        const w = words(m.text);
        let score = 0;
        for (const x of q) if (w.has(x)) score += 2;
        // Lessons beat plain history: things that broke or were flagged matter most.
        if (m.source === 'snyk') score += 1;
        if (/broke|failed|pruned/.test(m.text)) score += 1;
        return { m, score };
      });
      return scored
        .filter((s) => s.score >= 2)
        .sort((a, b) => b.score - a.score || b.m.at - a.m.at)
        .slice(0, limit)
        .map(({ m }) => ({ text: m.text, source: m.source, ref: m.ref }));
    },

    async remember(record) {
      for (const m of memoriesFromRecord(record)) await add(m);
    },
  };
}
