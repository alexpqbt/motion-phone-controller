import { createWsTransport } from './transport';
import type { Msg } from './protocol';

class FakeWS {
  static instances: FakeWS[] = [];
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onclose: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(public url: string) { FakeWS.instances.push(this); }
  send(s: string) { this.sent.push(s); }
  close() {}
}

beforeEach(() => { FakeWS.instances = []; vi.useRealTimers(); });

test('reconnects with backoff after close', () => {
  vi.useFakeTimers();
  createWsTransport('phone', 'ws://x/ws?role=phone', FakeWS as any);
  FakeWS.instances[0].onclose!({});
  vi.advanceTimersByTime(499); expect(FakeWS.instances.length).toBe(1);
  vi.advanceTimersByTime(1);   expect(FakeWS.instances.length).toBe(2);
  FakeWS.instances[1].onclose!({});
  vi.advanceTimersByTime(999); expect(FakeWS.instances.length).toBe(2);
  vi.advanceTimersByTime(1);   expect(FakeWS.instances.length).toBe(3);
});

test('backoff resets after a successful open', () => {
  vi.useFakeTimers();
  createWsTransport('phone', 'ws://x', FakeWS as any);
  FakeWS.instances[0].onclose!({});
  vi.advanceTimersByTime(500);
  FakeWS.instances[1].readyState = 1; FakeWS.instances[1].onopen!({});
  FakeWS.instances[1].onclose!({});
  vi.advanceTimersByTime(500); expect(FakeWS.instances.length).toBe(3);
});

test('backoff caps at 5000 ms', () => {
  vi.useFakeTimers();
  createWsTransport('phone', 'ws://x', FakeWS as any);
  for (const d of [500, 1000, 2000, 4000, 5000, 5000]) {
    FakeWS.instances.at(-1)!.onclose!({});
    const n = FakeWS.instances.length;
    vi.advanceTimersByTime(d - 1); expect(FakeWS.instances.length).toBe(n);
    vi.advanceTimersByTime(1);     expect(FakeWS.instances.length).toBe(n + 1);
  }
});

test('send while closed does not throw', () => {
  const t = createWsTransport('phone', 'ws://x', FakeWS as any);
  expect(() => t.send({ type: 'ping', t: 1 })).not.toThrow();
  expect(FakeWS.instances[0].sent).toEqual([]);
});

test('send while open writes JSON', () => {
  const t = createWsTransport('phone', 'ws://x', FakeWS as any);
  FakeWS.instances[0].readyState = 1;
  t.send({ type: 'ping', t: 1 });
  expect(FakeWS.instances[0].sent).toEqual(['{"type":"ping","t":1}']);
});

test('parses incoming JSON into onMessage', () => {
  const t = createWsTransport('display', 'ws://x', FakeWS as any);
  const got: Msg[] = [];
  t.onMessage(m => got.push(m));
  FakeWS.instances.at(-1)!.onmessage!({ data: '{"type":"pong","t":5}' });
  FakeWS.instances.at(-1)!.onmessage!({ data: 'not json' });
  expect(got).toEqual([{ type: 'pong', t: 5 }]);
});

test('reports open and closed status', () => {
  vi.useFakeTimers();
  const t = createWsTransport('display', 'ws://x', FakeWS as any);
  const s: string[] = [];
  t.onStatus(x => s.push(x));
  FakeWS.instances[0].onopen!({});
  FakeWS.instances[0].onclose!({});
  expect(s).toEqual(['open', 'closed']);
});

test('does not reconnect after being replaced (close code 4000)', () => {
  vi.useFakeTimers();
  const t = createWsTransport('phone', 'ws://x', FakeWS as any);
  const s: string[] = [];
  t.onStatus(x => s.push(x));
  FakeWS.instances[0].onopen!({});
  FakeWS.instances[0].onclose!({ code: 4000 });
  vi.advanceTimersByTime(10000);
  expect(FakeWS.instances.length).toBe(1);
  expect(s).toEqual(['open', 'replaced']);
});

test('sends a keepalive ping every second while open', () => {
  vi.useFakeTimers();
  createWsTransport('display', 'ws://x', FakeWS as any);
  const ws = FakeWS.instances[0];
  ws.readyState = 1; ws.onopen!({});
  vi.advanceTimersByTime(1000);
  expect(ws.sent.map(x => JSON.parse(x).type)).toEqual(['ping']);
});

test('silent connection is dropped and reconnected after 3 s', () => {
  vi.useFakeTimers();
  const t = createWsTransport('phone', 'ws://x', FakeWS as any);
  const s: string[] = [];
  t.onStatus(x => s.push(x));
  const ws = FakeWS.instances[0];
  ws.readyState = 1; ws.onopen!({});
  vi.advanceTimersByTime(2000);
  ws.onmessage!({ data: '{"type":"pong","t":1}' });
  vi.advanceTimersByTime(2999);
  expect(s).toEqual(['open']);
  vi.advanceTimersByTime(1);
  expect(s).toEqual(['open', 'closed']);
  vi.advanceTimersByTime(500);
  expect(FakeWS.instances.length).toBe(2);
});

test('drops sends while the socket buffer is backed up', () => {
  const t = createWsTransport('phone', 'ws://x', FakeWS as any);
  const ws = FakeWS.instances[0] as any;
  ws.readyState = 1; ws.bufferedAmount = 64 * 1024;
  t.send({ type: 'ping', t: 1 });
  expect(ws.sent).toEqual([]);
});
