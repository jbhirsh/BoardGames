import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AwardsRow, DescriptionsRow, RulebookRow } from '../components/EditSheetRows';
import { fromWishlist, type EditTarget } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// What the edit sheet's three rows do that a tap-through alone doesn't pin: where a tap goes (a button's own
// tap never reaches the row behind it), what the row opens, and how the search asks again while it runs.

vi.mock('../hooks/useRulebookPages', () => ({
  useRulebookPages: () => ({ pictures: ['data:image/webp;base64,AA=='], pages: 1, failed: false }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const item: WishlistItem = {
  id: 'azul',
  name: 'Azul',
  desc: 'Tiles.',
  blurb: 'Tiles.',
  short: 'Tiles.',
  yt: '',
  players: '2–4',
  min: 2,
  max: 4,
  dur: '30–45 min',
  mins: 45,
  kw: [],
  type: 'strategy',
  awards: [],
  source: 'owner',
  bgg: 1,
  detail: [],
};
const target = (over: Partial<EditTarget> = {}): EditTarget => ({ ...fromWishlist(item), ...over });
const sections = [{ heading: 'The Idea', body: 'Tiles.', unsourced: [] }];
const run = (state: string, jobs: { name: string; state: string }[] = []) => ({
  available: true,
  state,
  url: null,
  jobs: jobs.map((j) => ({ summary: null, ...j })),
});
const gate = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

/** A page behind the row that must hear nothing of a tap on one of its buttons. */
const behind = (ui: React.ReactElement, spy: () => void) =>
  render(
    <div role="presentation" onClick={spy}>
      {ui}
    </div>,
  );

describe('DescriptionsRow, taps and what the row opens', () => {
  const published = (over: Partial<EditTarget> = {}) =>
    target({ hasWriteUp: true, writeUp: [{ heading: 'Zed idea', body: 'Body.' }], ...over });
  const stubs = {
    WriteUpDraft: () => ({ writeUpDraft: null }),
    ToolIdeas: () => ({ toolIdeas: [] }),
  };

  it('opens the published sections it was given', async () => {
    stubGraphql(stubs);
    render(<DescriptionsRow target={published()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open the long description for Azul' }));
    const sheet = await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit' }));
    expect(within(sheet).getByDisplayValue('Zed idea')).toBeInTheDocument();
  });

  it('offers to open nothing unless a published write-up has sections to open', () => {
    stubGraphql(stubs);
    const { unmount } = render(
      <DescriptionsRow target={published({ writeUp: [] })} onPublished={vi.fn()} onShort={vi.fn()} />,
    );
    expect(screen.queryByRole('button', { name: /Open the long description/ })).toBeNull();
    unmount();
    render(<DescriptionsRow target={published({ hasWriteUp: false })} onPublished={vi.fn()} onShort={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Open the long description/ })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Not written');
  });

  it('keeps a tap on Regenerate, or on the chevron, from the page behind it', async () => {
    const pending = gate<unknown>();
    stubGraphql({ ...stubs, DraftWriteUp: () => pending.promise });
    const behindTap = vi.fn();
    behind(<DescriptionsRow target={published()} onPublished={vi.fn()} onShort={vi.fn()} />, behindTap);
    fireEvent.click(screen.getByRole('button', { name: 'Open the long description for Azul' }));
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    expect(behindTap).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(behindTap).not.toHaveBeenCalled();
    // The row did not take the tap for itself either: nothing opens while Claude writes.
    await screen.findByRole('button', { name: 'Generating' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('clears a note about the short line when it drafts again', async () => {
    let calls = 0;
    stubGraphql({
      ...stubs,
      DraftWriteUp: () => {
        calls += 1;
        return {
          draftWriteUp: {
            gameId: 'azul',
            createdAt: calls,
            sections,
            short: calls === 1 ? null : 'A fine line about tiles.',
            shortNote: calls === 1 ? 'the line was too long' : null,
          },
        };
      },
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await screen.findByText('the line was too long, so the short description is as it was');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(screen.queryByText(/the line was too long/)).toBeNull());
  });
});

describe('RulebookRow, taps and the search that asks again', () => {
  it('opens the rulebook from the row, and from its link without opening it twice', () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: run('NONE') }) });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const behindTap = vi.fn();
    behind(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf' })} />, behindTap);
    const row = screen.getByText('Rulebook').closest('[role="presentation"]') as HTMLElement;
    fireEvent.click(row);
    expect(open).toHaveBeenCalledExactlyOnceWith('https://x/rules/azul.pdf', '_blank', 'noopener,noreferrer');
    fireEvent.click(screen.getByRole('link', { name: 'Open the rulebook for Azul' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(behindTap).toHaveBeenCalledTimes(1);
  });

  it('has no link or tap target without a rulebook, and none while a search is on', async () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: run('NONE') }) });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { unmount } = render(<RulebookRow target={target()} />);
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByText('Rulebook').closest('[role="presentation"]') as HTMLElement);
    expect(open).not.toHaveBeenCalled();
    unmount();
    stubGraphql({ FillInRun: () => ({ fillInRun: run('RUNNING') }) });
    render(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf' })} />);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Find again' })).toBeNull());
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByText('Rulebook').closest('[role="presentation"]') as HTMLElement);
    expect(open).not.toHaveBeenCalled();
  });

  it('keeps a tap on Find or Review from the page behind it', async () => {
    stubGraphql({
      FillInRun: () => ({ fillInRun: run('NONE') }),
      StartFillIn: () => ({ startFillIn: run('SUCCEEDED', [{ name: 'preview', state: 'SUCCEEDED' }]) }),
      RulebookReview: () => ({
        rulebookReview: {
          waiting: true,
          url: 'https://example.test/azul.pdf',
          host: 'example.test',
          publisher: 'Plan B',
          sourceWords: 'The publisher',
          size: 2097152,
          hash: 'abc',
          pdfUrl: 'https://blob.test/a.pdf',
          checks: [{ label: 'Source', ok: true, note: '' }],
        },
      }),
    });
    const behindTap = vi.fn();
    behind(<RulebookRow target={target()} />, behindTap);
    const find = await screen.findByRole('button', { name: 'Find' });
    await waitFor(() => expect(find).toBeEnabled());
    fireEvent.click(find);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    await screen.findByRole('dialog');
    expect(behindTap).not.toHaveBeenCalled();
  });

  it('asks again every ten seconds while a search runs, and not once it has ended or the sheet is gone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let asked = 0;
    stubGraphql({
      FillInRun: () => {
        asked += 1;
        return { fillInRun: run('RUNNING') };
      },
    });
    const { unmount } = render(<RulebookRow target={target()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(asked).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(9_999));
    expect(asked).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(asked).toBe(2);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(asked).toBe(3);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(asked).toBe(4);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(asked).toBe(4);
  });

  it('shows the result of the next look, and keeps waiting when a look fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let asked = 0;
    stubGraphql({
      FillInRun: () => {
        asked += 1;
        if (asked === 2) return gqlError('Not now', 'CONFLICT', 409);
        return { fillInRun: asked === 1 ? run('RUNNING') : run('SUCCEEDED') };
      },
    });
    render(<RulebookRow target={target()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(asked).toBe(2);
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(asked).toBe(3);
    expect(screen.getByRole('status')).toHaveTextContent('Nothing found');
  });

  it('forgets a look that comes back after the sheet moved on to another game', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const late = gate<unknown>();
    let asked = 0;
    stubGraphql({
      FillInRun: (vars) => {
        asked += 1;
        if (vars.id === 'root') return { fillInRun: run('NONE') };
        return asked === 1 ? { fillInRun: run('RUNNING') } : late.promise;
      },
    });
    const { rerender } = render(<RulebookRow target={target()} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(asked).toBe(2);
    rerender(<RulebookRow target={target({ id: 'root' })} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole('status')).toHaveTextContent('None');
    await act(async () => late.resolve({ fillInRun: run('SUCCEEDED') }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole('status')).toHaveTextContent('None');
  });
});

describe('AwardsRow', () => {
  const award = (name: string, year: number | undefined, own = false) => ({ name, year, result: 'Winner', own });
  const props = { own: [], onChange: vi.fn(), matched: true, canGenerate: true, thisYear: 2026 };
  const sheet = () => screen.queryByRole('dialog', { name: 'Awards for Azul' });

  it('lists BoardGameGeek’s honours newest first, a year-less one last, and never the owner’s own among them', () => {
    stubGraphql({});
    render(
      <AwardsRow
        {...props}
        target={target({
          awards: [
            award('Old Prize', 1990),
            award('Undated Prize', undefined),
            award('New Prize', 2020),
            award('Mine', 2010, true),
          ],
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open the awards for Azul' }));
    const theirs = within(within(sheet()!).getByRole('region', { name: 'From BoardGameGeek' }));
    const names = theirs.getAllByText(/Prize/).map((n) => n.textContent);
    expect(names).toEqual(['New Prize', 'Old Prize', 'Undated Prize']);
    expect(theirs.queryByText('Mine')).toBeNull();
  });

  it('counts a game with no awards listed at all as having none', () => {
    stubGraphql({});
    render(<AwardsRow {...props} target={{ ...target(), awards: undefined } as unknown as EditTarget} />);
    expect(screen.getByRole('status')).toHaveTextContent('None');
  });

  it('opens its sheet from a tap anywhere on a matched row, and closes it again', () => {
    stubGraphql({});
    render(<AwardsRow {...props} target={target()} />);
    fireEvent.click(screen.getByText('Awards').closest('[role="presentation"]') as HTMLElement);
    expect(sheet()).toBeInTheDocument();
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Done' }));
    expect(sheet()).toBeNull();
  });

  it('does nothing on a tap of a row with no match, and holds its chevron', () => {
    stubGraphql({});
    render(<AwardsRow {...props} matched={false} target={target()} />);
    fireEvent.click(screen.getByText('Awards').closest('[role="presentation"]') as HTMLElement);
    expect(sheet()).toBeNull();
    expect(screen.getByRole('button', { name: 'Open the awards for Azul' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Match on BoardGameGeek first');
  });

  it('keeps a tap on Generate or the chevron from the page behind it', async () => {
    stubGraphql({ FindAwards: () => ({ findAwards: { gameId: 'azul', awards: [] } }) });
    const behindTap = vi.fn();
    behind(<AwardsRow {...props} target={target()} />, behindTap);
    fireEvent.click(screen.getByRole('button', { name: 'Open the awards for Azul' }));
    expect(behindTap).not.toHaveBeenCalled();
    fireEvent.click(within(sheet()!).getByRole('button', { name: 'Done' }));
    behindTap.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Generate awards' }));
    await waitFor(() => expect(sheet()).toBeInTheDocument());
    expect(behindTap).not.toHaveBeenCalled();
  });

  it('says it is looking while Generate runs, holds the row and chevron, and clears an earlier error', async () => {
    const pending = gate<unknown>();
    let calls = 0;
    const spy = stubGraphql({
      FindAwards: () => {
        calls += 1;
        return calls === 1 ? gqlError('No luck', 'BAD_REQUEST', 400) : pending.promise;
      },
    });
    render(<AwardsRow {...props} target={target()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate awards' }));
    expect(await screen.findByText('No luck')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate awards' }));
    expect(screen.getByRole('status')).toHaveTextContent('Looking…');
    expect(screen.queryByText('No luck')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open the awards for Azul' })).toBeDisabled();
    fireEvent.click(screen.getByText('Awards').closest('[role="presentation"]') as HTMLElement);
    expect(sheet()).toBeNull();
    expect(operations(spy).filter((o) => o.operationName === 'FindAwards')).toHaveLength(2);
  });
});
