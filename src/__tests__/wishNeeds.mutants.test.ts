// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { needsBase } from '../utils/wishNeeds';

describe('needsBase', () => {
  it('names the base game an expansion needs', () => {
    expect(needsBase({ expands: 'Catan' })).toBe('Catan');
    expect(needsBase({ expands: 'Catan', expandsKind: undefined })).toBe('Catan');
  });

  it('names none for a version, which plays on its own, whatever it expands', () => {
    expect(needsBase({ expands: 'Catan', expandsKind: 'version' })).toBeUndefined();
  });

  it('names none for a game that expands nothing', () => {
    expect(needsBase({})).toBeUndefined();
  });
});
