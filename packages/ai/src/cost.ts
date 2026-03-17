/**
 * @stardust/ai - Token Estimation and Cost Calculation
 *
 * Utilities for estimating token counts, calculating API costs,
 * and tracking cumulative usage across multiple requests.
 */

import type { TokenUsage, ModelInfo } from './types.js';

// ---------------------------------------------------------------------------
// Model pricing map
// ---------------------------------------------------------------------------

/**
 * Pricing data for known models.
 * Costs are in USD per 1,000 tokens.
 */
export const MODEL_PRICING: Record<string, Pick<ModelInfo, 'inputCostPer1k' | 'outputCostPer1k'>> = {
  // OpenAI
  'gpt-4o':                        { inputCostPer1k: 0.005,    outputCostPer1k: 0.015 },
  'gpt-4o-mini':                   { inputCostPer1k: 0.00015,  outputCostPer1k: 0.0006 },
  'gpt-4-turbo':                   { inputCostPer1k: 0.01,     outputCostPer1k: 0.03 },
  'gpt-4':                         { inputCostPer1k: 0.03,     outputCostPer1k: 0.06 },
  'gpt-3.5-turbo':                 { inputCostPer1k: 0.0005,   outputCostPer1k: 0.0015 },
  'text-embedding-3-small':        { inputCostPer1k: 0.00002,  outputCostPer1k: 0 },
  'text-embedding-3-large':        { inputCostPer1k: 0.00013,  outputCostPer1k: 0 },
  'text-embedding-ada-002':        { inputCostPer1k: 0.0001,   outputCostPer1k: 0 },

  // Anthropic
  'claude-opus-4-5':               { inputCostPer1k: 0.015,    outputCostPer1k: 0.075 },
  'claude-sonnet-4-20250514':      { inputCostPer1k: 0.003,    outputCostPer1k: 0.015 },
  'claude-haiku-4-20250414':       { inputCostPer1k: 0.00025,  outputCostPer1k: 0.00125 },
  'claude-3-5-sonnet-20241022':    { inputCostPer1k: 0.003,    outputCostPer1k: 0.015 },
  'claude-3-haiku-20240307':       { inputCostPer1k: 0.00025,  outputCostPer1k: 0.00125 },
  'claude-3-opus-20240229':        { inputCostPer1k: 0.015,    outputCostPer1k: 0.075 },

  // Fallback
  'mock-model':                    { inputCostPer1k: 0,        outputCostPer1k: 0 },
};

// ---------------------------------------------------------------------------
// Token estimation
// ---------------------------------------------------------------------------

/**
 * A set of common English words mapped to approximate token counts.
 * More frequent/common words tend to be single tokens.
 */
const COMMON_CONTRACTIONS: RegExp = /\b(don't|won't|can't|isn't|aren't|wasn't|weren't|hasn't|haven't|hadn't|shouldn't|wouldn't|couldn't|i'm|you're|he's|she's|it's|we're|they're|i've|you've|we've|they've|i'd|you'd|he'd|she'd|we'd|they'd|i'll|you'll|he'll|she'll|we'll|they'll)\b/gi;

/**
 * Estimate the number of tokens in a text string.
 *
 * Uses the chars/4 heuristic as a baseline, with adjustments for:
 * - Whitespace and punctuation (tend to be their own tokens)
 * - Numbers (each digit may be a separate token)
 * - Contractions (counted as single tokens)
 * - Code-like patterns (braces, operators)
 *
 * This is an approximation. For precise counts use the provider's tokenizer.
 *
 * @param text - Input text to estimate.
 * @returns Estimated token count (always >= 1 for non-empty strings).
 */
export function estimateTokens(text: string): number {
  if (!text || text.length === 0) return 0;

  // Start with the chars/4 baseline
  let estimate = Math.ceil(text.length / 4);

  // Count contractions as single tokens (they'd otherwise be split)
  const contractionCount = (text.match(COMMON_CONTRACTIONS) ?? []).length;
  estimate -= contractionCount; // Each contraction saves ~1 token vs naive split

  // Code patterns: special chars like {, }, [, ], ;, (, ) tend to be single tokens
  const specialChars = (text.match(/[{}[\]();,|&^~<>]/g) ?? []).length;
  estimate += Math.floor(specialChars * 0.2);

  // Numbers: each digit sequence tends to be 1-2 tokens
  const numbers = (text.match(/\d+/g) ?? []);
  for (const num of numbers) {
    if (num.length > 3) {
      // Long numbers cost extra
      estimate += Math.ceil(num.length / 3) - 1;
    }
  }

  return Math.max(1, estimate);
}

/**
 * Estimate tokens for an array of messages (including role overhead).
 *
 * Adds 4 tokens per message for role/formatting overhead (per OpenAI docs).
 *
 * @param messages - Array of message objects with content strings.
 */
