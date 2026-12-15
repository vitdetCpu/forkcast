// S5: one PR card opened up on the big screen. Live preview on the left; on the right the Luxor
// review, Snyk issues with the agent step that wrote them, and "Why it did this" (recalled memories).

import { useEffect } from 'react';
import { statusLabel, StatusIcon, sourceLabel, bySeverity, sevTone, reviewVerdict, where } from '../ui';
import type { Card, Issue } from '../view';

export function CardDetail({ card, onClose }: { card: Card; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <div className={`detail tone-${card.tone}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${card.playerName}'s request`}>
        <div className="detail-head">
          <span className="name">{card.playerName}</span>
          <span className="prompt">“{card.prompt}”</span>
          <span className="spacer" />
          <span className="status"><StatusIcon card={card} /> {statusLabel(card)}</span>
          {card.prNumber && <span className="pr">PR #{card.prNumber}</span>}
          <button className="close" onClick={onClose}>Close ✕</button>
        </div>
        <div className="detail-body">
          <Preview card={card} />
          <div className="detail-side">
            <WhySection card={card} />
            <ReviewSection card={card} />
            <SnykSection card={card} />
            {card.merge?.note && card.status === 'merged' && (
              <section><h2>Merge</h2><div className="merge-note">{card.merge.note}</div></section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Preview({ card }: { card: Card }) {
  if (card.previewUrl) {
    return (
      <div className="detail-preview">
        <div className="frame"><iframe src={card.previewUrl} title={`Preview of ${card.prompt}`} /></div>
      </div>
    );
  }
  const why =
    card.status === 'broken' ? 'No preview: the app did not build' :
    card.status === 'failed' ? 'No preview: the agent gave up' :
    'The preview appears when the build is done';
  return (
    <div className="detail-preview">
      <div className="frame waiting"><span>{card.status === 'broken' || card.status === 'failed' ? '' : <span className="spinner" />} {why}</span></div>
    </div>
  );
}

function WhySection({ card }: { card: Card }) {
  return (
    <section className="why">
      <h2>🧠 Why it did this</h2>
      {card.memories.length === 0 ? (
        <div className="empty">{card.status === 'queued' || card.status === 'building' ? 'Recalling past rounds…' : 'Nothing recalled. This agent started without a lesson.'}</div>
      ) : (
        <>
          {card.memories.map((m, i) => (
            <div key={i} className="memory-item">
              <span className={`source source-${m.source}`}>{sourceLabel(m)}{m.ref ? ` · ${shortRef(m.ref)}` : ''}</span>
              <span className="text">{m.text}</span>
            </div>
          ))}
          {card.applied && <div className="applied">So it did: {card.applied}</div>}
        </>
      )}
    </section>
  );
}

function ReviewSection({ card }: { card: Card }) {
  const r = card.review;
  if (!r) {
    return (
      <section>
        <h2>Luxor code review</h2>
        <div className="empty">{card.prNumber ? 'Waiting for the reviewer' : 'No PR, so nothing to review'}</div>
      </section>
    );
  }
  const v = reviewVerdict(r);
  return (
    <section>
      <h2>Luxor code review <span className={`badge ${v.tone}`}>{v.label}</span></h2>
      {r.state === 'pending' ? (
        <div className="empty"><span className="spinner" /> The reviewer is reading PR #{card.prNumber}</div>
      ) : (
        <>
          {r.summary && <div className="summary">{r.summary}</div>}
          {r.findings.length === 0 && <div className="empty good">No findings</div>}
          {bySeverity(r.findings).map((f, i) => (
            <div key={i} className="finding">
              <span className={`sev ${sevTone(f.severity)}`}>{f.severity}</span>
              <span className="text">{f.title}{where(f) && <span className="file">{where(f)}</span>}</span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function SnykSection({ card }: { card: Card }) {
  const s = card.snyk;
  if (!s) {
    return (
      <section>
        <h2>Snyk security scan</h2>
        <div className="empty">{card.status === 'scanning' ? <><span className="spinner" /> Scanning…</> : 'Not scanned yet'}</div>
      </section>
    );
  }
  const fresh = bySeverity(s.issues.filter((i) => i.introduced));
  const old = s.issues.filter((i) => !i.introduced);
  return (
    <section>
      <h2>Snyk security scan</h2>
      {fresh.length === 0 && <div className="empty good">No new issues from this build</div>}
      {fresh.map((i, k) => <SnykIssue key={k} issue={i} />)}
      {old.length > 0 && (
        <div className="inherited">{old.length} older issue{old.length === 1 ? '' : 's'} already in the app, not from this build</div>
      )}
    </section>
  );
}

function SnykIssue({ issue }: { issue: Issue }) {
  return (
    <div className="finding">
      <span className={`sev ${sevTone(issue.severity)}`}>{issue.severity}</span>
      <span className="text">
        <span className="title">{issue.title}</span>
        {where(issue) && <span className="file">{where(issue)}</span>}
        {issue.blame ? (
          <span className="blame">← written by step {issue.blame.stepIndex + 1}: {issue.blame.summary}</span>
        ) : issue.source === 'deps' ? (
          <span className="blame">← added as a dependency in this build</span>
        ) : null}
      </span>
    </div>
  );
}

/** Long checkpoint IDs get shortened so the tag stays one line; round refs stay as they are. */
const shortRef = (ref: string) => (ref.length > 12 ? `${ref.slice(0, 8)}…` : ref);
