import type { Sample } from '../shared/protocol';

const fmt = (v: unknown): string => {
  if (typeof v === 'number') return v.toFixed(2);
  if (Array.isArray(v)) return v.map(n => (n as number).toFixed(2)).join(', ');
  const e = v as { a: number; b: number; g: number };
  return [e.a, e.b, e.g].map(n => n.toFixed(2)).join(', ');
};

/** Label/value rows for every sensor field present in a sample. */
export function flattenSample(s: Sample): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(s)) {
    if (k === 'type' || k === 'seq' || k === 't' || v == null) continue;
    if (k === 'motion') {
      for (const [mk, mv] of Object.entries(v as object)) {
        if (mv != null) rows.push([`motion.${mk}`, fmt(mv)]);
      }
      continue;
    }
    rows.push([k, fmt(v)]);
  }
  return rows;
}

/** Counts skipped sequence numbers; a backwards seq means the phone reconnected. */
export class SeqGapCounter {
  gaps = 0;
  private last: number | null = null;
  push(seq: number): void {
    if (this.last !== null && seq > this.last + 1) this.gaps += seq - this.last - 1;
    this.last = seq;
  }
}
