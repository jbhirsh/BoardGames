import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { flush, open, stubReader } from './helpers/pdfReader';
import { pdf } from './helpers/pdfjsFake';
import { present } from '../../shared/must.ts';

vi.mock('pdfjs-dist', async () => (await import('./helpers/pdfjsFake')).pdfjsFake);

beforeEach(stubReader);
afterEach(() => vi.unstubAllGlobals());

describe('PdfReader', () => {
  it('draws a page again each time the browser hands its canvas back blank', async () => {
    await open([['Set up the board']]);
    await flush();
    expect(pdf.rendered).toEqual([1]);
    const canvas = present(document.querySelector('.pdf-page canvas'));
    for (const renders of [2, 3]) {
      fireEvent(canvas, new Event('contextrestored'));
      await flush();
      expect(pdf.rendered).toHaveLength(renders);
    }
  });
});
