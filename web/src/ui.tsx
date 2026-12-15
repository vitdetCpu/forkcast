import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Card, Memory, Review, ReviewFinding } from './view';

export function useNow(ms = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Seconds left until `endsAt`, or null when there is no timer. */
export function useSecondsLeft(endsAt: number | null) {
  const now = useNow(250);
  return endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : null;
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function Qr({ text, className }: { text: string; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(text, { margin: 1, color: { dark: '#0a0c11', light: '#ffffff' }, errorCorrectionLevel: 'M' })
      .then(setSvg)
      .catch(() => setSvg(''));
  }, [text]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Short human label for a card's state. Never raw status strings. */
export function statusLabel(c: Card): string {
  switch (c.status) {
    case 'queued': return 'Waiting for a sandbox';
    case 'building': return 'Building';
    case 'scanning': return 'Security scan';
    case 'ready':
      if (c.review?.state === 'pending') return 'PR open · reviewing';
      if (c.review?.state === 'changes_requested') return 'PR open · changes asked';
      return c.prNumber ? 'PR ready' : 'Ready';
    case 'broken': return "Built, but the app won't start";
    case 'failed': return 'Agent gave up';
    case 'merging': return 'Merging';
    case 'merged': return c.merge?.outcome === 'conflict' ? 'Merged · conflict resolved' : 'Merged';
  }
}

export const isWorking = (c: Card) => c.status === 'queued' || c.status === 'building' || c.status === 'scanning' || c.status === 'merging';

export function StatusIcon({ card }: { card: Card }) {
  if (isWorking(card)) return <span className="spinner" aria-hidden />;
  if (card.status === 'merged') return <span aria-hidden>✓</span>;
  if (card.status === 'failed' || card.status === 'broken') return <span aria-hidden>!</span>;
  return <span className="dot" aria-hidden />;
}

const SOURCE: Record<Memory['source'], string> = { round: 'past round', checkpoint: 'checkpoint', snyk: 'Snyk finding' };
export const sourceLabel = (m: Memory) => SOURCE[m.source] ?? m.source;

const SEV_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
export const bySeverity = <T extends { severity: keyof typeof SEV_RANK }>(xs: T[]) =>
  [...xs].sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity]);
export const sevTone = (s: keyof typeof SEV_RANK) => (s === 'critical' || s === 'high' ? 'bad' : s === 'medium' ? 'warn' : 'muted');

/** Luxor Code Reviewer's verdict in a few words, with a badge tone. */
export function reviewVerdict(r: Review): { label: string; tone: 'good' | 'warn' | 'bad' | 'muted' } {
  if (r.state === 'pending') return { label: 'Reviewing…', tone: 'muted' };
  const serious = r.findings.some((f) => f.severity === 'critical' || f.severity === 'high');
  if (r.state === 'changes_requested' || serious) return { label: 'Changes asked', tone: 'bad' };
  if (r.state === 'approved') return { label: 'Approved', tone: 'good' };
  const n = r.findings.length;
  return { label: n ? `${n} note${n === 1 ? '' : 's'}` : 'Commented', tone: n ? 'warn' : 'good' };
}

/** The finding worth a line on the card: the worst one, skipping lows on an approved PR. */
export function topFinding(r?: Review): ReviewFinding | undefined {
  if (!r || r.state === 'pending') return undefined;
  const [worst] = bySeverity(r.findings);
  if (!worst || (worst.severity === 'low' && r.state === 'approved')) return undefined;
  return worst;
}

export const where = (f: { file?: string; line?: number }) => (f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '');

/** Snyk + Luxor review as a few short badges. */
export function Badges({ card }: { card: Card }) {
  const out: JSX.Element[] = [];
  const s = card.snyk;
  if (s) {
    const high = s.newCode.high + s.newDeps.high;
    const med = s.newCode.medium + s.newDeps.medium;
    if (high) out.push(<span key="snyk" className="badge bad">Snyk: {high} high</span>);
    else if (med) out.push(<span key="snyk" className="badge warn">Snyk: {med} medium</span>);
    else out.push(<span key="snyk" className="badge good">Snyk: clean</span>);
  }
  if (card.review) {
    const v = reviewVerdict(card.review);
    out.push(<span key="rev" className={`badge ${v.tone}`}>Luxor review: {v.label}</span>);
  }
  return out.length ? <div className="badges">{out}</div> : null;
}
