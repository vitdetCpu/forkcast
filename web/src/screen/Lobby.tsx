import { Qr } from '../ui';
import type { ViewRoom } from '../view';

export function Lobby({ room, joinUrl }: { room: ViewRoom; joinUrl: string }) {
  return (
    <div className="lobby">
      <Qr text={joinUrl} className="qr-card" />
      <div className="join-steps">
        <h1>Scan to join.<br />Tell the agents what to build.</h1>
        <div className="room-code"><span className="label">Room</span><span className="code">{room.code}</span></div>
        <div className="url">{joinUrl.replace(/^https?:\/\//, '')}</div>
        {room.players.length ? (
          <div className="players">
            {room.players.map((p) => <span key={p.id} className="player-chip">{p.name}</span>)}
          </div>
        ) : (
          <div className="players-empty">Waiting for the first player…</div>
        )}
      </div>
    </div>
  );
}
