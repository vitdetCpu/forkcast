// Pure helpers: parse agent stream steps, Snyk output and git diffs. No I/O.

export const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);

/** One-line summary of a Claude Code tool call, paths relative to the app dir. */
export function describe(tool, appDir) {
  const i = tool.input || {};
  const file = i.file_path || i.path || i.notebook_path;
  if (file) return `${tool.name} ${String(file).replace(appDir + '/', '')}`;
  if (i.command) return `${tool.name} $ ${String(i.command).slice(0, 70)}`;
  if (i.pattern) return `${tool.name} ${i.pattern}`;
  return tool.name;
}

/** `snyk code test --json` (SARIF) -> Issue[], or null if unparseable. */
export function parseSarif(text) {
  try {
    const sarif = JSON.parse(text);
    const results = sarif.runs?.[0]?.results || [];
    const sev = { error: 'high', warning: 'medium', note: 'low' };
    return results.map((r) => {
      const loc = r.locations?.[0]?.physicalLocation;
      return {
        source: 'code',
        severity: sev[r.level] || 'low',
        title: r.message?.text?.slice(0, 140) || r.ruleId,
        rule: r.ruleId,
        file: loc?.artifactLocation?.uri,
        line: loc?.region?.startLine,
      };
    });
  } catch {
    return null;
  }
}

/** `snyk test --json` -> Issue[], or null if unparseable. */
export function parseOss(text) {
  try {
    const j = JSON.parse(text);
    const seen = new Set();
    return (j.vulnerabilities || [])
      .filter((v) => !seen.has(v.id) && seen.add(v.id))
      .map((v) => ({
        source: 'deps',
        severity: v.severity === 'critical' ? 'high' : v.severity,
        title: `${v.title} in ${v.packageName}@${v.version}`,
        rule: v.id,
      }));
  } catch {
    return null;
  }
}

/** `git diff -U0` -> { file: [[start, end], ...] } of lines added or changed in the new version. */
export function changedLines(diffText) {
  const map = {};
  let file = null;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++ ')) file = line === '+++ /dev/null' ? null : line.slice(6);
    const m = file && line.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/);
    if (m) {
      const start = Number(m[1]);
      const len = m[2] === undefined ? 1 : Number(m[2]);
      if (len > 0) (map[file] ||= []).push([start, start + len - 1]);
    }
  }
  return map;
}

/**
 * Mark each issue `introduced` (its line was added/changed vs the parent) and blame the last
 * agent edit to that file. Dependency issues are only scanned when deps changed, so they count as new.
 */
export function attributeIssues(issues, changed, steps) {
  for (const issue of issues) {
    if (issue.source === 'deps') { issue.introduced = true; continue; }
    const ranges = issue.file && changed[issue.file];
    issue.introduced = !!ranges?.some(([a, b]) => issue.line >= a && issue.line <= b);
    if (!issue.introduced) continue;
    const idx = steps.findLastIndex((s) => EDIT_TOOLS.has(s.tool) && s.file && (s.file === issue.file || s.file.endsWith(issue.file)));
    if (idx >= 0) issue.blame = { stepIndex: idx, summary: steps[idx].summary };
  }
  return issues;
}

/** Severity counts for one source, optionally over a subset. */
export function countIssues(issues, source) {
  const of = (sev) => issues.filter((i) => i.source === source && i.severity === sev).length;
  return { high: of('high'), medium: of('medium'), low: of('low') };
}

/** Node color from what this node introduced; inherited issues don't recolor it. */
export function colorFor(healthy, snyk) {
  if (!healthy) return 'broken';
  if (snyk.newCode.high + snyk.newDeps.high > 0) return 'red';
  if (snyk.newCode.medium + snyk.newDeps.medium > 0) return 'amber';
  return 'green';
}
