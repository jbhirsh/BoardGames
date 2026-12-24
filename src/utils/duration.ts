import type { DurationCategory } from '../data/types';

/**
 * A play time's pill color bucket: quick ≤15 minutes, medium ≤1 hour, else long. Derived from
 * `mins`, so they can't disagree.
 */
export function durationCategory(mins: number): DurationCategory {
  return mins <= 15 ? 'quick' : mins <= 60 ? 'medium' : 'long';
}
