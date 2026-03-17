/**
 * @stardust/logging - File Transport
 *
 * Writes log entries to a file with optional rotation by size or date,
 * buffered async writes, and gzip compression of rotated files.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { pipeline } from 'stream';
import { promisify } from 'util';
import type { LogEntry, TransportOptions } from '../types.js';
import { BaseTransport } from './transport.js';
import { JsonFormatter } from '../formatters/json.js';

const pipelineAsync = promisify(pipeline);

export type RotationStrategy = 'none' | 'size' | 'daily' | 'weekly';

export interface FileTransportOptions extends TransportOptions {
  /** File path to write to. Required. */
  filePath: string;
  /** Rotation strategy. Defaults to 'none'. */
  rotation?: RotationStrategy;
  /** Max file size in bytes before rotation (used with rotation='size'). Defaults to 10MB. */
  maxSize?: number;
  /** Maximum number of rotated files to retain. Defaults to 7. */
  maxFiles?: number;
  /** Whether to gzip rotated files. Defaults to false. */
  compress?: boolean;
  /** Write buffer flush interval in ms. Defaults to 1000. */
  flushInterval?: number;
  /** Write buffer max size in bytes. Defaults to 64KB. */
  bufferSize?: number;
}

export class FileTransport extends BaseTransport {
  protected readonly _filePath: string;
  protected readonly _rotation: RotationStrategy;
  protected readonly _maxSize: number;
  protected readonly _maxFiles: number;
  protected readonly _compress: boolean;
  protected readonly _flushInterval: number;
  protected readonly _bufferSize: number;

  private _buffer: string[] = [];
  private _bufferBytes = 0;
  private _flushTimer: ReturnType<typeof setInterval> | null = null;
  private _currentSize = 0;
  private _currentDate: string;
  private _writing = false;
  private _stream: fs.WriteStream | null = null;
  private readonly _formatter: import('../formatters/formatter.js').Formatter;

  constructor(options: FileTransportOptions) {
    super(options);
    this._filePath = options.filePath;
    this._rotation = options.rotation ?? 'none';
    this._maxSize = options.maxSize ?? 10 * 1024 * 1024; // 10 MB
    this._maxFiles = options.maxFiles ?? 7;
    this._compress = options.compress ?? false;
    this._flushInterval = options.flushInterval ?? 1000;
    this._bufferSize = options.bufferSize ?? 64 * 1024; // 64 KB
    this._formatter = options.formatter ?? new JsonFormatter();
    this._currentDate = this._getDateString();

    this._ensureDirectory();
    this._openStream();
    this._startFlushTimer();
  }

  log(entry: LogEntry): void {
    if (!this.isLevelEnabled(entry.level)) return;

    const line = this._formatter.format(entry) + '\n';
    this._buffer.push(line);
    this._bufferBytes += Buffer.byteLength(line, 'utf8');

    if (this._bufferBytes >= this._bufferSize) {
      void this._writeBuffer();
    }
  }

  async flush(): Promise<void> {
    await this._writeBuffer();
  }

  async close(): Promise<void> {
    if (this._flushTimer) {
      clearInterval(this._flushTimer);
      this._flushTimer = null;
    }
    await this._writeBuffer();
    await this._closeStream();
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  protected _ensureDirectory(): void {
    const dir = path.dirname(this._filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  protected _openStream(): void {
    this._stream = fs.createWriteStream(this._filePath, { flags: 'a', encoding: 'utf8' });
    // Track current file size
    try {
      const stat = fs.statSync(this._filePath);
      this._currentSize = stat.size;
    } catch {
      this._currentSize = 0;
    }
  }

  private _startFlushTimer(): void {
    this._flushTimer = setInterval(() => {
      void this._writeBuffer();
    }, this._flushInterval);
    if (this._flushTimer.unref) {
      this._flushTimer.unref();
    }
  }

  private async _writeBuffer(): Promise<void> {
    if (this._buffer.length === 0 || this._writing) return;
    this._writing = true;

    const lines = this._buffer.splice(0);
    this._bufferBytes = 0;

    const chunk = lines.join('');
    const chunkBytes = Buffer.byteLength(chunk, 'utf8');

    // Check rotation before writing
    await this._checkRotation(chunkBytes);

    await new Promise<void>((resolve, reject) => {
      if (!this._stream) {
        reject(new Error('Stream not open'));
        return;
      }
      this._stream.write(chunk, 'utf8', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    this._currentSize += chunkBytes;
    this._writing = false;
  }

  protected async _checkRotation(incomingBytes: number): Promise<void> {
    if (this._rotation === 'none') return;

    if (this._rotation === 'size') {
      if (this._currentSize + incomingBytes > this._maxSize) {
        await this._rotate();
      }
    } else if (this._rotation === 'daily' || this._rotation === 'weekly') {
      const currentDate = this._getDateString();
      if (currentDate !== this._currentDate) {
        this._currentDate = currentDate;
        await this._rotate();
      }
    }
  }

  protected async _rotate(): Promise<void> {
    await this._closeStream();

    const rotatedPath = this._buildRotatedPath();
    try {
      fs.renameSync(this._filePath, rotatedPath);
    } catch {
      // File might not exist yet
    }

    if (this._compress) {
      await this._compressFile(rotatedPath);
    }

    await this._cleanupOldFiles();
    this._openStream();
    this._currentSize = 0;
  }

  protected _buildRotatedPath(): string {
    const ext = path.extname(this._filePath);
    const base = this._filePath.slice(0, -ext.length || this._filePath.length);
    const ts = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
    return `${base}.${ts}${ext}`;
  }

  private async _compressFile(filePath: string): Promise<void> {
    const gzPath = filePath + '.gz';
    try {
      await pipelineAsync(
        fs.createReadStream(filePath),
        zlib.createGzip(),
        fs.createWriteStream(gzPath),
      );
      fs.unlinkSync(filePath);
    } catch {
      // Ignore compression errors; keep the uncompressed file
    }
  }

  protected async _cleanupOldFiles(): Promise<void> {
    const dir = path.dirname(this._filePath);
    const base = path.basename(this._filePath, path.extname(this._filePath));

    let files: string[];
    try {
      files = fs.readdirSync(dir).filter((f) => f.startsWith(base) && f !== path.basename(this._filePath));
    } catch {
      return;
    }

    // Sort oldest first
    files.sort();

    const toDelete = files.slice(0, Math.max(0, files.length - (this._maxFiles - 1)));
    for (const f of toDelete) {
      try {
        fs.unlinkSync(path.join(dir, f));
      } catch {
        // Ignore
      }
    }
  }

  private async _closeStream(): Promise<void> {
    return new Promise<void>((resolve) => {
      if (!this._stream) {
        resolve();
        return;
      }
      this._stream.end(() => resolve());
      this._stream = null;
    });
  }

  protected _getDateString(): string {
    const d = new Date();
    if (this._rotation === 'weekly') {
      // ISO week
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(d);
      monday.setDate(diff);
      return monday.toISOString().slice(0, 10);
    }
    return d.toISOString().slice(0, 10);
  }
}
