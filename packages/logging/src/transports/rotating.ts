/**
 * @stardust/logging - Rotating File Transport
 *
 * Extends FileTransport with explicit rotation strategy configuration
 * and automatic cleanup of old rotated files.
 */

import type { TransportOptions } from '../types.js';
import { FileTransport, type FileTransportOptions, type RotationStrategy } from './file.js';

export interface RotatingFileTransportOptions extends FileTransportOptions {
  /**
   * Rotation strategy.
   * - 'size'   : rotate when file exceeds maxSize
   * - 'daily'  : rotate at midnight each day
   * - 'weekly' : rotate at start of each ISO week
   * Defaults to 'daily'.
   */
  rotation?: RotationStrategy;
}

export class RotatingFileTransport extends FileTransport {
  constructor(options: RotatingFileTransportOptions) {
    super({
      ...options,
      rotation: options.rotation ?? 'daily',
    });
  }

  /**
   * Trigger a manual rotation immediately.
   */
  async rotate(): Promise<void> {
    await this._rotate();
  }

  /**
   * Return current rotation strategy.
   */
  get strategy(): RotationStrategy {
    return this._rotation;
  }
}
