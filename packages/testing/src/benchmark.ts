/**
 * @stardust/testing - Benchmarking Utilities
 *
 * Micro-benchmark runner with statistical analysis.
 * Measures operations per second, mean/median/stddev/p95 latency,
 * and optional memory usage tracking.
 */

import type { BenchmarkOptions, BenchmarkResult } from './types.js';

// ---------------------------------------------------------------------------
// Statistics helpers
// ---------------------------------------------------------------------------

function mean(samples: number[]): number {
  if (samples.length === 0) return 0;
  return samples.reduce((a, b) => a + b, 0) / samples.length;
}

function median(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  }
  return sorted[mid] ?? 0;
}

function stddev(samples: number[], sampleMean: number): number {
  if (samples.length < 2) return 0;
  const variance =
    samples.reduce((acc, val) => acc + (val - sampleMean) ** 2, 0) / (samples.length - 1);
  return Math.sqrt(variance);
}

function percentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)] ?? 0;
}

// ---------------------------------------------------------------------------
// High-resolution timer
// ---------------------------------------------------------------------------

function hrNow(): number {
  // Use performance.now() for sub-ms precision in Node.js
  if (typeof performance !== 'undefined') {
    return performance.now();
  }
  return Date.now();
}

// ---------------------------------------------------------------------------
// Memory tracking
// ---------------------------------------------------------------------------

