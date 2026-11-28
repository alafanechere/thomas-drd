import type { LifeEventType } from "../schemas/life-events.js";

/**
 * Automatic Life Event placement rules + probabilities (issue #9 / spec §8).
 * Deterministic given a seed — no manual pause UI in v1.
 */

export interface LifeEventTypeRule {
  type: Exclude<LifeEventType, "other">;
  /** Relative weight when sampling a type (sum need not be 1). */
  weight: number;
  /** Inclusive duration range in days. */
  durationDays: { min: number; max: number };
  /** Rough expected count per planning year (used for Poisson-like spacing). */
  expectedPerYear: number;
  defaultTitle: { en: string; fr: string };
}

export const LIFE_EVENT_TYPE_RULES: readonly LifeEventTypeRule[] = [
  {
    type: "injury",
    weight: 0.35,
    durationDays: { min: 7, max: 28 },
    expectedPerYear: 1.2,
    defaultTitle: { en: "Injury layoff", fr: "Arrêt blessure" },
  },
  {
    type: "illness",
    weight: 0.3,
    durationDays: { min: 3, max: 10 },
    expectedPerYear: 1.5,
    defaultTitle: { en: "Illness", fr: "Maladie" },
  },
  {
    type: "vacation",
    weight: 0.35,
    durationDays: { min: 5, max: 14 },
    expectedPerYear: 2,
    defaultTitle: { en: "Vacation", fr: "Vacances" },
  },
] as const;

export interface LifeEventGenerationConfig {
  /** Inclusive planning window start (YYYY-MM-DD). */
  windowStart: string;
  /** Inclusive planning window end (YYYY-MM-DD). */
  windowEnd: string;
  /** RNG seed for reproducibility. */
  seed: number;
  /** Locale for default titles. */
  locale?: "en" | "fr";
  /**
   * Minimum gap in days between life-event starts.
   * Prevents overlapping stacks in dense windows.
   */
  minGapDays?: number;
  /** Soft cap on events in the window (defaults from expectedPerYear). */
  maxEvents?: number;
}

export const DEFAULT_MIN_GAP_DAYS = 21;

/** Mulberry32 PRNG — small, seedable, no deps. */
export function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickWeightedType(
  rng: () => number,
  rules: readonly LifeEventTypeRule[] = LIFE_EVENT_TYPE_RULES,
): LifeEventTypeRule {
  const total = rules.reduce((sum, rule) => sum + rule.weight, 0);
  let roll = rng() * total;
  for (const rule of rules) {
    roll -= rule.weight;
    if (roll <= 0) return rule;
  }
  return rules[rules.length - 1]!;
}

export function sampleDurationDays(
  rng: () => number,
  rule: LifeEventTypeRule,
): number {
  const { min, max } = rule.durationDays;
  return min + Math.floor(rng() * (max - min + 1));
}

/** Expected event count for a window length, from per-year rates. */
export function expectedEventCount(
  windowDays: number,
  rules: readonly LifeEventTypeRule[] = LIFE_EVENT_TYPE_RULES,
): number {
  const years = windowDays / 365;
  return rules.reduce((sum, rule) => sum + rule.expectedPerYear * years, 0);
}
