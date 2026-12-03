import type { Msg } from './protocol';

/** 'replaced': another phone took over; this transport stops reconnecting. */
export type TransportStatus = 'open' | 'closed' | 'replaced';

/** The only way frontend code talks to the server. M2 swaps the implementation. */
export interface Transport {
  send(m: Msg): void;
  onMessage(cb: (m: Msg) => void): void;
  onStatus(cb: (s: TransportStatus) => void): void;
}

const BACKOFF_START_MS = 500;
const BACKOFF_MAX_MS = 5000;
const KEEPALIVE_MS = 1000;
const SILENCE_TIMEOUT_MS = 3000;
const MAX_BUFFERED_BYTES = 16 * 1024;
const CLOSE_REPLACED = 4000;

function defaultUrl(role: string): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws?role=${role}`;
}

/**
 * WebSocket transport with reconnect backoff, a 1 s keepalive ping, and a
 * watchdog that drops a connection silent for 3 s (half-open sockets after
 * screen lock or Wi-Fi loss never fire onclose on their own).
 */
export function createWsTransport(
  role: 'phone' | 'display',
  url: string = defaultUrl(role),
  WS: typeof WebSocket = WebSocket,
): Transport {
  const msgCbs: Array<(m: Msg) => void> = [];
  const statusCbs: Array<(s: TransportStatus) => void> = [];
  const emit = (s: TransportStatus) => statusCbs.forEach(cb => cb(s));
  let ws: WebSocket;
  let backoff = BACKOFF_START_MS;
  let keepalive: ReturnType<typeof setInterval> | undefined;
  let lastHeard = 0;

  const stopTimers = () => {
    if (keepalive !== undefined) clearInterval(keepalive);
    keepalive = undefined;
  };

  const scheduleReconnect = () => {
    setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
  };

  // Abandon a socket that has gone silent; its onclose may never fire.
  const drop = () => {
    stopTimers();
    ws.onopen = ws.onmessage = ws.onclose = null;
    try { ws.close(); } catch { /* already closed */ }
    emit('closed');
    scheduleReconnect();
  };

  function connect() {
    ws = new WS(url);
    ws.onopen = () => {
      backoff = BACKOFF_START_MS;
      lastHeard = Date.now();
      emit('open');
      keepalive = setInterval(() => {
        if (Date.now() - lastHeard >= SILENCE_TIMEOUT_MS) return drop();
        send({ type: 'ping', t: performance.now() });
      }, KEEPALIVE_MS);
    };
    ws.onmessage = (e: MessageEvent) => {
      lastHeard = Date.now();
      let m: Msg;
      try { m = JSON.parse(e.data); } catch { return; }
      msgCbs.forEach(cb => cb(m));
    };
    ws.onclose = (e: CloseEvent) => {
      stopTimers();
      if (e?.code === CLOSE_REPLACED) {
        emit('replaced');
        return;
      }
      emit('closed');
      scheduleReconnect();
    };
  }

  function send(m: Msg) {
    // Latest-wins stream: while the socket is backed up, drop instead of queueing stale data.
    if (ws.readyState !== WS.OPEN || ws.bufferedAmount > MAX_BUFFERED_BYTES) return;
    ws.send(JSON.stringify(m));
  }

  connect();
  return {
    send,
    onMessage(cb) { msgCbs.push(cb); },
    onStatus(cb) { statusCbs.push(cb); },
  };
}
