/**
 * Tests for embedding vector utilities and EmbeddingIndex
 */

import { describe, it, expect } from 'vitest';
import {
  dotProduct,
  norm,
  normalize,
  cosineSimilarity,
  euclideanDistance,
  manhattanDistance,
  findMostSimilar,
  EmbeddingIndex,
} from '../embeddings.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function vec(...values: number[]): number[] {
  return values;
}

// ---------------------------------------------------------------------------
// dotProduct
// ---------------------------------------------------------------------------

describe('dotProduct', () => {
  it('computes dot product of two vectors', () => {
    expect(dotProduct(vec(1, 2, 3), vec(4, 5, 6))).toBe(32);
  });

  it('returns 0 for orthogonal vectors', () => {
    expect(dotProduct(vec(1, 0), vec(0, 1))).toBe(0);
  });

  it('throws for mismatched lengths', () => {
    expect(() => dotProduct(vec(1, 2), vec(1, 2, 3))).toThrow();
  });
});

// ---------------------------------------------------------------------------
// norm
// ---------------------------------------------------------------------------

describe('norm', () => {
  it('computes the L2 norm', () => {
    expect(norm(vec(3, 4))).toBe(5);
  });

  it('returns 0 for zero vector', () => {
    expect(norm(vec(0, 0, 0))).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// normalize
// ---------------------------------------------------------------------------

describe('normalize', () => {
  it('produces a unit vector', () => {
    const n = normalize(vec(3, 4));
    expect(norm(n)).toBeCloseTo(1.0);
  });

  it('returns zero vector for zero input', () => {
    expect(normalize(vec(0, 0, 0))).toEqual([0, 0, 0]);
  });
});

// ---------------------------------------------------------------------------
// cosineSimilarity
// ---------------------------------------------------------------------------

describe('cosineSimilarity', () => {
  it('returns 1 for identical vectors', () => {
    expect(cosineSimilarity(vec(1, 2, 3), vec(1, 2, 3))).toBeCloseTo(1.0);
  });

  it('returns -1 for opposite vectors', () => {
    expect(cosineSimilarity(vec(1, 0), vec(-1, 0))).toBeCloseTo(-1.0);
  });

  it('returns 0 for orthogonal vectors', () => {
    expect(cosineSimilarity(vec(1, 0), vec(0, 1))).toBeCloseTo(0.0);
  });

  it('is independent of magnitude', () => {
    const a = cosineSimilarity(vec(1, 2), vec(2, 4));
    expect(a).toBeCloseTo(1.0);
  });

  it('returns 0 for zero vectors', () => {
    expect(cosineSimilarity(vec(0, 0), vec(1, 1))).toBe(0);
  });

  it('throws for mismatched lengths', () => {
    expect(() => cosineSimilarity(vec(1, 2), vec(1, 2, 3))).toThrow();
  });
});

// ---------------------------------------------------------------------------
// euclideanDistance
// ---------------------------------------------------------------------------

describe('euclideanDistance', () => {
  it('returns 0 for identical vectors', () => {
    expect(euclideanDistance(vec(1, 2, 3), vec(1, 2, 3))).toBe(0);
  });

  it('returns 5 for (0,0) to (3,4)', () => {
    expect(euclideanDistance(vec(0, 0), vec(3, 4))).toBe(5);
  });

  it('throws for mismatched lengths', () => {
    expect(() => euclideanDistance(vec(1), vec(1, 2))).toThrow();
  });
});

// ---------------------------------------------------------------------------
// manhattanDistance
// ---------------------------------------------------------------------------

describe('manhattanDistance', () => {
  it('returns correct distance', () => {
    expect(manhattanDistance(vec(1, 2), vec(4, 6))).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// findMostSimilar
// ---------------------------------------------------------------------------

describe('findMostSimilar', () => {
  const candidates = [
    vec(1, 0, 0),
    vec(0, 1, 0),
    vec(0, 0, 1),
    vec(1, 1, 0),
  ];

  it('returns top-K results', () => {
    const results = findMostSimilar(vec(1, 0, 0), candidates, 2);
    expect(results).toHaveLength(2);
  });

  it('first result is closest to query', () => {
    const results = findMostSimilar(vec(1, 0, 0), candidates, 4);
    expect(results[0]!.score).toBeCloseTo(1.0);
    expect(results[0]!.index).toBe(0);
  });

  it('results are sorted descending by score', () => {
    const results = findMostSimilar(vec(1, 1, 0), candidates, 4);
    for (let i = 0; i < results.length - 1; i++) {
      expect(results[i]!.score).toBeGreaterThanOrEqual(results[i + 1]!.score);
    }
  });

  it('defaults to topK=5', () => {
    const results = findMostSimilar(vec(1, 0, 0), candidates);
    expect(results).toHaveLength(Math.min(5, candidates.length));
  });
});

// ---------------------------------------------------------------------------
// EmbeddingIndex
// ---------------------------------------------------------------------------

describe('EmbeddingIndex', () => {
  it('starts empty', () => {
    const index = new EmbeddingIndex();
    expect(index.size).toBe(0);
  });

  it('add() inserts entries', () => {
    const index = new EmbeddingIndex();
    index.add({ id: 'a', embedding: vec(1, 0, 0) });
    expect(index.size).toBe(1);
    expect(index.has('a')).toBe(true);
  });

  it('add() replaces existing entry with same ID', () => {
    const index = new EmbeddingIndex();
    index.add({ id: 'a', embedding: vec(1, 0, 0) });
    index.add({ id: 'a', embedding: vec(0, 1, 0) });
    expect(index.size).toBe(1);
    expect(index.get('a')!.embedding).toEqual(vec(0, 1, 0));
  });

  it('add() throws for dimension mismatch', () => {
    const index = new EmbeddingIndex({ dimension: 3 });
    expect(() => index.add({ id: 'a', embedding: vec(1, 2) })).toThrow('dimension mismatch');
  });

  it('remove() deletes an entry', () => {
    const index = new EmbeddingIndex();
    index.add({ id: 'a', embedding: vec(1, 0) });
    expect(index.remove('a')).toBe(true);
    expect(index.has('a')).toBe(false);
  });

  it('remove() returns false for unknown id', () => {
    const index = new EmbeddingIndex();
    expect(index.remove('nonexistent')).toBe(false);
  });

  it('search() returns closest entries', () => {
    const index = new EmbeddingIndex();
    index.add({ id: 'cat', embedding: vec(1, 0, 0) });
    index.add({ id: 'dog', embedding: vec(0.9, 0.1, 0) });
    index.add({ id: 'car', embedding: vec(0, 0, 1) });

    const results = index.search(vec(1, 0, 0), 2);
    expect(results[0]!.id).toBe('cat');
    expect(results).toHaveLength(2);
  });

  it('search() supports filter predicate', () => {
    const index = new EmbeddingIndex();
    index.add({ id: 'a', embedding: vec(1, 0), metadata: { type: 'fruit' } });
    index.add({ id: 'b', embedding: vec(1, 0), metadata: { type: 'veggie' } });

    const results = index.search(
      vec(1, 0),
      5,
      (entry) => (entry.metadata as { type: string }).type === 'fruit',
    );
    expect(results).toHaveLength(1);
    expect(results[0]!.id).toBe('a');
  });

  it('clear() removes all entries', () => {
    const index = new EmbeddingIndex();
    index.addAll([
      { id: 'a', embedding: vec(1, 0) },
      { id: 'b', embedding: vec(0, 1) },
    ]);
    index.clear();
    expect(index.size).toBe(0);
  });

  it('ids returns all document IDs', () => {
    const index = new EmbeddingIndex();
    index.add({ id: 'x', embedding: vec(1, 0) });
    index.add({ id: 'y', embedding: vec(0, 1) });
    expect(index.ids).toEqual(expect.arrayContaining(['x', 'y']));
  });
});
