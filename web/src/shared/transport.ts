import type { Msg } from './protocol';

export type TransportStatus = 'open' | 'closed';

/** The only way frontend code talks to the server. M2 swaps the implementation. */
export interface Transport {
  send(m: Msg): void;
  onMessage(cb: (m: Msg) => void): void;
  onStatus(cb: (s: TransportStatus) => void): void;
}

const BACKOFF_START_MS = 500;
const BACKOFF_MAX_MS = 5000;

function defaultUrl(role: string): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws?role=${role}`;
}

export function createWsTransport(
  role: 'phone' | 'display',
  url: string = defaultUrl(role),
  WS: typeof WebSocket = WebSocket,
): Transport {
  const msgCbs: Array<(m: Msg) => void> = [];
  const statusCbs: Array<(s: TransportStatus) => void> = [];
  let ws: WebSocket;
  let backoff = BACKOFF_START_MS;

  const connect = () => {
    ws = new WS(url);
    ws.onopen = () => {
      backoff = BACKOFF_START_MS;
      statusCbs.forEach(cb => cb('open'));
    };
    ws.onmessage = (e: MessageEvent) => {
      let m: Msg;
      try { m = JSON.parse(e.data); } catch { return; }
      msgCbs.forEach(cb => cb(m));
    };
    ws.onclose = () => {
      statusCbs.forEach(cb => cb('closed'));
      setTimeout(connect, backoff);
      backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
    };
  };
  connect();

  return {
    send(m) {
      if (ws.readyState === WS.OPEN) ws.send(JSON.stringify(m));
    },
    onMessage(cb) { msgCbs.push(cb); },
    onStatus(cb) { statusCbs.push(cb); },
  };
}
