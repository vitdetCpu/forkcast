import { statusLabel, StatusIcon, isWorking, Badges, topFinding, sevTone } from '../ui';
import type { Card, ViewRoom } from '../view';

export function Board({ room, onOpen }: { room: ViewRoom; onOpen?: (c: Card) => void }) {
  const working = room.cards.filter(isWorking).length;
  const prs = room.cards.filter((c) => c.prNumber).length;
  return (
    <>
      <div className="board-head">
        <h1>Every idea is being built</h1>
        <span className="sub-label">
          {working ? `${working} agent${working === 1 ? '' : 's'} working` : 'All agents done'} · {prs} PR{prs === 1 ? '' : 's'} open
        </span>
      </div>
      {room.cards.length === 0 && <div className="empty-board">Starting the agents…</div>}
      <div className="board" style={{
        gridTemplateColumns: `repeat(${columns(room.cards.length)}, minmax(0, 1fr))`,
        gridAutoRows: room.cards.length <= 3 ? 'auto' : undefined, alignContent: 'start',
      }}>
        {room.cards.map((c) => <PrCard key={c.id} card={c} onOpen={onOpen} />)}
      </div>
    </>
  );
}

/** Up to 6 cards → 3 columns, more → 4 (8 → 4×2, 12 → 4×3): fills the projector without scrolling. */
const columns = (n: number) => (n <= 6 ? 3 : 4);

function PrCard({ card, onOpen }: { card: Card; onOpen?: (c: Card) => void }) {
  const working = isWorking(card);
  const line = working ? card.ticker[card.ticker.length - 1] : '';
  const [first, ...rest] = card.memories;
  const finding = topFinding(card.review);
  return (
    <div className={`card tone-${card.tone}${first && finding ? ' dense' : ''}`} onClick={() => onOpen?.(card)} role={onOpen ? 'button' : undefined}>
      <div className="head">
        <span className="name">{card.playerName}</span>
        {card.prNumber && <span className="pr">PR #{card.prNumber}</span>}
      </div>
      <div className="prompt">“{card.prompt}”</div>
      <div className="status"><StatusIcon card={card} /> {statusLabel(card)}</div>
      {line && <div className="ticker">{working ? `${line}…` : line}</div>}
      {first && (
        <div className="mem" key={first.text}>
          <span className="clamp">🧠 {first.text}{rest.length ? ` (+${rest.length} more)` : ''}</span>
        </div>
      )}
      {finding && (
        <div className={`review-line ${sevTone(finding.severity)}`}>
          <span className="sev-word">{finding.severity}</span> <span>{finding.title}</span>
        </div>
      )}
      <Badges card={card} />
    </div>
  );
}
