/**
 * @stardust/logging - JSON Formatter
 */

import type { LogEntry } from '../types.js';
import type { Formatter } from './formatter.js';
import { serializeEntry, serializeError } from '../entry.js';

export interface JsonFormatterOptions {
  /** Whether to pretty-print output */
  pretty?: boolean;
  /** Indentation spaces for pretty print */
  indent?: number;
}

export class JsonFormatter implements Formatter {
  private readonly pretty: boolean;
  private readonly indent: number;

  constructor(options: JsonFormatterOptions = {}) {
    this.pretty = options.pretty ?? false;
    this.indent = options.indent ?? 2;
  }

  format(entry: LogEntry): string {
    const obj = serializeEntry(entry);

    if (this.pretty) {
      return JSON.stringify(obj, this._replacer, this.indent);
    }

    return JSON.stringify(obj, this._replacer);
  }

  private _replacer(_key: string, value: unknown): unknown {
    if (value instanceof Error) {
      return serializeError(value);
    }
    if (typeof value === 'bigint') {
      return value.toString();
    }
    if (value instanceof Map) {
      return Object.fromEntries(value);
    }
    if (value instanceof Set) {
      return Array.from(value);
    }
    return value;
  }
}
