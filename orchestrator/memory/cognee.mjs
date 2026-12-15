// Cognee team memory over its REST API (MEMORY=cognee). Same interface as file.mjs.
//
// Three datasets, one per kind of memory, so every recall and answer says where it came from:
//   <prefix>_rounds       what was asked, what got built, won, lost, kept or pruned
//   <prefix>_checkpoints  Entire checkpoints: how each change was made (plus seed excerpts)
//   <prefix>_security     Snyk issues and the agent step that wrote them
// The prefix (COGNEE_DATASET, default "forkcast") isolates one game/team from another.
//
// Transport: with COGNEE_MCP_URL set (cognee-mcp, see scripts/cognee-up.sh), Ask Forkcast goes
// through Cognee's MCP server as an MCP client (`recall` tool). Writes and pre-build recall use the
// REST API: REST recall returns a relevance score and dataset per hit (MCP flattens them into
// text, and we need both to drop noise and tag each 🧠 line), and MCP `remember` in background
// mode stored Cognee's own status notes as memories in testing. Any MCP failure falls back to REST.
//
// Every memory is also written to the file store, which is used only when Cognee is down or slow.
// Writes are cognified in the background (~30-40 s), so a memory is recallable shortly after.
//   COGNEE_URL (default http://localhost:8000), COGNEE_MCP_URL (e.g. http://localhost:8001/mcp),
//   COGNEE_DATASET, COGNEE_MAX_DISTANCE

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createFileMemory, memoriesFromRecord } from './file.mjs';

const SOURCES = ['round', 'checkpoint', 'snyk'];
const SUFFIX = { round: 'rounds', checkpoint: 'checkpoints', snyk: 'security' };

export function createCogneeMemory({
  url = process.env.COGNEE_URL || 'http://localhost:8000',
  mcpUrl = process.env.COGNEE_MCP_URL || null,
  prefix = process.env.COGNEE_DATASET || 'forkcast',
  limit = 4,
  // CHUNKS score is a vector distance (lower = closer). Measured: related prompts < 0.40,
  // unrelated >= 0.47, so anything above this is noise and is dropped.
  maxDistance = Number(process.env.COGNEE_MAX_DISTANCE || 0.42),
  fallback = createFileMemory(),
} = {}) {
  const api = (path) => `${url.replace(/\/$/, '')}/api/v1${path}`;
  const datasetOf = (source) => `${prefix}_${SUFFIX[source] ?? SUFFIX.round}`;
  const allDatasets = SOURCES.map(datasetOf);
  const sourceOf = (datasetName) => SOURCES.find((s) => datasetOf(s) === datasetName);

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

  // ---- MCP client (lazy, reconnects after a failure) ----
  let mcp = null;
  async function mcpCall(name, args) {
    if (!mcpUrl) throw new Error('no MCP url');
    try {
      if (!mcp) {
        const client = new Client({ name: 'forkcast-orchestrator', version: '0.1.0' });
        await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
        mcp = client;
      }
      const res = await mcp.callTool({ name, arguments: args });
      const text = (res.content || []).map((c) => c.text).filter(Boolean).join('\n');
      if (res.isError) throw new Error(text.slice(0, 200));
      return text;
    } catch (err) {
      mcp?.close().catch(() => {});
      mcp = null;
      throw err;
    }
  }

  /** Which of our datasets exist yet (recall on a missing dataset is an error). */
  async function existing() {
    const res = await fetch(api('/datasets'), { signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error(`cognee /datasets ${res.status}`);
    const names = new Set((await res.json()).map((d) => d.name));
    return allDatasets.filter((d) => names.has(d));
  }

  /** Send memories to Cognee: one request per source, into that source's dataset. */
  async function store(entries) {
    for (const source of SOURCES) {
      const batch = entries.filter((m) => (SOURCES.includes(m.source) ? m.source : 'round') === source);
      if (!batch.length) continue;
      const form = new FormData();
      for (const m of batch) form.append('raw_data', m.text);
      form.append('datasetName', datasetOf(source));
      form.append('node_set', source);
      form.append('run_in_background', 'true');
      await post('/remember', form, 30_000);
    }
  }

  const toMemory = (h) => ({
    text: h.text,
    source: sourceOf(h.dataset_name) || SOURCES.find((s) => h.raw?.belongs_to_set?.includes(s)) || 'round',
    ref: h.text.match(/node (\w{6})/)?.[1] || h.text.match(/checkpoint (\w{26})/)?.[1],
  });

  return {
    kind: mcpUrl ? 'cognee (ask via mcp)' : 'cognee',

    /** Close the MCP connection (lets short scripts exit). */
    async close() { await mcp?.close().catch(() => {}); mcp = null; },
    datasets: allDatasets,

    async add(entry) {
      await fallback.add(entry);
      await store([entry]);
    },

    /** Bulk import (e.g. seeding Cognee from state/memory.jsonl or data/ seed files). */
    async addMany(entries, { mirror = true } = {}) {
      if (mirror) for (const m of entries) await fallback.add(m);
      await store(entries);
    },

    async remember(record) {
      const entries = memoriesFromRecord(record);
      for (const m of entries) await fallback.add(m);
      await store(entries);
    },

    /** Top memories across all three datasets, closest first, each tagged with its source. */
    async recall(job) {
      try {
        const datasets = await existing();
        if (!datasets.length) return [];
        const hits = await post('/recall', JSON.stringify({
          query: job.prompt, datasets, searchType: 'CHUNKS', topK: limit * 2,
        }), 10_000);
        const seen = new Set();
        return hits
          .filter((h) => h.text && !seen.has(h.text) && seen.add(h.text))
          .filter((h) => typeof h.score !== 'number' || h.score <= maxDistance)
          .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
          .slice(0, limit)
          .map(toMemory); // empty means nothing relevant, not a failure
      } catch {
        return fallback.recall(job); // Cognee down or slow
      }
    },

    /** Natural-language answer from the knowledge graph across all datasets ("Ask Forkcast"). */
    async ask(question) {
      const datasets = await existing();
      if (!datasets.length) return '';
      if (mcpUrl) {
        try {
          const text = await mcpCall('recall', { query: question, search_type: 'GRAPH_COMPLETION', datasets: datasets.join(',') });
          // Drop the tool's framing ("N memories found", "[graph] ", "[system] ..." notes).
          const answer = text.split('\n')
            .filter((l) => l.trim() && !/^\d+ memor(y|ies) found/.test(l) && !l.startsWith('[system]'))
            .map((l) => l.replace(/^\[(graph|session|trace)\]\s*/, ''))
            .join('\n').trim();
          if (answer) return answer;
        } catch {
          // fall through to REST
        }
      }
      const hits = await post('/recall', JSON.stringify({
        query: question, datasets, searchType: 'GRAPH_COMPLETION',
      }), 60_000);
      return hits.map((h) => h.text).filter(Boolean).join('\n');
    },
  };
}
