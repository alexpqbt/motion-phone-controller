import './phone.css';
import type { Caps, Msg, SensorName } from '../shared/protocol';
import { SENSOR_NAMES } from '../shared/protocol';
import { RateCounter, RttTracker } from '../shared/stats';
import { createWsTransport } from '../shared/transport';
import { buildSample, type Latest } from './sample';
import { startSensors } from './sensors';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const startBtn = $('start');
const statusEl = $('status');
const rttEl = $('rtt');
const oriEl = $('ori');
const listEl = $('sensors');

const transport = createWsTransport('phone');
const rtt = new RttTracker();
const rates = Object.fromEntries(SENSOR_NAMES.map(n => [n, new RateCounter()])) as Record<SensorName, RateCounter>;

let caps: Caps | null = null;
let latest: Latest = {};
let seq = 0;
let wakeLock: { release(): Promise<void> } | null = null;

transport.onStatus(s => {
  statusEl.textContent =
    s === 'open' ? 'connected'
    : s === 'replaced' ? 'another phone took over — reload to reconnect'
    : 'disconnected — retrying';
  statusEl.className = s === 'open' ? 'open' : 'closed';
  if (s === 'open' && caps) transport.send(caps);
});

transport.onMessage((m: Msg) => {
  if (m.type === 'pong') rtt.add(performance.now() - m.t);
});

async function requestWakeLock() {
  try {
    wakeLock = await (navigator as any).wakeLock?.request('screen');
  } catch {
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && caps) requestWakeLock();
});

function renderList() {
  if (!caps) return;
  const now = performance.now();
  listEl.innerHTML = SENSOR_NAMES.map(n => {
    const c = caps!.sensors[n];
    const detail = c.available ? `${rates[n].hz(now)} Hz` : c.reason ?? 'unavailable';
    return `<li class="${c.available ? 'ok' : 'off'}"><span>${n}</span><span>${detail}</span></li>`;
  }).join('');
}

function loop() {
  transport.send(buildSample(seq++, performance.now(), latest));
  const o = latest.ori;
  if (o) oriEl.textContent = `α ${o.a.toFixed(1)}  β ${o.b.toFixed(1)}  γ ${o.g.toFixed(1)}`;
  requestAnimationFrame(loop);
}

function everySecond() {
  if (!caps) return;
  const now = performance.now();
  const r: Partial<Record<SensorName, number>> = {};
  for (const n of SENSOR_NAMES) if (caps.sensors[n].available) r[n] = rates[n].hz(now);
  const p50 = rtt.p50();
  const p95 = rtt.p95();
  transport.send({ type: 'stats', rates: r, rttP50: p50, rttP95: p95 });
  // Sensors that settle late update caps in place; resend so the display sees them.
  transport.send(caps);
  rttEl.textContent = Number.isNaN(p95) ? 'RTT —' : `RTT p50 ${p50.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms`;
  renderList();
}

startBtn.addEventListener('click', async () => {
  startBtn.setAttribute('disabled', '');
  startBtn.textContent = 'Starting sensors…';
  await requestWakeLock();
  try {
    await document.documentElement.requestFullscreen?.();
  } catch {
    /* fullscreen is optional */
  }
  const res = await startSensors(window, n => rates[n].tick(performance.now()));
  caps = res.caps;
  latest = res.latest;
  transport.send(caps);
  startBtn.remove();
  renderList();
  requestAnimationFrame(loop);
  setInterval(everySecond, 1000);
});

if (!window.isSecureContext) {
  statusEl.textContent = 'not a secure context — open the https:// URL';
  statusEl.className = 'closed';
}
