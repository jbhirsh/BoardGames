import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { DescriptionsRow, RulebookRow, ToolIdeasRow } from '../components/EditSheetRows';
import { fromWishlist, type EditTarget } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// Descriptions and Rulebook rows (#456, #516): their text, that only Generate
// or Find calls Claude, and opening.

// The pages are drawn by the browser's pdf.js (hooks/useRulebookPages.ts, tested on its own).
const drawn = vi.hoisted(() => ({ pictures: ['data:image/webp;base64,AA==', 'data:image/webp;base64,AA=='] }));
vi.mock('../hooks/useRulebookPages', () => ({
  useRulebookPages: () => ({ pictures: drawn.pictures, pages: 12, failed: false }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  drawn.pictures = ['data:image/webp;base64,AA==', 'data:image/webp;base64,AA=='];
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

const sections = [{ heading: 'The Idea', body: 'Tiles.', unsourced: [], tooLong: [] }];
const draftAnswer = { writeUpDraft: { gameId: 'azul', createdAt: 1, sections } };
const run = (state: string, jobs: { name: string; state: string; summary?: string }[] = []) => ({
  available: true,
  state,
  url: null,
  jobs: jobs.map((j) => ({ summary: null, ...j })),
});
const previewed = run('SUCCEEDED', [{ name: 'preview', state: 'SUCCEEDED' }]);
const review = {
  waiting: true,
  url: 'https://example.test/azul.pdf',
  host: 'example.test',
  publisher: 'Plan B',
  sourceWords: 'The publisher',
  size: 2097152,
  hash: 'abc',
  pdfUrl: 'https://blob.test/fill-in/azul/a.pdf',
  checks: [
    { label: 'Source', ok: true, note: 'Publisher' },
    { label: 'Right game', ok: true, note: '' },
    { label: 'Right edition', ok: false, note: 'It is the 2018 edition.' },
    { label: 'Full rules', ok: true, note: '' },
  ],
};

/** Discards a draft the way the owner does: Edit, remove every section, Publish. */
async function clearDraft() {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  for (let left = screen.queryAllByRole('button', { name: /^Remove section/ }); left.length > 0;) {
    fireEvent.click(left[0]);
    left = screen.queryAllByRole('button', { name: /^Remove section/ });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
}

describe('RulebookRow, opening the pop-up', () => {
  const onSite = () => target({ rules: 'https://x/rules/azul.pdf', rulesBytes: 2097152 });
  const row = () => screen.getByText('Rulebook').closest('[role="presentation"]') as HTMLElement;

  it('opens the book on the site in a pop-up from the row or its link, with a way to the PDF', () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: run('NONE') }) });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<RulebookRow target={onSite()} />);
    for (const tap of [row(), screen.getByRole('link', { name: /Open the rulebook for Azul/ })]) {
      fireEvent.click(tap);
      const sheet = within(screen.getByRole('dialog', { name: 'Rulebook' }));
      expect(sheet.getByRole('img', { name: 'Page 1 of the rulebook for Azul' })).toBeInTheDocument();
      expect(sheet.getByText('12 pages · 2.0 MB')).toBeInTheDocument();
      expect(sheet.getByRole('link', { name: 'Open the PDF in a new tab' })).toHaveAttribute(
        'href',
        'https://x/rules/azul.pdf',
      );
      fireEvent.click(sheet.getByRole('button', { name: 'Close Rulebook' }));
    }
    expect(open).not.toHaveBeenCalled();
  });

  it('leaves a modified click on the link to the browser', () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: run('NONE') }) });
    render(<RulebookRow target={onSite()} />);
    expect(fireEvent.click(screen.getByRole('link', { name: /Open the rulebook/ }), { metaKey: true })).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a found book waiting for approval from the row', async () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: previewed }), RulebookReview: () => ({ rulebookReview: review }) });
    render(<RulebookRow target={target()} />);
    await screen.findByRole('button', { name: 'Review' });
    fireEvent.click(row());
    expect(screen.getByRole('dialog', { name: 'Rulebook found' })).toBeInTheDocument();
  });
});

