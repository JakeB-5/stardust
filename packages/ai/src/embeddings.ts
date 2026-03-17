/**
 * @stardust/ai - Embedding Utilities
 *
 * Vector math functions and an in-memory embedding index for semantic search.
 */

import type { EmbeddingResult } from './types.js';

// ---------------------------------------------------------------------------
// Vector math
// ---------------------------------------------------------------------------

/**
 * Compute the dot product of two vectors.
 *
 * @throws {Error} If vectors have different lengths.
 */
export function dotProduct(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Dot product requires equal-length vectors: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i]! * b[i]!;
  }
  return sum;
}

/**
 * Compute the L2 (Euclidean) norm of a vector.
 */
export function norm(vector: number[]): number {
  let sum = 0;
  for (const v of vector) sum += v * v;
  return Math.sqrt(sum);
}

/**
 * L2-normalize a vector (unit vector).
 * Returns a zero vector if the input has zero magnitude.
 */
export function normalize(vector: number[]): number[] {
  const n = norm(vector);
  if (n === 0) return new Array(vector.length).fill(0) as number[];
  return vector.map((v) => v / n);
}

/**
 * Compute cosine similarity between two vectors.
 * Returns a value in [-1, 1]. 1 = identical direction, -1 = opposite.
 *
 * @throws {Error} If vectors have different lengths.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Cosine similarity requires equal-length vectors: ${a.length} vs ${b.length}`);
  }
  const normA = norm(a);
  const normB = norm(b);
  if (normA === 0 || normB === 0) return 0;
  return dotProduct(a, b) / (normA * normB);
}

/**
 * Compute the Euclidean (L2) distance between two vectors.
 * Smaller values indicate more similar vectors.
 *
 * @throws {Error} If vectors have different lengths.
 */
export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Euclidean distance requires equal-length vectors: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i]! - b[i]!;
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Compute the Manhattan (L1) distance between two vectors.
 */