export function estimateMessageTokens(
  messages: Array<{ role: string; content: string | unknown[] }>,
): number {
  let total = 3; // Every reply primes with 3 tokens
  for (const msg of messages) {
    total += 4; // Per-message overhead
    if (typeof msg.content === 'string') {
      total += estimateTokens(msg.content);
    } else if (Array.isArray(msg.content)) {
      for (const part of msg.content) {
        if (
          part &&
          typeof part === 'object' &&
          'type' in part &&
          (part as { type: string }).type === 'text' &&
          'text' in part
        ) {
          total += estimateTokens((part as { text: string }).text);
        }
      }
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Cost calculation
// ---------------------------------------------------------------------------

/**
 * Calculate the cost of a request in USD.
 *
 * @param model - Model identifier.
 * @param usage - Token usage from the response.
 * @returns Cost breakdown in USD.
 */
export function calculateCost(
  model: string,
  usage: TokenUsage,
): { inputCost: number; outputCost: number; totalCost: number } {
  const pricing = MODEL_PRICING[model];

  if (!pricing) {
    // Unknown model — return zero cost with a warning
    return { inputCost: 0, outputCost: 0, totalCost: 0 };
  }

  const inputCost = (usage.promptTokens / 1000) * pricing.inputCostPer1k;
  const outputCost = (usage.completionTokens / 1000) * pricing.outputCostPer1k;

  return {
    inputCost: round6(inputCost),
    outputCost: round6(outputCost),
    totalCost: round6(inputCost + outputCost),
  };
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

// ---------------------------------------------------------------------------
// UsageTracker
// ---------------------------------------------------------------------------

/** A snapshot of a single tracked request. */
export interface UsageRecord {
  /** ISO timestamp. */
  timestamp: string;
  /** Model used. */
  model: string;
  /** Token usage. */
  usage: TokenUsage;
  /** Cost breakdown. */
  cost: { inputCost: number; outputCost: number; totalCost: number };
  /** Optional tag for grouping (e.g. feature name). */
  tag?: string;
}

/** Aggregated totals. */
export interface UsageSummary {
  /** Total number of requests. */
  requestCount: number;
  /** Total tokens across all requests. */
  totalTokens: number;
  /** Total prompt tokens. */
  totalPromptTokens: number;
  /** Total completion tokens. */
  totalCompletionTokens: number;
  /** Total cost in USD. */
  totalCost: number;
  /** Per-model breakdown. */
  byModel: Record<string, {
    requestCount: number;
    totalTokens: number;
    totalCost: number;
  }>;
}

/**
 * Tracks cumulative token usage and cost across multiple AI requests.
 *
 * @example
 * ```ts
 * const tracker = new UsageTracker();
 * tracker.track('gpt-4o-mini', response.usage);
 * console.log(tracker.summary().totalCost);
 * ```
 */
export class UsageTracker {
  private readonly _records: UsageRecord[] = [];
  private _maxRecords: number;

  constructor(maxRecords = 10_000) {
    this._maxRecords = maxRecords;
  }

  // -------------------------------------------------------------------------
  // Recording
  // -------------------------------------------------------------------------

  /**
   * Record a usage event.
   *
   * @param model - Model identifier.
   * @param usage - Token usage from the response.
   * @param tag   - Optional grouping tag.
   */
  track(model: string, usage: TokenUsage, tag?: string): UsageRecord {
    const cost = calculateCost(model, usage);
    const record: UsageRecord = {
      timestamp: new Date().toISOString(),
      model,
      usage,
      cost,
      tag,
    };

    this._records.push(record);

    // Evict oldest records if over limit
    if (this._records.length > this._maxRecords) {
      this._records.splice(0, this._records.length - this._maxRecords);
    }

    return record;
  }

  // -------------------------------------------------------------------------
  // Aggregation
  // -------------------------------------------------------------------------

  /**
   * Get an aggregated summary of all tracked usage.
   */
  summary(): UsageSummary {
    const byModel: UsageSummary['byModel'] = {};
    let totalTokens = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalCost = 0;

    for (const record of this._records) {
      totalTokens += record.usage.totalTokens;
      totalPromptTokens += record.usage.promptTokens;
      totalCompletionTokens += record.usage.completionTokens;
      totalCost += record.cost.totalCost;

      const modelEntry = byModel[record.model] ?? { requestCount: 0, totalTokens: 0, totalCost: 0 };
      modelEntry.requestCount++;
      modelEntry.totalTokens += record.usage.totalTokens;
      modelEntry.totalCost = round6(modelEntry.totalCost + record.cost.totalCost);
      byModel[record.model] = modelEntry;
    }

    return {
      requestCount: this._records.length,
      totalTokens,
      totalPromptTokens,
      totalCompletionTokens,
      totalCost: round6(totalCost),
      byModel,
    };
  }

  /**
   * Get records filtered by tag.
   */
  getByTag(tag: string): UsageRecord[] {
    return this._records.filter((r) => r.tag === tag);
  }

  /**
   * Get records filtered by model.
   */
  getByModel(model: string): UsageRecord[] {
    return this._records.filter((r) => r.model === model);
  }

  /**
   * Get all records.
   */
  getRecords(): ReadonlyArray<UsageRecord> {
    return this._records;
  }

  /**
   * Reset all tracking data.
   */
  reset(): void {
    this._records.length = 0;
  }

  /**
   * Number of tracked requests.
   */
  get count(): number {
    return this._records.length;
  }
}
