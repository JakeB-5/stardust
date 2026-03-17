/**
 * @stardust/queue - Cron Expression Parser
 *
 * Supports standard 5-field cron (min hour dom month dow) and
 * extended 6-field (sec min hour dom month dow).
 * Also supports special strings: @yearly, @monthly, @weekly, @daily, @hourly.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type FieldRange = { min: number; max: number };

const FIELD_RANGES: Record<string, FieldRange> = {
  second: { min: 0, max: 59 },
  minute: { min: 0, max: 59 },
  hour: { min: 0, max: 23 },
  dom: { min: 1, max: 31 },
  month: { min: 1, max: 12 },
  dow: { min: 0, max: 6 },
};

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const DOW_NAMES: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

const SPECIAL_EXPRESSIONS: Record<string, string> = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

// ---------------------------------------------------------------------------
// Field parser
// ---------------------------------------------------------------------------

function resolveAlias(value: string, aliases: Record<string, number>): string {
  return value.replace(/[a-z]+/gi, (m) => {
    const n = aliases[m.toLowerCase()];
    return n !== undefined ? String(n) : m;
  });
}

function parseField(raw: string, range: FieldRange, aliases: Record<string, number> = {}): Set<number> {
  const resolved = resolveAlias(raw, aliases);
  const result = new Set<number>();

  for (const part of resolved.split(',')) {
    if (part === '*') {
      for (let i = range.min; i <= range.max; i++) result.add(i);
      continue;
    }

    // */step or range/step
    const slashIdx = part.indexOf('/');
    if (slashIdx !== -1) {
      const stepStr = part.slice(slashIdx + 1);
      const step = parseInt(stepStr, 10);
      if (isNaN(step) || step <= 0) throw new Error(`Invalid step: ${stepStr}`);

      const rangePart = part.slice(0, slashIdx);
      let start = range.min;
      let end = range.max;

      if (rangePart !== '*') {
        const dashIdx = rangePart.indexOf('-');
        if (dashIdx !== -1) {
          start = parseInt(rangePart.slice(0, dashIdx), 10);
          end = parseInt(rangePart.slice(dashIdx + 1), 10);
        } else {
          start = parseInt(rangePart, 10);
        }
      }

      for (let i = start; i <= end; i += step) result.add(i);
      continue;
    }

    // range
    const dashIdx = part.indexOf('-');
    if (dashIdx !== -1) {
      const start = parseInt(part.slice(0, dashIdx), 10);
      const end = parseInt(part.slice(dashIdx + 1), 10);
      if (isNaN(start) || isNaN(end)) throw new Error(`Invalid range: ${part}`);
      for (let i = start; i <= end; i++) result.add(i);
      continue;
    }

    // single value
    const n = parseInt(part, 10);
    if (isNaN(n)) throw new Error(`Invalid cron field value: ${part}`);
    result.add(n);
  }

  // Validate
  for (const v of result) {
    if (v < range.min || v > range.max) {
      throw new Error(`Value ${v} out of range [${range.min},${range.max}]`);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// CronExpression
// ---------------------------------------------------------------------------

export class CronExpression {
  private readonly seconds: Set<number>;
  private readonly minutes: Set<number>;
  private readonly hours: Set<number>;
  private readonly doms: Set<number>;
  private readonly months: Set<number>;
  private readonly dows: Set<number>;
  private readonly raw: string;
  private readonly hasSeconds: boolean;

  constructor(expression: string) {
    this.raw = expression.trim();

    // Handle special expressions
    const special = SPECIAL_EXPRESSIONS[this.raw.toLowerCase()];
    const expr = special ?? this.raw;

    const fields = expr.split(/\s+/);

    if (fields.length === 5) {
      this.hasSeconds = false;
      this.seconds = new Set([0]);
      this.minutes = parseField(fields[0], FIELD_RANGES.minute);
      this.hours = parseField(fields[1], FIELD_RANGES.hour);
      this.doms = parseField(fields[2], FIELD_RANGES.dom);
      this.months = parseField(fields[3], FIELD_RANGES.month, MONTH_NAMES);
      this.dows = parseField(fields[4], FIELD_RANGES.dow, DOW_NAMES);
    } else if (fields.length === 6) {
      this.hasSeconds = true;
      this.seconds = parseField(fields[0], FIELD_RANGES.second);
      this.minutes = parseField(fields[1], FIELD_RANGES.minute);
      this.hours = parseField(fields[2], FIELD_RANGES.hour);
      this.doms = parseField(fields[3], FIELD_RANGES.dom);
      this.months = parseField(fields[4], FIELD_RANGES.month, MONTH_NAMES);
      this.dows = parseField(fields[5], FIELD_RANGES.dow, DOW_NAMES);
    } else {
      throw new Error(
        `Invalid cron expression "${expression}": expected 5 or 6 fields, got ${fields.length}`,
      );
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /** Check whether the given date matches this cron expression */
  matches(date: Date): boolean {
    const month = date.getMonth() + 1; // 1-12
    const dom = date.getDate();        // 1-31
    const dow = date.getDay();         // 0-6
    const hour = date.getHours();
    const minute = date.getMinutes();
    const second = date.getSeconds();

    return (
      this.months.has(month) &&
      this.doms.has(dom) &&
      this.dows.has(dow) &&
      this.hours.has(hour) &&
      this.minutes.has(minute) &&
      this.seconds.has(second)
    );
  }

  /** Get next execution time after `from` (exclusive). Defaults to now. */
  next(from?: Date): Date {
    const start = from ? new Date(from.getTime() + 1000) : new Date();
    // Truncate to the second
    start.setMilliseconds(0);

    return this._scan(start, 1);
  }

  /** Get previous execution time before `from` (exclusive). Defaults to now. */
  prev(from?: Date): Date {
    const start = from ? new Date(from.getTime() - 1000) : new Date();
    start.setMilliseconds(0);

    return this._scan(start, -1);
  }

  /** Human-readable description */
  describe(): string {
    const parts: string[] = [];

    if (this.hasSeconds) {
      parts.push(`seconds: ${setToString(this.seconds)}`);
    }
    parts.push(`minutes: ${setToString(this.minutes)}`);
    parts.push(`hours: ${setToString(this.hours)}`);
    parts.push(`dom: ${setToString(this.doms)}`);
    parts.push(`month: ${setToString(this.months)}`);
    parts.push(`dow: ${setToString(this.dows)}`);

    return `CronExpression(${this.raw}) { ${parts.join(', ')} }`;
  }

  toString(): string {
    return this.raw;
  }

  // -------------------------------------------------------------------------
  // Internal scanning
  // -------------------------------------------------------------------------

  private _scan(from: Date, direction: 1 | -1): Date {
    const d = new Date(from);
    const limit = 366 * 24 * 60 * 60; // max 1 year of seconds
    const stepMs = direction * 1000;

    for (let i = 0; i < limit; i++) {
      if (this.matches(d)) return new Date(d);
      d.setTime(d.getTime() + stepMs);
    }

    throw new Error(`No matching date found within 1 year for expression "${this.raw}"`);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setToString(s: Set<number>): string {
  const arr = [...s].sort((a, b) => a - b);
  if (arr.length > 10) return `[${arr.slice(0, 3).join(',')},...,${arr[arr.length - 1]}]`;
  return `[${arr.join(',')}]`;
}

/** Parse and validate a cron expression string */
export function parseCron(expression: string): CronExpression {
  return new CronExpression(expression);
}
