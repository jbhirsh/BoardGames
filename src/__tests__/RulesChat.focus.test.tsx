// Where the chat puts focus (#886), and the pill when nothing owns its open state.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import RulesChatProvider, { AskAiPill, RulesChatPanel } from '../components/RulesChat';

vi.mock('../client/sentry', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }));

const sse = (text: string) => `event: next\ndata: ${JSON.stringify({ data: { askRules: text } })}\n\n`;
const answered = () => {
  const chunks = [new TextEncoder().encode(sse('Yes.'))];
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: () =>
          Promise.resolve(chunks.length ? { done: false, value: chunks.shift() } : { done: true, value: undefined }),
      }),
    },
  } as unknown as Response;
};

const panel = () => (
  <MemoryRouter>
    <RulesChatPanel slug="catan" gameName="Catan" starters={['How do you win?']} />
  </MemoryRouter>
);
const box = () => screen.getByPlaceholderText(/Ask/);
const goOffline = () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event('offline')));
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(answered())),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the pill', () => {
  it('toggles its own state, and takes focus back only if it was lost', () => {
    const view = render(
      <RulesChatProvider>
        <AskAiPill />
      </RulesChatProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    view.unmount();
    const toggle = vi.fn();
    const at = (isOpen: boolean) => (
      <RulesChatProvider isOpen={isOpen} toggle={toggle}>
        <button type="button">Elsewhere</button>
        <AskAiPill />
      </RulesChatProvider>
    );
    const { rerender } = render(at(false));
    rerender(at(true));
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    rerender(at(false));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Elsewhere' }));
    rerender(at(true));
    (document.activeElement as HTMLElement).blur();
    rerender(at(false));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ask AI' }));
  });
});

describe('focus going offline', () => {
  it('moves from a button that turns off to the box, without scrolling', () => {
    render(panel());
    screen.getByRole('button', { name: 'How do you win?' }).focus();
    const focus = vi.spyOn(box(), 'focus');
    goOffline();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('leaves a button outside the chat, and a button that stays on', () => {
    render(
      <>
        <button type="button" disabled>
          Outside
        </button>
        {panel()}
      </>,
    );
    const focus = vi.spyOn(box(), 'focus');
    const outside = screen.getByRole('button', { name: 'Outside' });
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(outside);
    goOffline();
    expect(focus).not.toHaveBeenCalled();
  });
});

describe('focus after an answer', () => {
  it('goes back to the box, without scrolling, after a starter', async () => {
    render(panel());
    const focus = vi.spyOn(box(), 'focus');
    fireEvent.click(screen.getByRole('button', { name: 'How do you win?' }));
    await waitFor(() => expect(focus).toHaveBeenCalledWith({ preventScroll: true }));
  });
});