describe('DescriptionsRow', () => {
  it('says not written, and generates only on a tap', async () => {
    const spy = stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => ({ draftWriteUp: { gameId: 'azul', createdAt: 1, sections } }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Not written');
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'WriteUpDraft')).toBe(true));
    expect(operations(spy).some((o) => o.operationName === 'DraftWriteUp')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(await screen.findByRole('dialog', { name: 'Write-up: Azul' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Draft ready');
  });

  it('keeps focus on the Generate button while Claude writes, so the review hands it back when it closes', async () => {
    let finish!: (answer: unknown) => void;
    stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => new Promise((resolve) => (finish = resolve)),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    const draft = await screen.findByRole('button', { name: 'Generate' });
    draft.focus();
    fireEvent.click(draft);
    const generating = await screen.findByRole('button', { name: 'Generating' });
    expect(generating).toBe(draft);
    expect(generating).toHaveAttribute('aria-disabled', 'true');
    expect(generating).toHaveFocus();
    finish({ draftWriteUp: { gameId: 'azul', createdAt: 1, sections } });
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    fireEvent.keyDown(window, { key: 'Escape' });
    const regenerate = await screen.findByRole('button', { name: 'Regenerate' });
    expect(regenerate).toBe(draft);
    expect(regenerate).toHaveFocus();
  });

  it('shows a draft waiting as ready to review, and closes the review without losing it', async () => {
    stubGraphql({ WriteUpDraft: () => draftAnswer, ToolIdeas: () => ({ toolIdeas: [] }) });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Open the long description for Azul/ }));
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Write-up: Azul' })).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Draft ready');
  });

  it('says Written with Regenerate once the long description is on the site', () => {
    stubGraphql({ WriteUpDraft: () => ({ writeUpDraft: null }) });
    render(<DescriptionsRow target={target({ hasWriteUp: true })} onPublished={vi.fn()} onShort={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Written');
    expect(screen.getByRole('button', { name: 'Regenerate' })).toBeInTheDocument();
  });

  it('shows a drafting spinner while Claude writes, then the API’s words when it fails', async () => {
    let fail: (() => void) | undefined;
    stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () =>
        new Promise((resolve) => {
          fail = () => resolve(gqlError('Claude is busy', 'UPSTREAM', 502));
        }),
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Drafting…'));
    expect(screen.queryByRole('button', { name: 'Generate' })).not.toBeInTheDocument();
    fail?.();
    expect(await screen.findByText('Claude is busy')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generate' })).toBeInTheDocument();
  });

  it('shows why a waiting draft could not be read', async () => {
    stubGraphql({ WriteUpDraft: () => gqlError('No draft for you', 'FORBIDDEN', 403) });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    expect(await screen.findByText('No draft for you')).toBeInTheDocument();
  });

  it('publishes from the review: the row says Written and the sheet is told', async () => {
    const onPublished = vi.fn();
    stubGraphql({
      WriteUpDraft: () => draftAnswer,
      PublishWriteUp: () => ({ publishWriteUp: true }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<DescriptionsRow target={target()} onPublished={onPublished} onShort={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Open the long description for Azul/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(onPublished).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveTextContent('Written');
  });

  it('drops the draft from the row when every section is removed and it is published', async () => {
    stubGraphql({
      WriteUpDraft: () => draftAnswer,
      DiscardWriteUp: () => ({ discardWriteUp: true }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Open the long description for Azul/ }));
    await clearDraft();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Not written'));
  });
});

describe('DescriptionsRow, Generate', () => {
  const generated = (over: Record<string, unknown> = {}) => ({
    draftWriteUp: { gameId: 'azul', createdAt: 1, sections, short: null, shortNote: null, ...over },
  });

  it('hands the one-line description to the sheet, and opens the long one for review', async () => {
    const onShort = vi.fn();
    stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => generated({ short: 'Pick tiles from factories and build a wall, scoring as you go.' }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={onShort} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    expect(onShort).toHaveBeenCalledExactlyOnceWith('Pick tiles from factories and build a wall, scoring as you go.');
  });

  it('leaves the short description alone, and says why, when Claude’s line was refused', async () => {
    const onShort = vi.fn();
    stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => generated({ shortNote: 'the one-line description is more than one sentence' }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={onShort} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    expect(onShort).not.toHaveBeenCalled();
    expect(
      screen.getByText('the one-line description is more than one sentence, so the short description is as it was'),
    ).toBeInTheDocument();
  });

  it('opens the published long description when the row is tapped, and nothing when none is written', async () => {
    stubGraphql({ WriteUpDraft: () => ({ writeUpDraft: null }), ToolIdeas: () => ({ toolIdeas: [] }) });
    const { unmount } = render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Open the long description for Azul/ })).not.toBeInTheDocument();
    unmount();
    render(
      <DescriptionsRow
        target={target({ hasWriteUp: true, writeUp: [{ heading: 'The Idea', body: 'Tiles.' }] })}
        onPublished={vi.fn()}
        onShort={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Open the long description for Azul/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    // A published write-up is not a draft: there is nothing to discard.
    expect(within(sheet).queryByRole('button', { name: /Discard/ })).not.toBeInTheDocument();
  });

  it('opens what the owner just published, not the sections the game had when the sheet opened', async () => {
    stubGraphql({
      WriteUpDraft: () => draftAnswer,
      PublishWriteUp: () => ({ publishWriteUp: true }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(
      <DescriptionsRow
        target={target({ hasWriteUp: true, writeUp: [{ heading: 'Old', body: 'Old text.' }] })}
        onPublished={vi.fn()}
        onShort={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Open the long description for Azul/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Open the long description for Azul/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    expect(within(sheet).getByRole('heading', { level: 3, name: 'The Idea' })).toBeInTheDocument();
    expect(within(sheet).queryByText('Old')).not.toBeInTheDocument();
  });
});

describe('the row pills', () => {
  const size = (button: HTMLElement) => ['h-8', 'w-30'].every((c) => button.classList.contains(c));

  it('are one size whatever their words: Generate, Regenerate, Find and Find again', async () => {
    stubGraphql({ WriteUpDraft: () => ({ writeUpDraft: null }), FillInRun: () => ({ fillInRun: run('NONE') }) });
    const fresh = render(
      <>
        <DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />
        <RulebookRow target={target()} />
      </>,
    );
    expect(size(screen.getByRole('button', { name: 'Generate' }))).toBe(true);
    expect(size(await screen.findByRole('button', { name: 'Find' }))).toBe(true);
    fresh.unmount();
    render(
      <>
        <DescriptionsRow target={target({ hasWriteUp: true })} onPublished={vi.fn()} onShort={vi.fn()} />
        <RulebookRow target={target({ rules: { href: '/rules/azul.pdf', bytes: 1000 } as never })} />
      </>,
    );
    expect(size(screen.getByRole('button', { name: 'Regenerate' }))).toBe(true);
    expect(size(await screen.findByRole('button', { name: 'Find again' }))).toBe(true);
  });
});

describe('RulebookRow', () => {
  it('says none, and searches only on a tap', async () => {
    const spy = stubGraphql({
      FillInRun: () => ({ fillInRun: run('NONE') }),
      StartFillIn: () => ({ startFillIn: run('RUNNING') }),
    });
    render(<RulebookRow target={target()} />);
    expect(screen.getByRole('status')).toHaveTextContent('None');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find' })).toBeEnabled());
    expect(operations(spy).some((o) => o.operationName === 'StartFillIn')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');
  });

  it('says what a finished search left: nothing found, or a failure', async () => {
    const answer = { current: run('SUCCEEDED', [{ name: 'preview', state: 'FAILED' }]) };
    stubGraphql({ FillInRun: () => ({ fillInRun: answer.current }) });
    const { unmount } = render(<RulebookRow target={target()} />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Nothing found'));
    unmount();
    answer.current = run('FAILED');
    render(<RulebookRow target={target()} />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Search failed'));
  });

  it('says searching runs only on the live site where GitHub can’t be reached', async () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: { ...run('NONE'), available: false } }) });
    render(<RulebookRow target={target()} />);
    expect(await screen.findByText('Searching runs only on the live site')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find' })).toBeDisabled();
  });

  it('shows the API’s words when the run can’t be read or started', async () => {
    stubGraphql({
      FillInRun: () => gqlError('No run for you', 'FORBIDDEN', 403),
      StartFillIn: () => gqlError('Another search is going', 'CONFLICT', 409),
    });
    render(<RulebookRow target={target()} />);
    expect(await screen.findByText('No run for you')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('Another search is going')).toBeInTheDocument();
  });

  it('opens a found rulebook to turn through, and approves it', async () => {
    const spy = stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => ({ rulebookReview: review }),
      ApproveRulebook: () => ({ approveRulebook: run('RUNNING') }),
    });
    render(<RulebookRow target={target()} />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Found one'));
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const panel = await screen.findByRole('group', { name: 'Rulebook found for Azul' });
    expect(within(panel).getByText('1 / 2')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Next page' }));
    expect(within(panel).getByText('2 / 2')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Next page' })).toBeDisabled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Previous page' }));
    expect(within(panel).getByText('1 / 2')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Source: example.test' })).toBeInTheDocument();
    expect(within(panel).getByText('It is the 2018 edition.')).toBeInTheDocument();
    expect(within(panel).getByText(/12 pages · 2.0 MB/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Publishing…'));
    expect(operations(spy).find((o) => o.operationName === 'ApproveRulebook')?.variables).toEqual({
      id: 'azul',
      hash: 'abc',
    });
    expect(screen.queryByRole('group', { name: 'Rulebook found for Azul' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument();
  });

  it('turns a rulebook down, closing the review with nothing published', async () => {
    drawn.pictures = ['data:image/webp;base64,AA=='];
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => ({ rulebookReview: review }),
      TurnDownRulebook: () => ({ turnDownRulebook: run('SUCCEEDED') }),
    });
    render(<RulebookRow target={target()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    const panel = await screen.findByRole('group', { name: 'Rulebook found for Azul' });
    expect(within(panel).queryByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Turn down' }));
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Rulebook found for Azul' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('Publishing');
  });

  it('asks again when the review it was shown is gone, and says why when Approve is refused', async () => {
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => ({ rulebookReview: review }),
      ApproveRulebook: () => gqlError('That one changed', 'REVIEW_GONE', 409),
    });
    render(<RulebookRow target={target()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('That one changed')).toBeInTheDocument();
  });

  it('shows why a found rulebook could not be opened', async () => {
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => gqlError('The PDF is gone', 'NOT_FOUND', 404),
    });
    render(<RulebookRow target={target()} />);
    expect(await screen.findByText('The PDF is gone')).toBeInTheDocument();
  });

  it('shows a rulebook already on the site, with a link to open it and a way to find another', async () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: run('NONE') }) });
    render(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf', rulesBytes: 2097152 })} />);
    expect(screen.getByRole('status')).toHaveTextContent('On the site · 2.0 MB');
    const view = screen.getByRole('link', { name: /Open the rulebook for Azul/ });
    expect(view).toHaveAttribute('href', 'https://x/rules/azul.pdf');
    expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View the rulebook for Azul' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Find again' })).toBeEnabled();
  });

  it('shows a search that ended in failure, with the job’s own words, when the sheet opens', async () => {
    stubGraphql({
      FillInRun: () => ({
        fillInRun: run('FAILED', [{ name: 'find', state: 'FAILED', summary: 'Claude refused the sign-in' }]),
      }),
    });
    render(<RulebookRow target={target()} />);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Search failed: Claude refused the sign-in'),
    );
    expect(screen.queryByRole('button', { name: 'Check the search' })).not.toBeInTheDocument();
  });
});

/** A promise the test settles by hand. */
const gate = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

describe('DescriptionsRow, reads and resets', () => {
  it('opens no review until the row is tapped, and closes it again once published or discarded', async () => {
    stubGraphql({
      WriteUpDraft: () => draftAnswer,
      PublishWriteUp: () => ({ publishWriteUp: true }),
      DiscardWriteUp: () => ({ discardWriteUp: true }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    const { unmount } = render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /Open the long description for Azul/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    unmount();
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Open the long description for Azul/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open the long description for Azul/ }));
    await clearDraft();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('reads the draft again for another game, and drops the read when it goes', async () => {
    const signals: AbortSignal[] = [];
    const spy = stubGraphql({
      WriteUpDraft: (_v, init) => {
        if (init?.signal) signals.push(init.signal);
        return { writeUpDraft: null };
      },
    });
    const { rerender, unmount } = render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    await waitFor(() => expect(operations(spy)).toHaveLength(1));
    rerender(<DescriptionsRow target={target({ id: 'root' })} onPublished={vi.fn()} onShort={vi.fn()} />);
    await waitFor(() => expect(operations(spy).map((o) => o.variables)).toEqual([{ id: 'azul' }, { id: 'root' }]));
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    unmount();
    expect(signals[1].aborted).toBe(true);
  });

  it('clears the last error as it drafts again', async () => {
    const second = gate<unknown>();
    let calls = 0;
    stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => {
        calls += 1;
        return calls === 1 ? gqlError('Claude is busy', 'UPSTREAM', 502) : second.promise;
      },
    });
    render(<DescriptionsRow target={target()} onPublished={vi.fn()} onShort={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Generate' }));
    expect(await screen.findByText('Claude is busy')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByText('Claude is busy')).not.toBeInTheDocument();
  });
});

describe('RulebookRow, reads and resets', () => {
  it('only reads the search run for a game that has its rulebook, and shows its size only when known', () => {
    const spy = stubGraphql({ FillInRun: () => ({ fillInRun: run('NONE') }) });
    const { unmount } = render(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf' })} />);
    expect(screen.getByRole('status').textContent).toBe('On the site');
    unmount();
    render(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf', rulesBytes: 3 * 1048576 })} />);
    expect(screen.getByRole('status').textContent).toBe('On the site · 3.0 MB');
    expect(operations(spy).every((o) => o.operationName === 'FillInRun')).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reads the run again for another game, and drops the read when it goes', async () => {
    const signals: AbortSignal[] = [];
    const spy = stubGraphql({
      FillInRun: (_v, init) => {
        if (init?.signal) signals.push(init.signal);
        return { fillInRun: run('NONE') };
      },
    });
    const { rerender, unmount } = render(<RulebookRow target={target()} />);
    await waitFor(() => expect(operations(spy)).toHaveLength(1));
    rerender(<RulebookRow target={target({ id: 'root' })} />);
    await waitFor(() => expect(operations(spy).map((o) => o.variables)).toEqual([{ id: 'azul' }, { id: 'root' }]));
    expect(signals[0].aborted).toBe(true);
    unmount();
    expect(signals[1].aborted).toBe(true);
  });

  it('asks for a review only when a preview job succeeded, and only once', async () => {
    const answers: Record<string, ReturnType<typeof run>> = {
      none: run('SUCCEEDED'),
      other: run('SUCCEEDED', [{ name: 'write-up', state: 'SUCCEEDED' }]),
      failed: run('SUCCEEDED', [{ name: 'preview', state: 'FAILED' }]),
      mixed: run('SUCCEEDED', [
        { name: 'write-up', state: 'FAILED' },
        { name: 'preview', state: 'SUCCEEDED' },
      ]),
    };
    for (const [name, answer] of Object.entries(answers)) {
      const spy = stubGraphql({
        FillInRun: () => ({ fillInRun: answer }),
        RulebookReview: () => ({ rulebookReview: review }),
      });
      const { unmount } = render(<RulebookRow target={target()} />);
      await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent(/^None$/));
      if (name === 'mixed') {
        await screen.findByRole('button', { name: 'Review' });
        expect(operations(spy).filter((o) => o.operationName === 'RulebookReview')).toHaveLength(1);
      } else {
        expect(screen.getByRole('status')).toHaveTextContent('Nothing found');
        expect(operations(spy).some((o) => o.operationName === 'RulebookReview')).toBe(false);
      }
      unmount();
    }
  });

  it('does not ask for the review again once it has it', async () => {
    let asked = 0;
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => {
        asked += 1;
        return asked === 1 ? { rulebookReview: review } : gqlError('Asked twice', 'NOT_FOUND', 404);
      },
    });
    render(<RulebookRow target={target()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    await screen.findByRole('group', { name: 'Rulebook found for Azul' });
    expect(asked).toBe(1);
    expect(screen.queryByText('Asked twice')).not.toBeInTheDocument();
  });

  it('opens no review until Review is tapped, with no Done on it, and closes it from its ✕', async () => {
    stubGraphql({ FillInRun: () => ({ fillInRun: previewed }), RulebookReview: () => ({ rulebookReview: review }) });
    render(<RulebookRow target={target()} />);
    await screen.findByRole('button', { name: 'Review' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const sheet = await screen.findByRole('dialog', { name: 'Rulebook found' });
    expect(within(sheet).queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close Rulebook found' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
  });

  it('shows Searching while a search is being started, and the result once it has', async () => {
    const started = gate<unknown>();
    stubGraphql({
      FillInRun: () => ({ fillInRun: run('NONE') }),
      StartFillIn: () => started.promise,
    });
    render(<RulebookRow target={target()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Searching…');
    started.resolve({ startFillIn: run('SUCCEEDED') });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Nothing found'));
    expect(screen.getByRole('button', { name: 'Find' })).toBeEnabled();
  });

  it('clears an earlier error as a search starts', async () => {
    const started = gate<unknown>();
    stubGraphql({
      FillInRun: () => gqlError('No run for you', 'FORBIDDEN', 403),
      StartFillIn: () => started.promise,
    });
    render(<RulebookRow target={target()} />);
    expect(await screen.findByText('No run for you')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    await waitFor(() => expect(screen.queryByText('No run for you')).not.toBeInTheDocument());
  });

  it('asks for the review again after a failed read and a new search', async () => {
    let asked = 0;
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      StartFillIn: () => ({ startFillIn: previewed }),
      RulebookReview: () => {
        asked += 1;
        return asked === 1 ? gqlError('The PDF is gone', 'NOT_FOUND', 404) : { rulebookReview: review };
      },
    });
    render(<RulebookRow target={target()} />);
    expect(await screen.findByText('The PDF is gone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(asked).toBe(2);
  });

  it('holds the review’s buttons while a decision is out, frees them if it is refused, and clears the error on the next', async () => {
    const first = gate<unknown>();
    let calls = 0;
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => ({ rulebookReview: review }),
      ApproveRulebook: () => {
        calls += 1;
        return calls === 1 ? first.promise : new Promise(() => undefined);
      },
    });
    render(<RulebookRow target={target()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    const panel = within(await screen.findByRole('group', { name: 'Rulebook found for Azul' }));
    fireEvent.click(panel.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(panel.getByRole('button', { name: 'Approve' })).toBeDisabled());
    expect(panel.getByRole('button', { name: 'Turn down' })).toBeDisabled();
    first.resolve(gqlError('Not now', 'CONFLICT', 409));
    expect(await screen.findByText('Not now')).toBeInTheDocument();
    expect(panel.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(panel.getByRole('button', { name: 'Turn down' })).toBeEnabled();
    fireEvent.click(panel.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByText('Not now')).not.toBeInTheDocument();
  });

  it('reads the review again only when the one shown is gone', async () => {
    let asked = 0;
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => {
        asked += 1;
        return { rulebookReview: review };
      },
      ApproveRulebook: () => gqlError('That one changed', 'REVIEW_GONE', 409),
      TurnDownRulebook: () => gqlError('Not now', 'CONFLICT', 409),
    });
    render(<RulebookRow target={target()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    const panel = within(await screen.findByRole('group', { name: 'Rulebook found for Azul' }));
    fireEvent.click(panel.getByRole('button', { name: 'Turn down' }));
    expect(await screen.findByText('Not now')).toBeInTheDocument();
    expect(asked).toBe(1);
    fireEvent.click(panel.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('That one changed')).toBeInTheDocument();
    await waitFor(() => expect(asked).toBe(2));
  });

  it('takes the run a turn down answers, shows no rulebook found, and leaves the next review shut', async () => {
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      StartFillIn: () => ({ startFillIn: previewed }),
      RulebookReview: () => ({ rulebookReview: review }),
      TurnDownRulebook: () => ({ turnDownRulebook: run('NONE') }),
    });
    render(<RulebookRow target={target()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn down' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^None$/));
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('RulebookRow, leaving while the review is read', () => {
  it('drops the review read when it goes', async () => {
    let signal: AbortSignal | undefined;
    const spy = stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: (_v, init) => {
        signal = init?.signal ?? undefined;
        return new Promise(() => undefined);
      },
    });
    const { unmount } = render(<RulebookRow target={target()} />);
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'RulebookReview')).toBe(true));
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});

describe('ToolIdeasRow', () => {
  const idea = {
    id: 1,
    name: 'Round tracker',
    does: 'Counts rounds.',
    how: 'A stepper.',
    why: 'Rounds get lost.',
  };

  it('says how many ideas there are, and opens them in a sheet on a tap anywhere on the row', async () => {
    stubGraphql({ ToolIdeas: () => ({ toolIdeas: [idea] }) });
    render(<ToolIdeasRow target={target()} />);
    expect(await screen.findByText('1 idea')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open the tool ideas for Azul/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Ideas for tools' });
    expect(await within(sheet).findByText('Round tracker')).toBeInTheDocument();
  });

  it('says none yet, and counts down as an idea is dismissed', async () => {
    stubGraphql({
      ToolIdeas: () => ({ toolIdeas: [idea, { ...idea, id: 2, name: 'Score pad' }] }),
      DismissToolIdea: () => ({ dismissToolIdea: true }),
    });
    render(<ToolIdeasRow target={target()} />);
    expect(await screen.findByText('2 ideas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open the tool ideas for Azul/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss: Round tracker' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('1 idea'));
  });

  it('says nothing until the ideas are read, and closes the sheet from its ✕', async () => {
    let answer!: (value: unknown) => void;
    stubGraphql({ ToolIdeas: () => new Promise((resolve) => (answer = resolve)) });
    render(<ToolIdeasRow target={target()} />);
    expect(screen.getByRole('status').textContent).toBe('\u00A0');
    expect(screen.queryByText(/Looking/)).toBeNull();
    await waitFor(() => expect(answer).not.toBeUndefined());
    answer({ toolIdeas: [idea] });
    expect(await screen.findByText('1 idea')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open the tool ideas for Azul/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close Ideas for tools' }));
    expect(screen.queryByRole('dialog', { name: 'Ideas for tools' })).toBeNull();
  });

  it('reads again for another game, and stops reading when it goes', async () => {
    const spy = stubGraphql({ ToolIdeas: () => ({ toolIdeas: [] }) });
    const abort = vi.spyOn(AbortController.prototype, 'abort');
    const view = render(<ToolIdeasRow target={target()} />);
    await screen.findByText('None yet');
    view.rerender(<ToolIdeasRow target={target({ id: 'catan' })} />);
    await waitFor(() => expect(operations(spy).filter((o) => o.operationName === 'ToolIdeas')).toHaveLength(2));
    expect(abort).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(abort).toHaveBeenCalledTimes(2);
  });

  it('says none yet when there are no ideas', async () => {
    stubGraphql({ ToolIdeas: () => ({ toolIdeas: [] }) });
    render(<ToolIdeasRow target={target()} />);
    expect(await screen.findByText('None yet')).toBeInTheDocument();
  });
});

describe('RulebookRow after Approve', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps the size of a published rulebook when the sheet opens again', async () => {
    stubGraphql({
      FillInRun: () => ({
        fillInRun: run('SUCCEEDED', [{ name: 'publish', state: 'SUCCEEDED', summary: 'Published' }]),
      }),
    });
    render(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf', rulesBytes: 2097152 })} />);
    // Once the published run is in, there is no search to offer.
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Find/ })).not.toBeInTheDocument());
    expect(screen.getByRole('status').textContent).toBe('On the site · 2.0 MB');
  });

  /** Waits out one look at a running search, which ends as `ended`. */
  async function lookOnce(ended: ReturnType<typeof run>, onPublished?: () => void) {
    let looks = 0;
    stubGraphql({ FillInRun: () => ({ fillInRun: looks++ === 0 ? run('RUNNING') : ended }) });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<RulebookRow target={target()} onPublished={onPublished} />);
    await screen.findByText('Searching…');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
  }

  it('tells the sheet of a publish among other jobs, and not of a search alone', async () => {
    const onPublished = vi.fn();
    await lookOnce(run('SUCCEEDED', [{ name: 'find', state: 'SUCCEEDED', summary: '' }]), onPublished);
    expect(onPublished).not.toHaveBeenCalled();
    cleanup();
    await lookOnce(
      run('SUCCEEDED', [
        { name: 'find', state: 'SUCCEEDED', summary: '' },
        { name: 'publish', state: 'SUCCEEDED', summary: 'Published' },
      ]),
      onPublished,
    );
    expect(onPublished).toHaveBeenCalledTimes(1);
  });

  it('shows a publish with no one to tell', async () => {
    await lookOnce(run('SUCCEEDED', [{ name: 'publish', state: 'SUCCEEDED', summary: 'Published' }]));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('On the site'));
  });

  it('takes no other job of an approved run for its publish', async () => {
    await approveThen(run('SUCCEEDED', [{ name: 'find', state: 'SUCCEEDED', summary: '' }]));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Nothing found'));
  });

  it('says why where the site cut the publish off, leaving no publish job', async () => {
    await approveThen(run('FAILED', [{ name: 'find', state: 'FAILED', summary: 'The site stopped the run' }]));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Not published'));
    expect(screen.getByText('The site stopped the run')).toBeInTheDocument();
  });

  /** Approves the found rulebook, then answers the next look with `ended`. */
  async function approveThen(ended: ReturnType<typeof run>) {
    let looks = 0;
    stubGraphql({
      FillInRun: () => ({ fillInRun: looks++ === 0 ? previewed : ended }),
      RulebookReview: () => ({ rulebookReview: review }),
      ApproveRulebook: () => ({ approveRulebook: run('RUNNING') }),
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onPublished = vi.fn();
    render(<RulebookRow target={target()} onPublished={onPublished} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Publishing…'));
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    return onPublished;
  }

  it('says the rulebook is on the site once published, and tells the sheet', async () => {
    const onPublished = await approveThen(
      run('SUCCEEDED', [{ name: 'publish', state: 'SUCCEEDED', summary: 'Published: 9 bytes, indexed' }]),
    );
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('On the site'));
    expect(onPublished).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Find/ })).not.toBeInTheDocument();
  });

  it('says why it was not published, and offers another search', async () => {
    const onPublished = await approveThen(
      run('FAILED', [{ name: 'publish', state: 'FAILED', summary: 'Not published: the PDF was refused (no text)' }]),
    );
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Not published'));
    expect(screen.getByRole('alert')).toHaveTextContent('Not published: the PDF was refused (no text)');
    expect(screen.getByRole('button', { name: 'Find' })).toBeEnabled();
    expect(onPublished).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Not published');
  });
});
