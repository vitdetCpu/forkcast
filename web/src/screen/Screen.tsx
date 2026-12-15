import { useEffect, useState } from 'react';
import { useRoom } from '../useRoom';
import { useSecondsLeft, clock, Qr } from '../ui';
import type { Card, ViewPhase } from '../view';
import { Lobby } from './Lobby';
import { Submit } from './Submit';
import { Board } from './Board';
import { Merge } from './Merge';
import { CardDetail } from './CardDetail';
import { Ask } from './Ask';

const PHASE_LABEL: Record<ViewPhase, string> = {
  lobby: 'Join the game', submit: 'Ideas', build: 'Building', merge: 'Merging',
};

export function Screen() {
  const api = useRoom();
  const { room, info, connected } = api;
  const left = useSecondsLeft(room?.phaseEndsAt ?? null);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = (c: Card) => setOpenId(c.id);
  const [asking, setAsking] = useState(false);
  const canAsk = room?.phase === 'lobby' || room?.phase === 'merge';

  // Host advances with → or N (keyboard on the demo laptop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea') || openId || asking) return;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'n') api.next();
      if (canAsk && (e.key.toLowerCase() === 'a' || e.key === '?')) { e.preventDefault(); setAsking(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, openId, asking, canAsk]);

  if (!room) {
    return <div className="screen"><div className="connecting">{connected ? 'Loading the room…' : 'Connecting to the game…'}</div></div>;
  }

  // Look the open card up on every render so the panel stays live while the agent works.
  const openCard = openId ? room.cards.find((c) => c.id === openId) : undefined;
  const joinUrl = info?.joinUrl ?? `${location.origin}/?room=${room.code}`;

  return (
    <div className="screen">
      <header className="topbar">
        <span className="brand">FORK<b>CAST</b></span>
        <span className="phase">{room.round > 0 ? `Round ${room.round} · ` : ''}{PHASE_LABEL[room.phase]}</span>
        <span className="spacer" />
        {left !== null && room.phase !== 'submit' && <span className={`timer${left <= 10 ? ' low' : ''}`}>⏱ {clock(left)}</span>}
        <span className="room">Room<strong>{room.code}</strong></span>
        {room.phase !== 'lobby' && <Qr text={joinUrl} className="mini-qr" />}
      </header>

      <main className="screen-body">
        {room.phase === 'lobby' && <Lobby room={room} joinUrl={joinUrl} />}
        {room.phase === 'submit' && <Submit room={room} />}
        {room.phase === 'build' && <Board room={room} onOpen={open} />}
        {room.phase === 'merge' && <Merge room={room} onOpen={open} />}
      </main>

      <footer className="footer">
        <span className="stat memory">🧠 Memories<strong>{room.stats.memories}</strong></span>
        <span className="stat">Merged<strong>{room.stats.merged}</strong></span>
        <span className="stat">Issues caught<strong>{room.stats.issues}</strong></span>
        {room.phase === 'build' && <span className="stat">Next: the main agent merges every PR into the app</span>}
        <span className="spacer" />
        {api.mock && <span className="mock-tag">Mock room</span>}
        {!connected && <span className="mock-tag">Reconnecting…</span>}
        {canAsk && <button className="ask-open" onClick={() => setAsking(true)}>🧠 Ask Forkcast</button>}
        <button className="host-next" onClick={() => api.next()}>Next ▸</button>
      </footer>

      {asking && canAsk && <Ask ask={api.ask} onClose={() => setAsking(false)} />}
      {openCard && <CardDetail card={openCard} onClose={() => setOpenId(null)} />}
    </div>
  );
}
