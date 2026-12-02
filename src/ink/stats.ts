// Running measurements for the pen test.

export class Samples {
  private values: number[] = [];
  constructor(private readonly keep = 600) {}
  add(v: number): void {
    if (!Number.isFinite(v)) return;
    this.values.push(v);
    if (this.values.length > this.keep) this.values.shift();
  }
  get count(): number {
    return this.values.length;
  }
  average(): number | null {
    if (!this.values.length) return null;
    return this.values.reduce((a, b) => a + b, 0) / this.values.length;
  }
  /** Nearest-rank percentile, 0..100. */
  percentile(p: number): number | null {
    if (!this.values.length) return null;
    const sorted = [...this.values].sort((a, b) => a - b);
    const rank = Math.ceil((p / 100) * sorted.length) - 1;
    return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
  }
  clear(): void {
    this.values = [];
  }
}

/** Points per second over a sliding window. */
export class Rate {
  private times: number[] = [];
  constructor(private readonly windowMs = 1000) {}
  add(t: number, n = 1): void {
    for (let i = 0; i < n; i++) this.times.push(t);
    this.trim(t);
  }
  perSecond(now: number): number {
    this.trim(now);
    return Math.round((this.times.length * 1000) / this.windowMs);
  }
  private trim(now: number): void {
    while (this.times.length && now - this.times[0] > this.windowMs) this.times.shift();
  }
}
