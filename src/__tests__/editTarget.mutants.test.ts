// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fromWishlist } from '../utils/editTarget';
import { WISHLIST } from './helpers/wishlist';

describe('fromWishlist, without a write-up', () => {
  it('has an empty write-up and says so', () => {
    const item = { ...WISHLIST[0]! };
    delete item.detail;
    const target = fromWishlist(item);
    expect(target.writeUp).toStrictEqual([]);
    expect(target.hasWriteUp).toBe(false);
  });
});
