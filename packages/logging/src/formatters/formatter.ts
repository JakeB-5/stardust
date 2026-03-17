/**
 * @stardust/logging - Base Formatter Interface
 */

import type { LogEntry } from '../types.js';

export interface Formatter {
  format(entry: LogEntry): string;
}
