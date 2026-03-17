/**
 * @stardust/logging - HTTP Request/Response Logging Middleware Helper
 *
 * Framework-agnostic helper that produces structured request log data.
 * Designed to work with any HTTP framework (Express, Fastify, raw http, etc.)
 */

import type { Logger } from './logger.js';
import type { RequestLoggerOptions, RequestLogData } from './types.js';
import { getLogger } from './factory.js';
import { Redactor } from './redaction.js';

// ---------------------------------------------------------------------------
// Default sensitive header list
// ---------------------------------------------------------------------------

const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'proxy-authorization',
]);

// ---------------------------------------------------------------------------
// Types for framework-agnostic usage
// ---------------------------------------------------------------------------

export interface IncomingRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface OutgoingResponse {
  statusCode: number;
  getHeader?: (name: string) => string | number | string[] | undefined;
}

// ---------------------------------------------------------------------------
// Request logger result
// ---------------------------------------------------------------------------

export interface RequestLogger {
  /**
   * Call when request starts. Returns a finish() function to call
   * when the response is sent.
   */
  onRequest(req: IncomingRequest): (res: OutgoingResponse) => void;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createRequestLogger(options: RequestLoggerOptions = {}): RequestLogger {
  const logger: Logger = options.logger ?? getLogger('http');
  const includeHeaders = options.includeHeaders;
  const logBody = options.logBody ?? false;
  const maxBodySize = options.maxBodySize ?? 4096;
  const redactFields = options.redactFields ?? [];
  const messageTemplate = options.messageTemplate ?? '{method} {url} {statusCode} {duration}ms';

  const redactor = new Redactor({ additionalPatterns: redactFields.map((f) => new RegExp(`^${f}$`, 'i')) });

  return {
    onRequest(req: IncomingRequest): (res: OutgoingResponse) => void {
      const startTime = Date.now();

      return (res: OutgoingResponse): void => {
        const duration = Date.now() - startTime;
        const statusCode = res.statusCode;

        const data: RequestLogData = {
          method: req.method,
          url: req.url,
          statusCode,
          duration,
        };

        // Headers
        if (includeHeaders && includeHeaders.length > 0) {
          const headers: Record<string, string> = {};
          for (const headerName of includeHeaders) {
            const lower = headerName.toLowerCase();
            // Skip known sensitive headers unless explicitly requested
            if (SENSITIVE_HEADERS.has(lower)) continue;
            const val = req.headers[lower] ?? req.headers[headerName];
            if (val !== undefined) {
              headers[lower] = Array.isArray(val) ? val.join(', ') : (val as string);
            }
          }
          if (Object.keys(headers).length > 0) {
            data.headers = headers;
          }
        }

        // Body
        if (logBody && req.body !== undefined) {
          let bodyData: unknown = req.body;
          if (typeof bodyData === 'string' && bodyData.length > maxBodySize) {
            bodyData = bodyData.slice(0, maxBodySize) + '... [truncated]';
          } else if (bodyData !== null && typeof bodyData === 'object') {
            const bodyStr = JSON.stringify(bodyData);
            if (bodyStr.length > maxBodySize) {
              bodyData = { _truncated: true, _size: bodyStr.length };
            } else {
              bodyData = redactor.redact(bodyData as Record<string, unknown>);
            }
          }
          data.body = bodyData;
        }

        // Content-length
        if (res.getHeader) {
          const cl = res.getHeader('content-length');
          if (cl !== undefined) {
            data.contentLength = Number(cl);
          }
        }

        // Build message
        const message = messageTemplate
          .replace('{method}', req.method)
          .replace('{url}', req.url)
          .replace('{statusCode}', String(statusCode))
          .replace('{duration}', String(duration));

        // Choose level based on status code
        const logData: Record<string, unknown> = {
          method: data.method,
          url: data.url,
          statusCode: data.statusCode,
          duration: data.duration,
        };
        if (data.headers) logData['headers'] = data.headers;
        if (data.body !== undefined) logData['body'] = data.body;
        if (data.contentLength !== undefined) logData['contentLength'] = data.contentLength;

        if (statusCode >= 500) {
          logger.error(message, logData);
        } else if (statusCode >= 400) {
          logger.warn(message, logData);
        } else {
          logger.info(message, logData);
        }
      };
    },
  };
}