function getHeapUsed(): number | undefined {
  if (typeof process !== 'undefined' && process.memoryUsage) {
    return process.memoryUsage().heapUsed;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Single benchmark runner
// ---------------------------------------------------------------------------

/**
 * Run a benchmark for the given function.
 *
 * @example
 * const result = await benchmark('JSON.stringify', () => {
 *   JSON.stringify({ id: 1, name: 'test' });
 * });
 * console.log(`${result.opsPerSecond.toFixed(0)} ops/sec`);
 */
export async function benchmark(
  name: string,
  fn: () => unknown,
  options: BenchmarkOptions = {},
): Promise<BenchmarkResult> {
  const warmupRounds = options.warmupRounds ?? 5;
  const measureRounds = options.measureRounds ?? 100;
  const timeout = options.timeout ?? 30000;

  // Warmup
  for (let i = 0; i < warmupRounds; i++) {
    const result = fn();
    if (result instanceof Promise) await result;
  }

  // Allow GC before measuring
  if (typeof global.gc === 'function') {
    global.gc();
  }

  const heapBefore = getHeapUsed();
  const samples: number[] = [];
  const deadline = hrNow() + timeout;

  for (let i = 0; i < measureRounds; i++) {
    if (hrNow() > deadline) break;

    const start = hrNow();
    const result = fn();
    if (result instanceof Promise) await result;
    const end = hrNow();

    samples.push(end - start);
  }

  const heapAfter = getHeapUsed();

  if (samples.length === 0) {
    throw new Error(`Benchmark '${name}' collected no samples`);
  }

  const sampleMean = mean(samples);
  const sampleMedian = median(samples);
  const sampleStddev = stddev(samples, sampleMean);
  const p95 = percentile(samples, 95);
  const minMs = Math.min(...samples);
  const maxMs = Math.max(...samples);

  // ops/sec = 1000ms / mean latency in ms
  const opsPerSecond = sampleMean > 0 ? 1000 / sampleMean : Infinity;

  return {
    name,
    opsPerSecond,
    meanMs: sampleMean,
    medianMs: sampleMedian,
    stddevMs: sampleStddev,
    p95Ms: p95,
    minMs,
    maxMs,
    samples: samples.length,
    memoryDeltaBytes:
      heapBefore !== undefined && heapAfter !== undefined
        ? heapAfter - heapBefore
        : undefined,
  };
}

// ---------------------------------------------------------------------------
// Comparison table
// ---------------------------------------------------------------------------

/**
 * Run multiple benchmarks and return a comparison table.
 *
 * @example
 * const table = await benchmarkSuite('String concatenation', [
 *   { name: 'template literal', fn: () => `${a}${b}` },
 *   { name: 'Array.join', fn: () => [a, b].join('') },
 * ]);
 * printBenchmarkTable(table);
 */
export async function benchmarkSuite(
  suiteName: string,
  cases: Array<{ name: string; fn: () => unknown }>,
  options: BenchmarkOptions = {},
): Promise<{ suiteName: string; results: BenchmarkResult[]; fastest: BenchmarkResult }> {
  const results: BenchmarkResult[] = [];

  for (const { name, fn } of cases) {
    const result = await benchmark(name, fn, options);
    results.push(result);
  }

  const sorted = [...results].sort((a, b) => b.opsPerSecond - a.opsPerSecond);
  const fastest = sorted[0];

  if (!fastest) {
    throw new Error('benchmarkSuite requires at least one case');
  }

  return { suiteName, results, fastest };
}

// ---------------------------------------------------------------------------
// Table printer
// ---------------------------------------------------------------------------

/**
 * Format benchmark results as a human-readable comparison table.
 */
export function formatBenchmarkTable(
  results: BenchmarkResult[],
  options: { title?: string } = {},
): string {
  if (results.length === 0) return '(no results)';

  const sorted = [...results].sort((a, b) => b.opsPerSecond - a.opsPerSecond);
  const best = sorted[0]!;

  const header = options.title ? `\n${options.title}\n${'─'.repeat(options.title.length)}\n` : '';

  const colWidths = {
    name: Math.max(4, ...results.map((r) => r.name.length)),
    ops: 14,
    mean: 10,
    median: 10,
    stddev: 10,
    p95: 10,
    ratio: 8,
  };

  const pad = (s: string, n: number): string => s.padEnd(n);
  const rpad = (s: string, n: number): string => s.padStart(n);

  const headerRow =
    pad('Name', colWidths.name) + '  ' +
    rpad('ops/sec', colWidths.ops) + '  ' +
    rpad('mean(ms)', colWidths.mean) + '  ' +
    rpad('p50(ms)', colWidths.median) + '  ' +
    rpad('stddev', colWidths.stddev) + '  ' +
    rpad('p95(ms)', colWidths.p95) + '  ' +
    rpad('ratio', colWidths.ratio);

  const separator = '─'.repeat(headerRow.length);

  const rows = sorted.map((r) => {
    const ratio = best.opsPerSecond > 0 ? r.opsPerSecond / best.opsPerSecond : 1;
    const ratioStr = ratio === 1 ? 'fastest' : `${ratio.toFixed(2)}x`;

    return (
      pad(r.name, colWidths.name) + '  ' +
      rpad(formatOps(r.opsPerSecond), colWidths.ops) + '  ' +
      rpad(r.meanMs.toFixed(4), colWidths.mean) + '  ' +
      rpad(r.medianMs.toFixed(4), colWidths.median) + '  ' +
      rpad(r.stddevMs.toFixed(4), colWidths.stddev) + '  ' +
      rpad(r.p95Ms.toFixed(4), colWidths.p95) + '  ' +
      rpad(ratioStr, colWidths.ratio)
    );
  });

  return [header, headerRow, separator, ...rows].filter(Boolean).join('\n');
}

function formatOps(ops: number): string {
  if (!isFinite(ops)) return '∞';
  if (ops >= 1_000_000) return `${(ops / 1_000_000).toFixed(2)}M`;
  if (ops >= 1_000) return `${(ops / 1_000).toFixed(2)}K`;
  return ops.toFixed(2);
}

// ---------------------------------------------------------------------------
// BenchmarkRunner class (stateful)
// ---------------------------------------------------------------------------

/**
 * Stateful benchmark runner that accumulates results and prints a summary.
 *
 * @example
 * const runner = new BenchmarkRunner({ measureRounds: 50 });
 * runner.add('JSON.stringify', () => JSON.stringify(obj));
 * runner.add('JSON.parse', () => JSON.parse(str));
 * const results = await runner.run();
 * console.log(runner.format());
 */
export class BenchmarkRunner {
  private cases: Array<{ name: string; fn: () => unknown }> = [];
  private results: BenchmarkResult[] = [];
  private readonly options: BenchmarkOptions;

  constructor(options: BenchmarkOptions = {}) {
    this.options = options;
  }

  /**
   * Add a benchmark case.
   */
  add(name: string, fn: () => unknown): this {
    this.cases.push({ name, fn });
    return this;
  }

  /**
   * Run all added benchmarks.
   */
  async run(): Promise<BenchmarkResult[]> {
    this.results = [];
    for (const { name, fn } of this.cases) {
      const result = await benchmark(name, fn, this.options);
      this.results.push(result);
    }
    return this.results;
  }

  /**
   * Format results as a table string.
   */
  format(title?: string): string {
    return formatBenchmarkTable(this.results, { title });
  }

  /**
   * Print the comparison table to stdout.
   */
  print(title?: string): void {
    console.log(this.format(title));
  }

  /**
   * Get the fastest result.
   */
  get fastest(): BenchmarkResult | null {
    if (this.results.length === 0) return null;
    return [...this.results].sort((a, b) => b.opsPerSecond - a.opsPerSecond)[0] ?? null;
  }

  /**
   * Clear all cases and results.
   */
  reset(): this {
    this.cases = [];
    this.results = [];
    return this;
  }
}

export { mean, median, stddev, percentile };
