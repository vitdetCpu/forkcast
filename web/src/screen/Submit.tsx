import { useSecondsLeft, clock } from '../ui';
import type { ViewRoom } from '../view';

export function Submit({ room }: { room: ViewRoom }) {
  const left = useSecondsLeft(room.phaseEndsAt);
  const subs = [...room.submissions].reverse(); // newest on top
  return (
    <div className="submit-phase">
      <div className="big-timer">
        <div className="label">What should this app do next?</div>
        <div className={`num${left !== null && left <= 10 ? ' low' : ''}`}>{left === null ? '—' : clock(left)}</div>
        <div className="label">{room.submissions.length} idea{room.submissions.length === 1 ? '' : 's'} · every one gets built</div>
        <div className="hint">Not in yet? Scan the code, room <strong>{room.code}</strong></div>
      </div>
      <div className="subs">
        <h2>Ideas so far</h2>
        {subs.length === 0 && <div className="players-empty">Waiting for the first idea…</div>}
        {subs.map((s) => (
          <div key={s.id} className="sub"><span className="who">{s.playerName}</span><span className="what">{s.text}</span></div>
        ))}
      </div>
    </div>
  );
}
