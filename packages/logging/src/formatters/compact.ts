/**
 * @stardust/logging - Compact Formatter (minimal single-line output)
 */

import type { LogEntry } from '../types.js';
import type { Formatter } from './formatter.js';

export interface CompactFormatterOptions {
  /** Field separator. Defaults to ' | '. */
  separator?: string;
  /** Whether to include timestamp. Defaults to true. */
  includeTimestamp?: boolean;
  /** Whether to include logger name. Defaults to true. */
  includeName?: boolean;
}

export class CompactFormatter implements Formatter {
  private readonly separator: string;
  private readonly includeTimestamp: boolean;
  private readonly includeName: boolean;

  constructor(options: CompactFormatterOptions = {}) {
    this.separator = options.separator ?? ' | ';
    this.includeTimestamp = options.includeTimestamp ?? true;
    this.includeName = options.includeName ?? true;
  }

  format(entry: LogEntry): string {
    const parts: string[] = [];

    if (this.includeTimestamp) {
      // Short timestamp: HH:MM:SS
      const d = new Date(entry.timestamp);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      parts.push(`${hh}:${mm}:${ss}`);
    }

    parts.push(entry.levelName.toUpperCase().padEnd(5));

    if (this.includeName) {
      parts.push(entry.name);
    }

    parts.push(entry.message);

    // Merge bindings + data into a single flat object
    const extra: Record<string, unknown> = {};
    if (entry.bindings) Object.assign(extra, entry.bindings);
    if (entry.data) Object.assign(extra, entry.data);

    if (Object.keys(extra).length > 0) {
      // Compact key=value representation
      const kvPairs = Object.entries(extra)
        .map(([k, v]) => {
          if (v instanceof Error) return `${k}=${v.message}`;
          if (typeof v === 'object' && v !== null) return `${k}=${JSON.stringify(v)}`;
          return `${k}=${String(v)}`;
        })
        .join(' ');
      parts.push(kvPairs);
    }

    return parts.join(this.separator);
  }
}