export function manhattanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(`Manhattan distance requires equal-length vectors: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.abs(a[i]! - b[i]!);
  }
  return sum;
}

// ---------------------------------------------------------------------------
// findMostSimilar
// ---------------------------------------------------------------------------

/** A search result from findMostSimilar or EmbeddingIndex.search. */
export interface SimilarityResult {
  /** Zero-based index in the candidates array. */
  index: number;
  /** The document ID (if using EmbeddingIndex). */
  id?: string;
  /** Cosine similarity score in [-1, 1]. */
  score: number;
  /** Optional metadata stored with the document. */
  metadata?: unknown;
}

/**
 * Find the top-K most similar vectors to a query vector.
 *
 * @param query      - Query embedding vector.
 * @param candidates - Array of candidate embedding vectors.
 * @param topK       - Number of results to return (default: 5).
 * @returns Top-K results sorted by descending similarity score.
 */
export function findMostSimilar(
  query: number[],
  candidates: number[][],
  topK = 5,
): SimilarityResult[] {
  const scored = candidates.map((vec, index): SimilarityResult => ({
    index,
    score: cosineSimilarity(query, vec),
  }));

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

// ---------------------------------------------------------------------------
// EmbeddingIndex
// ---------------------------------------------------------------------------

/** An entry stored in the EmbeddingIndex. */
export interface IndexEntry {
  /** Unique document identifier. */
  id: string;
  /** The embedding vector. */
  embedding: number[];
  /** Original text content. */
  text?: string;
  /** Arbitrary metadata. */
  metadata?: unknown;
}

/** Options for constructing an EmbeddingIndex. */
export interface EmbeddingIndexOptions {
  /** Expected vector dimension. Used for validation. */
  dimension?: number;
  /** Distance metric to use for scoring. */
  metric?: 'cosine' | 'euclidean' | 'dot';
}

/**
 * An in-memory vector store for semantic search.
 *
 * @example
 * ```ts
 * const index = new EmbeddingIndex({ dimension: 1536 });
 *
 * index.add({ id: 'doc1', embedding: embed1, text: 'Hello world' });
 * index.add({ id: 'doc2', embedding: embed2, text: 'Goodbye world' });
 *
 * const results = index.search(queryEmbedding, 2);
 * // => [{ id: 'doc1', score: 0.92, ... }, { id: 'doc2', score: 0.71, ... }]
 * ```
 */
export class EmbeddingIndex {
  private readonly _entries = new Map<string, IndexEntry>();
  private readonly _dimension?: number;
  private readonly _metric: 'cosine' | 'euclidean' | 'dot';

  constructor(options: EmbeddingIndexOptions = {}) {
    this._dimension = options.dimension;
    this._metric = options.metric ?? 'cosine';
  }

  // -------------------------------------------------------------------------
  // Mutation
  // -------------------------------------------------------------------------

  /**
   * Add a document to the index.
   * If an entry with the same ID exists, it is replaced.
   *
   * @throws {Error} If the embedding dimension doesn't match.
   */
  add(entry: IndexEntry): this {
    if (this._dimension !== undefined && entry.embedding.length !== this._dimension) {
      throw new Error(
        `Embedding dimension mismatch: expected ${this._dimension}, got ${entry.embedding.length}`,
      );
    }
    this._entries.set(entry.id, { ...entry });
    return this;
  }

  /**
   * Add multiple documents at once.
   */
  addAll(entries: IndexEntry[]): this {
    for (const entry of entries) {
      this.add(entry);
    }
    return this;
  }

  /**
   * Remove a document from the index by ID.
   * Returns true if the document was found and removed.
   */
  remove(id: string): boolean {
    return this._entries.delete(id);
  }

  /**
   * Check whether a document exists.
   */
  has(id: string): boolean {
    return this._entries.has(id);
  }

  /**
   * Retrieve a document by ID.
   */
  get(id: string): IndexEntry | undefined {
    return this._entries.get(id);
  }

  /**
   * Remove all documents from the index.
   */
  clear(): this {
    this._entries.clear();
    return this;
  }

  // -------------------------------------------------------------------------
  // Search
  // -------------------------------------------------------------------------

  /**
   * Find the most similar documents to a query embedding.
   *
   * @param query  - The query embedding vector.
   * @param topK   - Number of results to return (default: 5).
   * @param filter - Optional predicate to pre-filter candidates.
   * @returns Top-K results sorted by descending similarity.
   */
  search(
    query: number[],
    topK = 5,
    filter?: (entry: IndexEntry) => boolean,
  ): SimilarityResult[] {
    const candidates = Array.from(this._entries.values());
    const filtered = filter ? candidates.filter(filter) : candidates;

    const scored = filtered.map((entry): SimilarityResult => {
      let score: number;
      switch (this._metric) {
        case 'cosine':
          score = cosineSimilarity(query, entry.embedding);
          break;
        case 'dot':
          score = dotProduct(query, entry.embedding);
          break;
        case 'euclidean':
          // Negate so higher = more similar (consistent with other metrics)
          score = -euclideanDistance(query, entry.embedding);
          break;
      }
      return { index: 0, id: entry.id, score, metadata: entry.metadata };
    });

    scored.sort((a, b) => b.score - a.score);

    // Assign indices
    return scored.slice(0, topK).map((r, i) => ({ ...r, index: i }));
  }

  // -------------------------------------------------------------------------
  // Bulk operations
  // -------------------------------------------------------------------------

  /**
   * Add embedding results directly from an embed() call.
   *
   * @param results - Results from AIClient.embed().
   * @param texts   - Original texts (used as IDs and stored as text).
   */
  addEmbeddingResults(results: EmbeddingResult[], texts?: string[]): this {
    for (const result of results) {
      const text = texts?.[result.index] ?? result.text;
      this.add({
        id: text ?? String(result.index),
        embedding: result.embedding,
        text,
      });
    }
    return this;
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /** Number of documents in the index. */
  get size(): number {
    return this._entries.size;
  }

  /** All document IDs. */
  get ids(): string[] {
    return Array.from(this._entries.keys());
  }

  /** All entries as an array (copy). */
  entries(): IndexEntry[] {
    return Array.from(this._entries.values());
  }
}
