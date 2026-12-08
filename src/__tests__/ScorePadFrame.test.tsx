import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import ScorePadFrame from '../components/ScorePadFrame';
import { digitNudge } from '../utils/digitNudge';
import { renderRouted } from './routed';

// What the frame measures to centre the boxes' digits: a hidden line of text
// in the document, with a zero-width block one cap high on its baseline. The
// layout is faked here (jsdom has none): it answers only for a line that is
// in the page and holds the digit and the block.

const LINE = { top: 100, height: 22 };
const CAP = { top: 104, bottom: 116, height: 12 };

afterEach(() => vi.restoreAllMocks());

function fakeLayout() {
  const measured: Element[] = [];
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rect = (r: Partial<DOMRect>) => ({ top: 0, bottom: 0, height: 0, ...r }) as DOMRect;
    const isLine = this.tagName === 'DIV' && this.childNodes.length === 2 && this.firstChild?.textContent === '0';
    const isCap = this.tagName === 'SPAN' && this.parentElement?.firstChild?.textContent === '0';
    if (!this.isConnected) return rect({});
    if (isLine) {
      measured.push(this);
      return rect(LINE);
    }
    if (isCap) return rect(CAP);
    return rect({});
  });
  return measured;
}

describe('ScorePadFrame', () => {
  it('sets the digits where the measured line puts them, and leaves no line behind', () => {
    const measured = fakeLayout();
    renderRouted(
      <ScorePadFrame name="7 Wonders">
        <p>pad</p>
      </ScorePadFrame>,
    );
    const expected = digitNudge({ height: LINE.height, baseline: CAP.bottom - LINE.top, capHeight: CAP.height });
    expect(expected).not.toBe(0);
    expect(measured).toHaveLength(1);
    expect(screen.getByText('pad').parentElement!.style.getPropertyValue('--digit-nudge')).toBe(`${expected}px`);
    expect(measured[0].isConnected).toBe(false);
  });

  it('titles the page by the score of its game, under the Score Calculator heading', () => {
    renderRouted(
      <ScorePadFrame name="Hearts">
        <p>pad</p>
      </ScorePadFrame>,
    );
    expect(document.title).toBe('Hearts score · The Game Room');
    expect(screen.getByRole('heading', { level: 1, name: 'Score Calculator' })).toBeInTheDocument();
  });
});
