import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { LongDescriptionRow, RulebookRow } from '../components/EditSheetRows';
import { fromWishlist, type EditTarget } from '../utils/editTarget';
import type { WishlistItem } from '../data/types';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The Long description and Rulebook rows of the edit sheet (#456): what each
// says, and that only a tap of Draft or Find sets Claude going.

afterEach(() => vi.restoreAllMocks());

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
const draftAnswer = { writeUpDraft: { gameId: 'azul', createdAt: 1, sections } };
const run = (state: string, jobs: { name: string; state: string }[] = []) => ({
  available: true,
  state,
  url: null,
  jobs: jobs.map((j) => ({ ...j, summary: null })),
});
const previewed = run('SUCCEEDED', [{ name: 'preview', state: 'SUCCEEDED' }]);
const review = {
  waiting: true,
  url: 'https://example.test/azul.pdf',
  host: 'example.test',
  publisher: 'Plan B',
  sourceWords: 'The publisher',
  pages: 12,
  size: 2097152,
  hash: 'abc',
  pictures: ['data:image/webp;base64,AA==', 'data:image/webp;base64,AA=='],
  checks: [
    { label: 'Source', ok: true, note: 'Publisher' },
    { label: 'Right game', ok: true, note: '' },
    { label: 'Right edition', ok: false, note: 'It is the 2018 edition.' },
    { label: 'Full rules', ok: true, note: '' },
  ],
};

describe('LongDescriptionRow', () => {
  it('says not written, and drafts only on a tap', async () => {
    const spy = stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => ({ draftWriteUp: { gameId: 'azul', createdAt: 1, sections } }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<LongDescriptionRow target={target()} onPublished={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Not written');
    await waitFor(() => expect(operations(spy).some((o) => o.operationName === 'WriteUpDraft')).toBe(true));
    expect(operations(spy).some((o) => o.operationName === 'DraftWriteUp')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Draft' }));
    expect(await screen.findByRole('dialog', { name: 'Write-up: Azul' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Draft ready');
  });

  it('shows tool ideas only for a game on Coming soon or the shelf, never a wishlist game', async () => {
    const shown = async (place: EditTarget['place']) => {
      stubGraphql({ WriteUpDraft: () => draftAnswer, ToolIdeas: () => ({ toolIdeas: [] }) });
      const { unmount } = render(<LongDescriptionRow target={target({ place })} onPublished={vi.fn()} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
      const sheet = await screen.findByRole('dialog', { name: 'Write-up: Azul' });
      // The ideas sit under the sections, which Edit opens; the section is there before its data arrives.
      fireEvent.click(within(sheet).getByRole('button', { name: 'Edit' }));
      const found = within(sheet).queryByLabelText('Ideas for tools') !== null;
      unmount();
      return found;
    };
    expect(await shown('wanted')).toBe(false);
    expect(await shown('arriving')).toBe(true);
    expect(await shown('owned')).toBe(true);
  });

  it('keeps focus on the Draft button while Claude writes, so the review hands it back when it closes', async () => {
    let finish: (answer: unknown) => void = () => undefined;
    stubGraphql({
      WriteUpDraft: () => ({ writeUpDraft: null }),
      DraftWriteUp: () => new Promise((resolve) => (finish = resolve)),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<LongDescriptionRow target={target()} onPublished={vi.fn()} />);
    const draft = await screen.findByRole('button', { name: 'Draft' });
    draft.focus();
    fireEvent.click(draft);
    const drafting = await screen.findByRole('button', { name: 'Drafting' });
    expect(drafting).toBe(draft);
    expect(drafting).toHaveAttribute('aria-disabled', 'true');
    expect(drafting).toHaveFocus();
    finish({ draftWriteUp: { gameId: 'azul', createdAt: 1, sections } });
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    fireEvent.keyDown(window, { key: 'Escape' });
    const review = await screen.findByRole('button', { name: 'Review' });
    expect(review).toBe(draft);
    expect(review).toHaveFocus();
  });

  it('shows a draft waiting as ready to review, and closes the review without losing it', async () => {
    stubGraphql({ WriteUpDraft: () => draftAnswer, ToolIdeas: () => ({ toolIdeas: [] }) });
    render(<LongDescriptionRow target={target()} onPublished={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    await screen.findByRole('dialog', { name: 'Write-up: Azul' });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Write-up: Azul' })).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Draft ready');
  });

  it('says Written with Redraft once the long description is on the site', () => {
    stubGraphql({ WriteUpDraft: () => ({ writeUpDraft: null }) });
    render(<LongDescriptionRow target={target({ hasWriteUp: true })} onPublished={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Written');
    expect(screen.getByRole('button', { name: 'Redraft' })).toBeInTheDocument();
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
    render(<LongDescriptionRow target={target()} onPublished={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Draft' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Drafting…'));
    expect(screen.queryByRole('button', { name: 'Draft' })).not.toBeInTheDocument();
    fail?.();
    expect(await screen.findByText('Claude is busy')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft' })).toBeInTheDocument();
  });

  it('shows why a waiting draft could not be read', async () => {
    stubGraphql({ WriteUpDraft: () => gqlError('No draft for you', 'FORBIDDEN', 403) });
    render(<LongDescriptionRow target={target()} onPublished={vi.fn()} />);
    expect(await screen.findByText('No draft for you')).toBeInTheDocument();
  });

  it('publishes from the review: the row says Written and the sheet is told', async () => {
    const onPublished = vi.fn();
    stubGraphql({
      WriteUpDraft: () => draftAnswer,
      PublishWriteUp: () => ({ publishWriteUp: true }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<LongDescriptionRow target={target()} onPublished={onPublished} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(onPublished).toHaveBeenCalled());
    expect(screen.getByRole('status')).toHaveTextContent('Written');
  });

  it('drops the draft from the row when it is discarded', async () => {
    stubGraphql({
      WriteUpDraft: () => draftAnswer,
      DiscardWriteUp: () => ({ discardWriteUp: true }),
      ToolIdeas: () => ({ toolIdeas: [] }),
    });
    render(<LongDescriptionRow target={target()} onPublished={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard draft' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Not written'));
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
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Searching…'));
    expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument();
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
    stubGraphql({
      FillInRun: () => ({ fillInRun: previewed }),
      RulebookReview: () => ({ rulebookReview: { ...review, pictures: ['data:image/webp;base64,AA=='] } }),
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

  it('has no Find where the rulebook is already on the site', () => {
    stubGraphql({});
    render(<RulebookRow target={target({ rules: 'https://x/rules/azul.pdf' })} />);
    expect(screen.getByRole('status')).toHaveTextContent('On the site');
    expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument();
  });
});
