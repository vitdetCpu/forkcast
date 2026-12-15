// One hook for both screens: the live room over Socket.IO, or the animated mock with ?mock=<phase>.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Room, Memory } from '../../shared/types';
import { toView, type ViewRoom, type ViewPhase } from './view';
import { mockRoom, MOCK_PHASES } from './mock';

export interface Info { code: string; joinUrl: string }
export interface Ack { ok: boolean; error?: string; playerId?: string; answer?: string; sources?: Memory[] }

const params = new URLSearchParams(location.search);
const mockParam = params.get('mock');
export const MOCK: ViewPhase | null =
  mockParam === null ? null : (MOCK_PHASES as string[]).includes(mockParam) ? (mockParam as ViewPhase) : 'lobby';

export function useRoom() {
  return MOCK ? useMockRoom(MOCK) : useLiveRoom();
}

function useLiveRoom() {
  const [room, setRoom] = useState<ViewRoom | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [connected, setConnected] = useState(false);
  const socket = useRef<Socket | null>(null);

  useEffect(() => {
    const s = io({ transports: ['websocket', 'polling'] });
    socket.current = s;
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    s.on('info', (i: Info) => setInfo(i));
    s.on('room', (r: Room) => setRoom(toView(r)));
    return () => { s.disconnect(); };
  }, []);

  const call = useCallback(
    (event: string, payload?: unknown) =>
      new Promise<Ack>((resolve) => {
        const s = socket.current;
        if (!s?.connected) return resolve({ ok: false, error: 'Not connected to the game' });
        s.timeout(15_000).emit(event, payload ?? {}, (err: Error | null, ack: Ack) =>
          resolve(err ? { ok: false, error: 'The game did not answer' } : ack));
      }),
    [],
  );

  return {
    room, info, connected, mock: false as const,
    next: () => call('host:next'),
    join: (name: string, playerId?: string) => call('join', { name, playerId, code: room?.code }),
    submit: (text: string) => call('submit', { text }),
    ask: async (question: string): Promise<Ack> => {
      try {
        const res = await fetch('/api/ask', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }),
        });
        return await res.json();
      } catch {
        return { ok: false, error: 'The game did not answer' };
      }
    },
  };
}

function useMockRoom(start: ViewPhase) {
  const [phase, setPhase] = useState<ViewPhase>(start);
  const [t0, setT0] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [extraPlayer, setExtraPlayer] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);

  const room = useMemo(() => {
    const r = mockRoom(phase, (now - t0) / 1000);
    if (extraPlayer) r.players[extraPlayer.id] = extraPlayer;
    return toView(r);
  }, [phase, t0, now, extraPlayer]);

  const ok = (extra: Partial<Ack> = {}): Promise<Ack> => Promise.resolve({ ok: true, ...extra });

  return {
    room,
    info: { code: room.code, joinUrl: `${location.origin}/?room=${room.code}` } as Info,
    connected: true,
    mock: true as const,
    next: () => {
      setPhase((p) => MOCK_PHASES[(MOCK_PHASES.indexOf(p) + 1) % MOCK_PHASES.length]);
      setT0(Date.now());
      return ok();
    },
    join: (name: string, playerId?: string) => {
      const id = playerId || params.get('me') || 'you';
      if (!room.players.some((p) => p.id === id)) setExtraPlayer({ id, name });
      return ok({ playerId: id });
    },
    submit: (_text: string) => ok(),
    ask: (question: string) =>
      ok({
        answer: /reaction|emoji/i.test(question)
          ? 'Tomás asked for emoji reactions in round 3. The build broke on seed.json, so it was not merged. Round 4 should keep reactions in their own component.'
          : 'Priya asked for dark mode in round 3. Round 1 dark mode broke the form styles, so the agent scoped the theme to body.dark.',
        sources: [
          { text: 'Round 1 dark mode broke the form styles.', source: 'round', ref: 'r1-4hd9' },
          { text: 'Theme lives in CSS variables on :root.', source: 'checkpoint', ref: '8a1c3e' },
        ],
      }),
  };
}

export type RoomApi = ReturnType<typeof useRoom>;
