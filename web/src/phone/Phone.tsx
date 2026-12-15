import { useRoom } from '../useRoom';

export function Phone() {
  const { room, connected } = useRoom();
  return (
    <div className="phone">
      <div className="bar"><span className="brand">FORK<b>CAST</b></span><span className="spacer" />{room?.code}</div>
      <h1>{room ? `Phase: ${room.phase}` : connected ? 'Loading…' : 'Connecting…'}</h1>
    </div>
  );
}
