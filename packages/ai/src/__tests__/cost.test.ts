/**
 * Tests for token estimation and cost calculation
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  estimateTokens,
  estimateMessageTokens,
  calculateCost,
  MODEL_PRICING,
  UsageTracker,
} from '../cost.js';
import type { TokenUsage } from '../types.js';

// ---------------------------------------------------------------------------
// estimateTokens
// ---------------------------------------------------------------------------

describe('estimateTokens', () => {
  it('returns 0 for empty string', () => {
    expect(estimateTokens('')).toBe(0);
  });

  it('returns at least 1 for non-empty string', () => {
    expect(estimateTokens('a')).toBeGreaterThanOrEqual(1);
  });

  it('longer texts produce more tokens', () => {
    const short = estimateTokens('Hello world');
    const long = estimateTokens('Hello world, this is a much longer text that has many more words and should produce more tokens.');
    expect(long).toBeGreaterThan(short);
  });

  it('rough chars/4 heuristic', () => {
    const text = 'a'.repeat(400);
    const estimate = estimateTokens(text);
    // Should be close to 100 (400/4)
    expect(estimate).toBeGreaterThanOrEqual(80);
    expect(estimate).toBeLessThanOrEqual(120);
  });

  it('handles null/undefined-like empty string', () => {
    expect(estimateTokens('')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// estimateMessageTokens
// ---------------------------------------------------------------------------

describe('estimateMessageTokens', () => {
  it('adds overhead per message', () => {
    const messages = [
      { role: 'user', content: 'Hi' },
    ];
    const tokens = estimateMessageTokens(messages);
    // Should be > just the content tokens
    expect(tokens).toBeGreaterThan(estimateTokens('Hi'));
  });

  it('sums up multiple messages', () => {
    const single = estimateMessageTokens([{ role: 'user', content: 'Hello world' }]);
    const double = estimateMessageTokens([
      { role: 'user', content: 'Hello world' },
      { role: 'assistant', content: 'Hello world' },
    ]);
    expect(double).toBeGreaterThan(single);
  });
});

// ---------------------------------------------------------------------------
// calculateCost
// ---------------------------------------------------------------------------

describe('calculateCost', () => {
  const usage: TokenUsage = {
    promptTokens: 1000,
    completionTokens: 500,
    totalTokens: 1500,
  };

  it('calculates cost for a known model', () => {
    const cost = calculateCost('gpt-4o-mini', usage);
    // 1000 tokens at $0.00015/1k = $0.00015
    // 500 tokens at $0.0006/1k = $0.0003
    expect(cost.inputCost).toBeCloseTo(0.00015, 6);
    expect(cost.outputCost).toBeCloseTo(0.0003, 6);
    expect(cost.totalCost).toBeCloseTo(0.00045, 6);
  });

  it('returns zero cost for unknown model', () => {
    const cost = calculateCost('unknown-model-xyz', usage);
    expect(cost.inputCost).toBe(0);
    expect(cost.outputCost).toBe(0);
    expect(cost.totalCost).toBe(0);
  });

  it('returns zero output cost for embedding models', () => {
    const cost = calculateCost('text-embedding-3-small', {
      promptTokens: 1000,
      completionTokens: 0,
      totalTokens: 1000,
    });
    expect(cost.outputCost).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// MODEL_PRICING
// ---------------------------------------------------------------------------

describe('MODEL_PRICING', () => {
  it('contains OpenAI models', () => {
    expect(MODEL_PRICING['gpt-4o']).toBeDefined();
    expect(MODEL_PRICING['gpt-4o-mini']).toBeDefined();
  });

  it('contains Anthropic models', () => {
    expect(MODEL_PRICING['claude-sonnet-4-20250514']).toBeDefined();
    expect(MODEL_PRICING['claude-haiku-4-20250414']).toBeDefined();
  });

  it('all entries have non-negative costs', () => {
    for (const [, pricing] of Object.entries(MODEL_PRICING)) {
      expect(pricing.inputCostPer1k).toBeGreaterThanOrEqual(0);
      expect(pricing.outputCostPer1k).toBeGreaterThanOrEqual(0);
    }
  });
});

// ---------------------------------------------------------------------------
// UsageTracker
// ---------------------------------------------------------------------------

describe('UsageTracker', () => {
  let tracker: UsageTracker;

  beforeEach(() => {
    tracker = new UsageTracker();
  });

  it('starts with count 0', () => {
    expect(tracker.count).toBe(0);
  });

  it('track() records a usage event', () => {
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    expect(tracker.count).toBe(1);
  });

  it('track() returns a usage record', () => {
    const record = tracker.track('gpt-4o-mini', {
      promptTokens: 100,
      completionTokens: 50,
      totalTokens: 150,
    });
    expect(record.model).toBe('gpt-4o-mini');
    expect(record.cost.totalCost).toBeGreaterThan(0);
    expect(record.timestamp).toBeDefined();
  });

  it('summary() aggregates total tokens', () => {
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    tracker.track('gpt-4o-mini', { promptTokens: 20, completionTokens: 10, totalTokens: 30 });
    const summary = tracker.summary();
    expect(summary.totalTokens).toBe(45);
    expect(summary.requestCount).toBe(2);
  });

  it('summary() provides per-model breakdown', () => {
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    tracker.track('gpt-4o', { promptTokens: 20, completionTokens: 10, totalTokens: 30 });
    const summary = tracker.summary();
    expect(summary.byModel['gpt-4o-mini']?.requestCount).toBe(1);
    expect(summary.byModel['gpt-4o']?.requestCount).toBe(1);
  });

  it('reset() clears all records', () => {
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    tracker.reset();
    expect(tracker.count).toBe(0);
    expect(tracker.summary().requestCount).toBe(0);
  });

  it('getByTag() filters records by tag', () => {
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 }, 'feature-a');
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 }, 'feature-b');
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 }, 'feature-a');
    expect(tracker.getByTag('feature-a')).toHaveLength(2);
    expect(tracker.getByTag('feature-b')).toHaveLength(1);
  });

  it('getByModel() filters records by model', () => {
    tracker.track('gpt-4o-mini', { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    tracker.track('gpt-4o', { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    expect(tracker.getByModel('gpt-4o-mini')).toHaveLength(1);
  });
});
