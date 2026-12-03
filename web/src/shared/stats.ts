/** Nearest-rank percentile. NaN for an empty array. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

/** Counts events in the last 1000 ms. */
export class RateCounter {
  private times: number[] = [];
  tick(now: number): void {
    this.times.push(now);
  }
  hz(now: number): number {
    while (this.times.length && this.times[0] < now - 1000) this.times.shift();
    return this.times.length;
  }
}

/** Keeps the last 60 round-trip times. */
export class RttTracker {
  private values: number[] = [];
  add(ms: number): void {
    this.values.push(ms);
    if (this.values.length > 60) this.values.shift();
  }
  p50(): number { return percentile(this.values, 50); }
  p95(): number { return percentile(this.values, 95); }
}
