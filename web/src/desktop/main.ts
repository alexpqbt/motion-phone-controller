import './desktop.css';
import type { Caps, Msg, Quat, Sample, Stats } from '../shared/protocol';
import { SENSOR_NAMES } from '../shared/protocol';
import { RateCounter, RttTracker } from '../shared/stats';
import { createWsTransport } from '../shared/transport';
import { applyOffset, headingOffset, orientationSource, sampleToQuat, type OrientationSource } from './orientation';
import { flattenSample, SeqGapCounter } from './panels';
import { createScene } from './scene';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const scene = createScene($<HTMLCanvasElement>('view'));
const transport = createWsTransport('display');
const msgRate = new RateCounter();
const displayRtt = new RttTracker();
let gaps = new SeqGapCounter();

let offset: Quat = [0, 0, 0, 1];
let raw: Quat | null = null;
// Heading is aligned automatically on the first pose after the phone connects.
let aligned = false;
let lastSample: Sample | null = null;
let phoneStats: Stats | null = null;

const ms = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '—' : `${v.toFixed(1)} ms`);
const rows = (pairs: Array<[string, string, string?]>) =>
  pairs.map(([k, v, cls]) => `<tr class="${cls ?? ''}"><td>${k}</td><td>${v}</td></tr>`).join('');

function setBadge(id: string, ok: boolean, text: string) {
  const el = $(id);
  el.textContent = text;
  el.className = ok ? 'ok' : 'bad';
}

function renderCaps(c: Caps) {
  $('caps').innerHTML = rows(
    SENSOR_NAMES.map(n => {
      const s = c.sensors[n];
      if (!s?.available) return [n, s?.reason ?? 'unavailable', 'off'];
      const hz = phoneStats?.rates[n];
      return [n, hz != null ? `${hz} Hz` : 'available', 'ok'];
    }),
  );
}

let lastCaps: Caps | null = null;

const SOURCE_LABELS: Record<OrientationSource, string> = {
  relQuat: 'orientation sensor',
  ori: 'deviceorientation',
  oriAbs: 'deviceorientation (absolute)',
  tilt: 'tilt only — no gyroscope, turning is not detected',
};
let shownSource: OrientationSource | null | undefined;
function showSource(src: OrientationSource | null) {
  if (src === shownSource) return;
  shownSource = src;
  const el = $('source');
  el.textContent = src ? SOURCE_LABELS[src] : 'no orientation data';
  el.className = src === null ? 'bad' : src === 'tilt' ? 'warn' : 'ok';
}

transport.onStatus(s => setBadge('server', s === 'open', s === 'open' ? 'connected' : 'disconnected — retrying'));

transport.onMessage((m: Msg) => {
  switch (m.type) {
    case 'sample': {
      const now = performance.now();
      msgRate.tick(now);
      gaps.push(m.seq);
      lastSample = m;
      showSource(orientationSource(m));
      const q = sampleToQuat(m);
      if (q) {
        raw = q;
        if (!aligned) {
          offset = headingOffset(q);
          aligned = true;
        }
        scene.setTarget(applyOffset(offset, q));
      }
      break;
    }
    case 'caps':
      lastCaps = m;
      renderCaps(m);
      break;
    case 'stats':
      phoneStats = m;
      if (lastCaps) renderCaps(lastCaps);
      break;
    case 'phone':
      setBadge('phone', m.connected, m.connected ? 'connected' : 'not connected');
      if (!m.connected) {
        gaps = new SeqGapCounter();
        phoneStats = null;
        aligned = false;
      }
      break;
    case 'pong':
      displayRtt.add(performance.now() - m.t);
      break;
  }
});

function doRecenter() {
  if (!raw) return;
  offset = headingOffset(raw);
  scene.setTarget(applyOffset(offset, raw));
}
$('recenter').addEventListener('click', doRecenter);
window.addEventListener('keydown', e => {
  if (e.code === 'Space') {
    e.preventDefault();
    doRecenter();
  }
});

const smooth = $<HTMLInputElement>('smooth');
const applySmoothing = () => {
  const f = Number(smooth.value);
  scene.setSmoothing(f);
  $('smoothVal').textContent = f.toFixed(2);
};
smooth.addEventListener('input', applySmoothing);
applySmoothing();

fetch('/api/info')
  .then(r => r.json())
  .then((info: { phoneUrl: string }) => ($('phoneUrl').textContent = info.phoneUrl))
  .catch(() => ($('phoneUrl').textContent = 'server unavailable'));

setInterval(() => {
  const now = performance.now();
  const pp95 = phoneStats?.rttP95;
  const dp95 = displayRtt.p95();
  const est = pp95 != null && !Number.isNaN(pp95) && !Number.isNaN(dp95) ? (pp95 + dp95) / 2 : NaN;
  $('latency').innerHTML = rows([
    ['phone RTT p50 / p95', `${ms(phoneStats?.rttP50)} / ${ms(pp95)}`],
    ['display RTT p50 / p95', `${ms(displayRtt.p50())} / ${ms(dp95)}`],
    ['est. transport latency (p95)', ms(est)],
    ['messages', `${msgRate.hz(now)} Hz`],
    ['seq gaps', String(gaps.gaps)],
  ]);
}, 1000);

function frame() {
  if (lastSample) $('values').innerHTML = rows(flattenSample(lastSample));
  scene.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
