import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Card, Memory } from './view';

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
  const r = card.review;
  if (r && r.state !== 'pending') {
    const worst = r.findings.find((f) => f.severity === 'critical' || f.severity === 'high');
    if (r.state === 'changes_requested' || worst) out.push(<span key="rev" className="badge bad">Review: changes asked</span>);
    else if (r.state === 'approved') out.push(<span key="rev" className="badge good">Review: approved</span>);
    else out.push(<span key="rev" className="badge warn">Review: {r.findings.length} note{r.findings.length === 1 ? '' : 's'}</span>);
  }
  return out.length ? <div className="badges">{out}</div> : null;
}
