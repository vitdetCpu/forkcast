// Cognee team memory over its REST API (MEMORY=cognee). Same interface as file.mjs.
// Every memory is also written to the file store, which serves as the fallback when Cognee is
// slow, down or has nothing yet (cognify runs in the background and takes ~30-40 s).
//
// Run Cognee (LLM + embeddings through AIsa's free models): see README "Memory".
//   COGNEE_URL (default http://localhost:8000), COGNEE_DATASET (default forkcast)

import { createFileMemory, memoriesFromRecord } from './file.mjs';

const SOURCES = ['round', 'checkpoint', 'snyk'];

export function createCogneeMemory({
  url = process.env.COGNEE_URL || 'http://localhost:8000',
  dataset = process.env.COGNEE_DATASET || 'forkcast',
  limit = 4,
  // CHUNKS score is a vector distance (lower = closer). Measured: related prompts < 0.40,
  // unrelated >= 0.47, so anything above this is noise and is dropped.
  maxDistance = Number(process.env.COGNEE_MAX_DISTANCE || 0.42),
  fallback = createFileMemory(),
} = {}) {
  const api = (path) => `${url.replace(/\/$/, '')}/api/v1${path}`;

  async function post(path, body, timeoutMs) {
    const res = await fetch(api(path), {
      method: 'POST',
      body,
      headers: body instanceof FormData ? undefined : { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`cognee ${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  /** Send memories to Cognee, one request per source so each gets its node_set tag. */
  async function store(entries) {
    for (const source of SOURCES) {
      const batch = entries.filter((m) => m.source === source);
      if (!batch.length) continue;
      const form = new FormData();
      for (const m of batch) form.append('raw_data', m.text);
      form.append('datasetName', dataset);
      form.append('node_set', source);
      form.append('run_in_background', 'true');
      await post('/remember', form, 30_000);
    }
  }

  return {
    kind: 'cognee',

    async add(entry) {
      await fallback.add(entry);
      await store([entry]);
    },

    /** Bulk import (e.g. seeding Cognee from state/memory.jsonl). */
    async addMany(entries) {
      for (const m of entries) await fallback.add(m);
      await store(entries);
    },

    async remember(record) {
      const entries = memoriesFromRecord(record);
      for (const m of entries) await fallback.add(m);
      await store(entries);
    },

    async recall(job) {
      try {
        const hits = await post('/recall', JSON.stringify({
          query: job.prompt, datasets: [dataset], searchType: 'CHUNKS', topK: limit * 2,
        }), 10_000);
        const seen = new Set();
        const out = hits
          .filter((h) => h.text && !seen.has(h.text) && seen.add(h.text))
          .filter((h) => typeof h.score !== 'number' || h.score <= maxDistance)
          .slice(0, limit)
          .map((h) => ({
            text: h.text,
            source: SOURCES.find((s) => h.raw?.belongs_to_set?.includes(s)) || 'round',
            ref: h.text.match(/node (\w{6})/)?.[1] || h.text.match(/checkpoint (\w{26})/)?.[1],
          }));
        return out; // empty means nothing relevant, not a failure
      } catch {
        return fallback.recall(job); // Cognee down or slow
      }
    },

    /** Natural-language answer from the knowledge graph ("Ask Forkcast"). */
    async ask(question) {
      const hits = await post('/recall', JSON.stringify({
        query: question, datasets: [dataset], searchType: 'GRAPH_COMPLETION',
      }), 60_000);
      return hits.map((h) => h.text).filter(Boolean).join('\n');
    },
  };
}
