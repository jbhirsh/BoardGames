import { useRef, useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import CardPopup from '../components/CardPopup';
import SheetFrame from '../components/SheetFrame';
import { useBackCloses } from '../hooks/useBackCloses';
import { reopening, reopenOnBack } from '../client/popupReopen';
import { stubMatchMedia } from './helpers/stubMatchMedia';

// Back closes a pop-up (useBackCloses), not the page.

function Page() {
  const [popup, setPopup] = useState(false);
  const [sheet, setSheet] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  return (
    <div ref={page}>
      <button type="button" onClick={() => setPopup(true)}>
        Open
      </button>
      {popup && (
        <CardPopup
          id="p"
          anchor="game-root"
          name="Root"
          players="2–4"
          kw={[]}
          short="Woods."
          onClose={() => setPopup(false)}
        >
          <button type="button" onClick={() => setSheet(true)}>
            More
          </button>
        </CardPopup>
      )}
      {sheet && (
        <SheetFrame title="Over" onClose={() => setSheet(false)}>
          <p>Sheet</p>
        </SheetFrame>
      )}
    </div>
  );
}

const popup = () => screen.queryByRole('dialog', { name: 'About Root' });
const entry = () => (window.history as { state: { popup?: number } | null }).state;
const popups = () => entry()?.popup;
const popped = () => new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));

describe('a pop-up and Back', () => {
  // Reduced motion: Escape closes at once.
  beforeEach(() => stubMatchMedia(true));

  it('closes on Back, staying on the page', async () => {
    window.history.replaceState({ idx: 0 }, '');
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(popups()).toEqual(expect.any(Number));
    window.history.back();
    await waitFor(() => expect(popup()).not.toBeInTheDocument());
    expect(entry()).toEqual({ idx: 0 });
  });

  it('takes its entry out when it closes another way', async () => {
    window.history.replaceState({ idx: 0 }, '');
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(popup()).not.toBeInTheDocument());
    await waitFor(() => expect(popups()).toBeUndefined());
  });

  it('stays on the entry a History link marked, for the pop-up to open again, and takes the mark off', async () => {
    window.history.replaceState({ idx: 0 }, '');
    const root = { anchor: 'game-root', name: 'Root' };
    // The hook alone: drawing a whole pop-up twice makes the test slow.
    const panel = { current: null };
    const pop = () => renderHook(() => useBackCloses(panel, () => {}));
    const first = pop();
    reopenOnBack(root);
    // The link's page: a new entry, with the list gone.
    window.history.pushState({ idx: 1 }, '');
    first.unmount();
    // The event itself is awaited: polling for it costs 50 ms a time.
    const back = popped();
    window.history.back();
    await back;
    expect(reopening()).toEqual(root);
    // The marked entry is not stepped past, as a plain leftover one is.
    expect(popups()).toEqual(expect.any(Number));
    const again = pop();
    expect(reopening()).toBeUndefined();
    const last = popped();
    again.unmount();
    await last;
    expect(popups()).toBeUndefined();
  });

  it('closes a sheet over it first', async () => {
    window.history.replaceState({ idx: 0 }, '');
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Over' })).not.toBeInTheDocument());
    expect(popup()).toBeInTheDocument();
    window.history.back();
    await waitFor(() => expect(popup()).not.toBeInTheDocument());
  });
});
