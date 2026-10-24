import 'server-only';

/**
 * Observability — structured logs and metrics.
 *
 * Two rules this module keeps:
 *
 *  - Every log line is one JSON object, so a shipper can parse it without a
 *    regex, and every line carries the request id that produced it.
 *  - Nothing here invents a number. A counter or a timing is published only
 *    after the event it describes actually happened.
 *
 * The registry is process-local on purpose: a single server keeps its own
 * numbers. A multi-instance deployment should scrape `/api/metrics` from each
 * instance and aggregate at the collector.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogFields {
  [key: string]: unknown;
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function minLevel(): number {
  const raw = (process.env.CINEXA_LOG_LEVEL ?? 'info').trim().toLowerCase();
  return LEVEL_ORDER[raw as LogLevel] ?? LEVEL_ORDER.info;
}

function serialise(value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function') return '[function]';
  return value;
}

/** Write one structured log line. */
export function log(level: LogLevel, event: string, fields: LogFields = {}): void {
  if (LEVEL_ORDER[level] < minLevel()) return;
  const record: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  };
  let line: string;
  try {
    line = JSON.stringify(record, (_key, value) => serialise(value));
  } catch {
    line = JSON.stringify({ ts: record.ts, level, event, note: 'fields were not serialisable' });
  }
  if (level === 'error') console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (event: string, fields?: LogFields) => log('debug', event, fields),
  info: (event: string, fields?: LogFields) => log('info', event, fields),
  warn: (event: string, fields?: LogFields) => log('warn', event, fields),
  error: (event: string, fields?: LogFields) => log('error', event, fields),
};

// --- Metrics ----------------------------------------------------------------

export type MetricLabels = Record<string, string | number>;

interface CounterEntry {
  name: string;
  help: string;
  values: Map<string, number>;
}

interface HistogramValue {
  count: number;
  sum: number;
  max: number;
  buckets: number[];
}

interface HistogramEntry {
  name: string;
  help: string;
  values: Map<string, HistogramValue>;
}

/** Bucket boundaries in milliseconds. */
export const DURATION_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

interface MetricsState {
  counters: Map<string, CounterEntry>;
  histograms: Map<string, HistogramEntry>;
}

const globalRef = globalThis as unknown as { __cinexaMetrics?: MetricsState };

function state(): MetricsState {
  return (globalRef.__cinexaMetrics ??= { counters: new Map(), histograms: new Map() });
}

function labelKey(labels: MetricLabels | undefined): string {
  if (!labels) return '';
  return Object.keys(labels)
    .sort()
    .map((key) => `${key}=${String(labels[key])}`)
    .join(',');
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function renderLabels(key: string): string {
  if (!key) return '';
  const parts = key
    .split(',')
    .filter(Boolean)
    .map((pair) => {
      const index = pair.indexOf('=');
      if (index === -1) return pair;
      return `${pair.slice(0, index)}="${escapeLabel(pair.slice(index + 1))}"`;
    });
  return parts.length ? `{${parts.join(',')}}` : '';
}

/** Increment a counter. Repeated calls with the same labels accumulate. */
export function increment(name: string, labels?: MetricLabels, help = name): void {
  const registry = state().counters;
  let entry = registry.get(name);
  if (!entry) {
    entry = { name, help, values: new Map() };
    registry.set(name, entry);
  }
  const key = labelKey(labels);
  entry.values.set(key, (entry.values.get(key) ?? 0) + 1);
}

/** Record a duration in milliseconds. */
export function observe(name: string, milliseconds: number, labels?: MetricLabels, help = name): void {
  const registry = state().histograms;
  let entry = registry.get(name);
  if (!entry) {
    entry = { name, help, values: new Map() };
    registry.set(name, entry);
  }
  const key = labelKey(labels);
  let value = entry.values.get(key);
  if (!value) {
    value = { count: 0, sum: 0, max: 0, buckets: DURATION_BUCKETS_MS.map(() => 0) };
    entry.values.set(key, value);
  }
  value.count += 1;
  value.sum += milliseconds;
  value.max = Math.max(value.max, milliseconds);
  DURATION_BUCKETS_MS.forEach((bound, index) => {
    if (milliseconds <= bound) value.buckets[index] = (value.buckets[index] ?? 0) + 1;
  });
}

export interface MetricsSnapshot {
  counters: Array<{ name: string; help: string; labels: MetricLabels; value: number }>;
  histograms: Array<{
    name: string;
    help: string;
    labels: MetricLabels;
    count: number;
    sum: number;
    max: number;
  }>;
}

function parseLabels(key: string): MetricLabels {
  if (!key) return {};
  const labels: MetricLabels = {};
  for (const pair of key.split(',')) {
    const index = pair.indexOf('=');
    if (index === -1) continue;
    labels[pair.slice(0, index)] = pair.slice(index + 1);
  }
  return labels;
}

/** A plain-object view of the registry, for the diagnostics panel. */
export function metricsSnapshot(): MetricsSnapshot {
  const registry = state();
  const counters: MetricsSnapshot['counters'] = [];
  for (const entry of registry.counters.values()) {
    for (const [key, value] of entry.values.entries()) {
      counters.push({ name: entry.name, help: entry.help, labels: parseLabels(key), value });
    }
  }
  const histograms: MetricsSnapshot['histograms'] = [];
  for (const entry of registry.histograms.values()) {
    for (const [key, value] of entry.values.entries()) {
      histograms.push({
        name: entry.name,
        help: entry.help,
        labels: parseLabels(key),
        count: value.count,
        sum: Number(value.sum.toFixed(2)),
        max: Number(value.max.toFixed(2)),
      });
    }
  }
  return { counters, histograms };
}

/** Prometheus text exposition (version 0.0.4). */
export function prometheusText(): string {
  const registry = state();
  const lines: string[] = [];

  for (const entry of registry.counters.values()) {
    lines.push(`# HELP ${entry.name} ${entry.help}`);
    lines.push(`# TYPE ${entry.name} counter`);
    for (const [key, value] of entry.values.entries()) {
      lines.push(`${entry.name}${renderLabels(key)} ${value}`);
    }
  }

  for (const entry of registry.histograms.values()) {
    lines.push(`# HELP ${entry.name} ${entry.help}`);
    lines.push(`# TYPE ${entry.name} histogram`);
    for (const [key, value] of entry.values.entries()) {
      const labels = renderLabels(key);
      const labelBody = labels ? labels.slice(1, -1) : '';
      DURATION_BUCKETS_MS.forEach((bound, index) => {
        const bucketLabels = labelBody ? `${labelBody},le="${bound}"` : `le="${bound}"`;
        lines.push(`${entry.name}_bucket{${bucketLabels}} ${value.buckets[index]}`);
      });
      const infLabels = labelBody ? `${labelBody},le="+Inf"` : 'le="+Inf"';
      lines.push(`${entry.name}_bucket{${infLabels}} ${value.count}`);
      lines.push(`${entry.name}_sum${labels} ${Number(value.sum.toFixed(3))}`);
      lines.push(`${entry.name}_count${labels} ${value.count}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

/** Test helper: forget every counter and timing. */
export function resetMetrics(): void {
  const registry = state();
  registry.counters.clear();
  registry.histograms.clear();
}
