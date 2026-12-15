// S7: Ask Forkcast. The app explains its own development: a question goes to POST /api/ask
// (Cognee recall over rounds and checkpoints), and the answer shows large with its sources and
// the Entire checkpoint it came from.

import { useEffect, useRef, useState } from 'react';
import { sourceLabel } from '../ui';
import { ASK_EXAMPLES } from '../mock';
import type { Ack } from '../useRoom';
import type { Memory } from '../view';

type State =
  | { kind: 'idle' }
  | { kind: 'asking'; question: string }
  | { kind: 'answer'; question: string; answer: string; sources: Memory[]; sample: boolean }
  | { kind: 'error'; question: string; message: string };

const ULID = /\b01[0-9A-HJKMNP-TV-Z]{24}\b/;

/** The checkpoint an answer came from: a checkpoint source's ref, or an ID quoted in the answer. */
export function checkpointOf(answer: string, sources: Memory[]): string | undefined {
  return sources.find((s) => s.source === 'checkpoint' && s.ref)?.ref ?? answer.match(ULID)?.[0];
}

/** Server errors in words a room full of people can read. */
function friendly(error?: string): string {
  if (!error) return 'Forkcast could not answer that.';
  if (/memory is off/i.test(error)) return 'Memory is off on the game server, so there is nothing to ask yet.';
  if (/ask a question/i.test(error)) return 'Type a question first.';
  if (/fetch failed|ECONNREFUSED|timed? ?out|not answer/i.test(error)) return 'Memory is not reachable right now. Try again in a moment.';
  return 'Forkcast could not answer that. Try asking another way.';
}

export function Ask({ ask, onClose }: { ask: (q: string) => Promise<Ack>; onClose: () => void }) {
  const [text, setText] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const go = async (q: string) => {
    const question = q.trim();
    if (!question || state.kind === 'asking') return;
    setText(question);
    setState({ kind: 'asking', question });
    const res = await ask(question);
    if (res.ok && res.answer) {
      setState({ kind: 'answer', question, answer: res.answer, sources: res.sources ?? [], sample: !!res.sample });
    } else {
      setState({ kind: 'error', question, message: friendly(res.error) });
    }
  };

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <div className="ask" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Ask Forkcast">
        <div className="ask-head">
          <h1>🧠 Ask Forkcast</h1>
          <span className="hint">It answers from memory: past rounds, checkpoints and Snyk findings</span>
          <span className="spacer" />
          <button className="close" onClick={onClose}>Close ✕</button>
        </div>
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); go(text); }}>
          <input
            ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={300}
            placeholder="Why does the guestbook have reactions?"
          />
          <button type="submit" disabled={!text.trim() || state.kind === 'asking'}>Ask</button>
        </form>

        {state.kind === 'idle' && (
          <div className="ask-examples">
            {ASK_EXAMPLES.map((q) => <button key={q} className="example" onClick={() => go(q)}>{q}</button>)}
          </div>
        )}
        {state.kind === 'asking' && <div className="ask-wait"><span className="spinner" /> Searching memory…</div>}
        {state.kind === 'error' && <div className="ask-error">{state.message}</div>}
        {state.kind === 'answer' && <Answer {...state} />}
      </div>
    </div>
  );
}

function Answer({ answer, sources, sample }: { answer: string; sources: Memory[]; sample: boolean }) {
  const checkpoint = checkpointOf(answer, sources);
  return (
    <div className="ask-answer">
      <p className="text">{answer}</p>
      {checkpoint && (
        <div className="checkpoint"><span className="label">Checkpoint</span><code>{checkpoint}</code></div>
      )}
      {sources.length > 0 && (
        <div className="ask-sources">
          {sources.slice(0, 4).map((s, i) => (
            <div key={i} className="source-row">
              <span className={`source-tag source-${s.source}`}>{sourceLabel(s)}</span>
              <span className="text">{s.text}</span>
            </div>
          ))}
        </div>
      )}
      {sample && <div className="sample">Sample answer: the game server is not running</div>}
    </div>
  );
}
