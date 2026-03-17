/**
 * @stardust/cache - Serialization
 *
 * Provides Serializer interface and JsonSerializer with full support for
 * Date, Buffer, Map, Set, undefined, BigInt, RegExp, and circular references.
 */

// ---------------------------------------------------------------------------
// Serializer interface
// ---------------------------------------------------------------------------

export interface Serializer {
  /** Serialize a value to a string (or Buffer for binary formats). */
  serialize(value: unknown): string | Buffer;
  /** Deserialize back to the original value. */
  deserialize<T>(data: string | Buffer): T;
}

// ---------------------------------------------------------------------------
// Tagged value representation for JSON transport
// ---------------------------------------------------------------------------

type Tagged =
  | { __t: 'Date'; v: string }
  | { __t: 'Buffer'; v: string }
  | { __t: 'Map'; v: [unknown, unknown][] }
  | { __t: 'Set'; v: unknown[] }
  | { __t: 'undefined' }
  | { __t: 'BigInt'; v: string }
  | { __t: 'RegExp'; v: { source: string; flags: string } }
  | { __t: 'NaN' }
  | { __t: 'Infinity'; v: 1 | -1 };

// ---------------------------------------------------------------------------
// JsonSerializer
// ---------------------------------------------------------------------------

export interface JsonSerializerOptions {
  /** If true, pretty-print JSON (useful for debugging). Default: false */
  pretty?: boolean;
}

export class JsonSerializer implements Serializer {
  private readonly pretty: boolean;

  constructor(options: JsonSerializerOptions = {}) {
    this.pretty = options.pretty ?? false;
  }

  serialize(value: unknown): string {
    const replaced = this.replaceSpecial(value, new WeakSet());
    return this.pretty ? JSON.stringify(replaced, null, 2) : JSON.stringify(replaced);
  }

  deserialize<T>(data: string | Buffer): T {
    const raw = typeof data === 'string' ? data : data.toString('utf8');
    const parsed: unknown = JSON.parse(raw);
    return this.restoreSpecial(parsed) as T;
  }

  // ---------------------------------------------------------------------------
  // Private: replacer (handles special types, detects circular refs)
  // ---------------------------------------------------------------------------

  private replaceSpecial(value: unknown, seen: WeakSet<object>): unknown {
    if (value === null) return null;
    if (value === undefined) return { __t: 'undefined' } satisfies Tagged;
    if (typeof value === 'bigint') return { __t: 'BigInt', v: value.toString() } satisfies Tagged;
    if (typeof value !== 'object' && typeof value !== 'function') {
      // Primitive: handle NaN and ±Infinity specially since JSON.stringify maps them to null
      if (typeof value === 'number') {
        if (Number.isNaN(value)) return { __t: 'NaN' } satisfies Tagged;
        if (value === Infinity) return { __t: 'Infinity', v: 1 } satisfies Tagged;
        if (value === -Infinity) return { __t: 'Infinity', v: -1 } satisfies Tagged;
      }
      return value;
    }

    if (typeof value === 'function') return undefined; // drop functions

    // Circular reference guard
    if (seen.has(value as object)) {
      throw new TypeError('JsonSerializer: circular reference detected');
    }
    seen.add(value as object);

    try {
      if (value instanceof Date) {
        return { __t: 'Date', v: value.toISOString() } satisfies Tagged;
      }
      if (Buffer.isBuffer(value)) {
        return { __t: 'Buffer', v: (value as Buffer).toString('base64') } satisfies Tagged;
      }
      if (value instanceof RegExp) {
        return {
          __t: 'RegExp',
          v: { source: value.source, flags: value.flags },
        } satisfies Tagged;
      }
      if (value instanceof Map) {
        return {
          __t: 'Map',
          v: [...(value as Map<unknown, unknown>).entries()].map(([k, v]) => [
            this.replaceSpecial(k, seen),
            this.replaceSpecial(v, seen),
          ]),
        } satisfies Tagged;
      }
      if (value instanceof Set) {
        return {
          __t: 'Set',
          v: [...(value as Set<unknown>)].map((v) => this.replaceSpecial(v, seen)),
        } satisfies Tagged;
      }
      if (Array.isArray(value)) {
        return (value as unknown[]).map((v) => this.replaceSpecial(v, seen));
      }

      // Plain object
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value as object)) {
        const replaced = this.replaceSpecial((value as Record<string, unknown>)[key], seen);
        if (replaced !== undefined) {
          out[key] = replaced;
        }
      }
      return out;
    } finally {
      seen.delete(value as object);
    }
  }

  // ---------------------------------------------------------------------------
  // Private: restorer
  // ---------------------------------------------------------------------------

  private restoreSpecial(value: unknown): unknown {
    if (value === null || typeof value !== 'object') return value;

    const tagged = value as Partial<Tagged> & Record<string, unknown>;

    if (typeof tagged.__t === 'string') {
      switch (tagged.__t) {
        case 'Date':
          return new Date(tagged.v as string);
        case 'Buffer':
          return Buffer.from(tagged.v as string, 'base64');
        case 'Map': {
          const m = new Map<unknown, unknown>();
          for (const [k, v] of tagged.v as [unknown, unknown][]) {
            m.set(this.restoreSpecial(k), this.restoreSpecial(v));
          }
          return m;
        }
        case 'Set':
          return new Set((tagged.v as unknown[]).map((v) => this.restoreSpecial(v)));
        case 'undefined':
          return undefined;
        case 'BigInt':
          return BigInt(tagged.v as string);
        case 'RegExp': {
          const { source, flags } = tagged.v as { source: string; flags: string };
          return new RegExp(source, flags);
        }
        case 'NaN':
          return NaN;
        case 'Infinity':
          return tagged.v === -1 ? -Infinity : Infinity;
      }
    }

    if (Array.isArray(value)) {
      return (value as unknown[]).map((v) => this.restoreSpecial(v));
    }

    // Plain object
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      out[key] = this.restoreSpecial((value as Record<string, unknown>)[key]);
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// MsgpackSerializer interface (for future extension / plug-in)
// ---------------------------------------------------------------------------

/**
 * Placeholder interface for a MessagePack-based serializer.
 * Implementations can use msgpackr, @msgpack/msgpack, or similar.
 */
export interface MsgpackSerializer extends Serializer {
  /** Hint that this serializer produces binary output */
  readonly binary: true;
  serialize(value: unknown): Buffer;
  deserialize<T>(data: Buffer): T;
}

// ---------------------------------------------------------------------------
// Default singleton instance
// ---------------------------------------------------------------------------

export const defaultSerializer = new JsonSerializer();
