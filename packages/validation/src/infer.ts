/**
 * Type inference utilities for @stardust/validation
 * Infer<T>, Input<T>, Output<T>
 */

import type { Schema } from './schema.js';

/**
 * Infer the output TypeScript type from a schema.
 *
 * @example
 * const userSchema = s.object({ name: s.string(), age: s.number() });
 * type User = Infer<typeof userSchema>; // { name: string; age: number }
 */
export type Infer<T extends Schema<unknown, unknown>> =
  T extends Schema<infer Output, unknown> ? Output : never;

/**
 * Alias for Infer — extracts the output type.
 */
export type Output<T extends Schema<unknown, unknown>> = Infer<T>;

/**
 * Extract the input type from a schema (before transforms).
 * For most schemas Input == Output, but TransformSchema can differ.
 *
 * @example
 * const schema = s.string().transform(s => s.length);
 * type In  = Input<typeof schema>;  // string
 * type Out = Output<typeof schema>; // number
 */
export type Input<T extends Schema<unknown, unknown>> =
  T extends Schema<unknown, infer I> ? I : never;

// ---------------------------------------------------------------------------
// Helper conditional types
// ---------------------------------------------------------------------------

/**
 * Unwrap nullable — remove null from a union type.
 */
export type NonNullable<T> = T extends null ? never : T;

/**
 * Unwrap optional — remove undefined from a union type.
 */
export type NonOptional<T> = T extends undefined ? never : T;

/**
 * Deep partial — make all nested properties optional.
 */
export type DeepPartial<T> = T extends object
  ? { [P in keyof T]?: DeepPartial<T[P]> }
  : T;

/**
 * Deep required — make all nested properties required.
 */
export type DeepRequired<T> = T extends object
  ? { [P in keyof T]-?: DeepRequired<T[P]> }
  : T;

/**
 * Flatten intersection types for readability.
 */
export type Flatten<T> = T extends object ? { [K in keyof T]: T[K] } : T;
