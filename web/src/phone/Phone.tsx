// Judge's phone: join with a name, send an idea, follow your request's build, then open the preview.
// Mock: /?mock=build&me=p1 (p1..p6 are the mock players).

import { useEffect, useState } from 'react';
import { useRoom, MOCK, type RoomApi } from '../useRoom';
import { statusLabel, StatusIcon, isWorking, useSecondsLeft, clock, sourceLabel } from '../ui';
import type { Card, ViewRoom } from '../view';

const KEY = 'forkcast:player';
const EXAMPLES = [
  'Confetti when someone signs',
  'Dark mode toggle',
  'Emoji reactions on messages',
  'A counter of signatures today',
  'Bigger, bolder header',
  'Sort newest first',
];

type Me = { playerId: string; name: string };

function loadMe(): Me | null {
  const me = new URLSearchParams(location.search).get('me');
  if (MOCK && me) return { playerId: me, name: me };
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
function saveMe(me: Me) {
  try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode: rejoin next time */ }
}

export function Phone() {
  const api = useRoom();
  const { room, connected } = api;
  const [me, setMe] = useState<Me | null>(loadMe);

  // Rebind this socket to the stored player after a reload or reconnect.
  useEffect(() => {
    if (me && connected && !api.mock) api.join(me.name, me.playerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  const name = me && room ? room.players.find((p) => p.id === me.playerId)?.name ?? me.name : me?.name;

  return (
    <div className="phone">
      <div className="bar">
        <span className="brand">FORK<b>CAST</b></span>
        <span className="spacer" />
        {[name, room && `Room ${room.code}`].filter(Boolean).join(' · ')}
      </div>
      {!room ? (
        <h1>{connected ? 'Loading…' : 'Connecting to the game…'}</h1>
      ) : !me ? (
        <Join api={api} onJoined={(m) => { saveMe(m); setMe(m); }} />
      ) : (
        <Playing api={api} room={room} me={me} />
      )}
    </div>
  );
}

function Join({ api, onJoined }: { api: RoomApi; onJoined: (m: Me) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy(true); setError('');
    const res = await api.join(n);
    setBusy(false);
    if (res.ok && res.playerId) onJoined({ playerId: res.playerId, name: n });
    else setError(res.error || 'Could not join. Try again.');
  };
  return (
    <>
      <h1>Steer the app on the big screen.</h1>
      <p>Send an idea. An AI agent builds it live, and it gets merged into the app.</p>
      <input
        className="field" placeholder="Your name" maxLength={24} autoFocus value={name}
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()}
      />
      <button className="btn" disabled={!name.trim() || busy} onClick={go}>{busy ? 'Joining…' : 'Join'}</button>
      {error && <div className="error">{error}</div>}
    </>
  );
}

function Playing({ api, room, me }: { api: RoomApi; room: ViewRoom; me: Me }) {
  const mine = room.cards.filter((c) => c.playerId === me.playerId);
  switch (room.phase) {
    case 'lobby':
      return (
        <>
          <div className="big-icon">👋</div>
          <h1 className="center">You're in.</h1>
          <p className="center">Watch the big screen. When the timer starts, send your idea from here.</p>
        </>
      );
    case 'submit':
      return <SubmitIdea api={api} room={room} me={me} />;
    case 'build':
      return mine.length ? <>{mine.map((c) => <Progress key={c.id} card={c} />)}</> : <Watching text="No idea from you this round. Watch the agents build on the big screen." />;
    case 'merge':
      return <Merged room={room} mine={mine} />;
  }
}

function Watching({ text }: { text: string }) {
  return (<><div className="big-icon">📺</div><p className="center">{text}</p></>);
}

function SubmitIdea({ api, room, me }: { api: RoomApi; room: ViewRoom; me: Me }) {
  const left = useSecondsLeft(room.phaseEndsAt);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const already = room.submissions.find((s) => s.playerId === me.playerId);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setBusy(true); setError('');
    const res = await api.submit(t);
    setBusy(false);
    if (res.ok) { setSent(t); setText(''); } else setError(res.error || 'Could not send. Try again.');
  };

  const done = sent ?? already?.text;
  if (done) {
    return (
      <>
        <div className="big-icon">🚀</div>
        <h1 className="center">Sent.</h1>
        <div className="panel"><div className="quote">“{done}”</div></div>
        <p className="center">An agent starts building it when the timer ends{left !== null ? ` (${clock(left)})` : ''}.</p>
      </>
    );
  }

  return (
    <>
      <h1>What should this app do next?</h1>
      {left !== null && <p>{clock(left)} left</p>}
      <textarea
        className="field" maxLength={140} placeholder="Something you'd see on screen" value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="chips">
        {EXAMPLES.map((ex) => <button key={ex} className="chip" onClick={() => setText(ex)}>{ex}</button>)}
      </div>
      <button className="btn" disabled={!text.trim() || busy} onClick={send}>{busy ? 'Sending…' : 'Send idea'}</button>
      {error && <div className="error">{error}</div>}
    </>
  );
}

function Progress({ card }: { card: Card }) {
  const steps = card.ticker.slice(-4);
  return (
    <div className={`panel tone-${card.tone}`}>
      <div className="quote">“{card.prompt}”</div>
      <div className="status"><StatusIcon card={card} /> {statusLabel(card)}{card.prNumber ? ` · #${card.prNumber}` : ''}</div>
      {card.memories.map((m, i) => (
        <div key={i} className="mem">🧠 {m.text}<br /><small>from a {sourceLabel(m)}</small></div>
      ))}
      {isWorking(card) && steps.length > 0 && (
        <div className="steps">
          {steps.map((s, i) => <div key={i} className={i === steps.length - 1 ? 'now' : ''}>{i === steps.length - 1 ? '▸ ' : '✓ '}{s}</div>)}
        </div>
      )}
      {card.previewUrl && <a className="btn" href={card.previewUrl} target="_blank" rel="noreferrer" style={{ textAlign: 'center', textDecoration: 'none' }}>Open your preview</a>}
      {(card.status === 'broken' || card.status === 'failed') && <p>This one didn't make it. The agents will remember why next round.</p>}
    </div>
  );
}

function Merged({ room, mine }: { room: ViewRoom; mine: Card[] }) {
  const url = room.merge.previewUrl ?? '/preview/main/';
  const done = room.merge.status === 'done';
  return (
    <>
      {mine.map((c) => {
        const outcome = c.merge?.outcome;
        const msg = c.status === 'merged'
          ? (outcome === 'conflict' ? 'Merged, after resolving a conflict' : 'Merged into the app')
          : outcome === 'merging' ? 'Merging now…'
          : c.prNumber ? 'Waiting its turn to merge.' : "Not merged: the build didn't pass.";
        return (
          <div key={c.id} className={`panel tone-${c.tone}`}>
            <div className="quote">“{c.prompt}”</div>
            <div className="status"><StatusIcon card={c} /> {msg}</div>
            {c.merge?.note && <p>{c.merge.note}</p>}
          </div>
        );
      })}
      {!mine.length && <Watching text="The main agent is merging everyone's features into the app." />}
      {done
        ? <a className="btn" href={url} target="_blank" rel="noreferrer" style={{ textAlign: 'center', textDecoration: 'none' }}>Open the merged app</a>
        : <button className="btn secondary" disabled>Merged app opens when every PR is in</button>}
    </>
  );
}
