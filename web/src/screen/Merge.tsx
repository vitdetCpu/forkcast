import { StatusIcon } from '../ui';
import type { Card, ViewRoom } from '../view';

function outcomeText(c: Card): string {
  if (!c.prNumber) {
    if (c.status === 'failed') return 'No PR: agent gave up';
    if (c.status === 'broken') return 'No PR: build failed';
    return 'Built · no PR yet';
  }
  switch (c.merge?.outcome) {
    case 'merging': return 'Merging…';
    case 'clean': return 'Merged';
    case 'conflict': return 'Conflict resolved';
    case 'broken': return 'Broke the app';
    default: return 'Waiting';
  }
}

export function Merge({ room, onOpen }: { room: ViewRoom; onOpen?: (c: Card) => void }) {
  const withPr = room.cards.filter((c) => c.prNumber);
  const done = room.merge.status === 'done';
  const merged = room.cards.filter((c) => c.status === 'merged').length;
  const current = room.cards.find((c) => c.merge?.outcome === 'merging');
  // Until the server runs a merge (no PRs, no room.merge), show the builds and the app as it is.
  const noMerge = room.merge.status === 'idle' && withPr.length === 0;
  const built = room.cards.filter((c) => c.status === 'ready').length;
  return (
    <>
      <div className="board-head">
        <h1>{noMerge ? 'This round’s builds' : done ? 'Everything is in the app' : 'The main agent merges every PR'}</h1>
        <span className="sub-label">{noMerge ? `${built} of ${room.cards.length} built` : `${merged} of ${withPr.length} merged`}</span>
      </div>
      <div className="merge">
        <div className="merge-list">
          {room.cards.map((c) => {
            const active = c.merge?.outcome === 'merging';
            const waiting = c.prNumber && (!c.merge || c.merge.outcome === 'waiting');
            return (
              <div key={c.id} onClick={() => onOpen?.(c)} role={onOpen ? 'button' : undefined} className={`merge-row tone-${c.tone}${active ? ' active' : ''}${!noMerge && (!c.prNumber || waiting) ? ' dim' : ''}`}>
                <span className="icon"><StatusIcon card={c} /></span>
                <span className="title">
                  {c.prNumber ? `#${c.prNumber} ` : ''}{c.prompt} <span className="who">· {c.playerName}</span>
                </span>
                <span className="outcome">{outcomeText(c)}</span>
                {c.merge?.note && c.status === 'merged' && <span className="note">{c.merge.note}</span>}
              </div>
            );
          })}
        </div>
        <div className="merge-app">
          <div className="label">
            {noMerge ? <span><strong>The app so far</strong> · open a build to see its own preview</span> : done ? <span><strong>The merged app</strong> · live now</span> : current ? <span>Merging <strong>{current.playerName}</strong>’s “{current.prompt}”</span> : 'Getting ready to merge'}
          </div>
          {(done || noMerge) && room.merge.previewUrl ? (
            <div className="frame"><iframe src={room.merge.previewUrl} title="Merged app" /></div>
          ) : (
            <div className="frame waiting"><span><span className="spinner" /> The app goes live when every PR is in</span></div>
          )}
          {room.merge.summary && <div className="merge-summary">{room.merge.summary}</div>}
        </div>
      </div>
    </>
  );
}
