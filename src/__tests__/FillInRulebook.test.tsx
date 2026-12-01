import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import FillInBox from '../components/FillInBox';
import { AuthContext } from '../context/authContextValue';
import { collectionGame } from '../data/collection';
import { CollectionFixture } from './helpers/GamesFixture';
import { ANSWERED } from './helpers/collection';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The owner's Fill in box (#391), its rulebook row: a run that found and
// previewed a rulebook shows it for approval (its source, what Claude
// checked, its first page) and Approve and Turn down settle it; a run that
// found none says so. The write-up row's states are FillInBox.test.tsx's.

const game = () =>
  collectionGame({
    ...ANSWERED[0],
    id: 'suspicion',
    name: 'Suspicion',
    status: 'OWNED',
    arriving: null,
    detail: [],
    rulebooks: [],
    subgames: [],
  });

const RUN_URL = 'https://github.com/jbhirsh/BoardGames/actions/runs/101';
const jobs = (...list: Array<[string, string, string | null]>) =>
  list.map(([name, state, summary]) => ({ name, state, summary }));
const ended = (list: ReturnType<typeof jobs>) => ({
  fillInRun: { available: true, state: 'SUCCEEDED', url: RUN_URL, jobs: list },
});
const PREVIEWED = ended(
  jobs(
    ['find', 'SUCCEEDED', "Found: acme.test, the publisher's own site"],
    ['preview', 'SUCCEEDED', 'Ready to review: 12 pages from acme.test'],
  ),
);
const REVIEW = {
  rulebookReview: {
    waiting: true,
    url: 'https://acme.test/suspicion.pdf',
    host: 'acme.test',
    publisher: 'Acme Games',
    sourceWords: "The publisher's own site",
    pages: 12,
    size: 2_411_724,
    hash: 'abcdef012345',
    pictures: ['data:image/webp;base64,UklGRg==', 'data:image/webp;base64,UklGRgA='],
    checks: [
      { label: 'Source', ok: true, note: 'the publisher' },
      { label: 'Right game', ok: true, note: 'The cover says Suspicion.' },
      { label: 'Full rules', ok: false, note: 'It looks like a quick start.' },
    ],
  },
};
const RUNNING = { fillInRun: { available: true, state: 'RUNNING', url: RUN_URL, jobs: [] } };

function renderBox(handlers: Handlers) {
  const spy = stubGraphql({ WriteUpDraft: () => ({ writeUpDraft: null }), ...handlers });
  render(
    <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture>
        <FillInBox game={game()} open />
      </CollectionFixture>
    </AuthContext.Provider>,
  );
  return spy;
}

const box = () => screen.getByRole('region', { name: 'Fill in this game' });

describe('the Fill in box, its rulebook row', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows a found rulebook for approval: what was checked, its pages to turn through, and a link to the PDF', async () => {
    renderBox({ FillInRun: () => PREVIEWED, RulebookReview: () => REVIEW });
    const panel = await screen.findByRole('group', { name: 'Rulebook found for Suspicion' });
    expect(within(box()).getByText('A rulebook is waiting for your approval')).toBeInTheDocument();
    expect(within(panel).getByRole('img', { name: 'Page 1 of the rulebook found for Suspicion' })).toHaveAttribute(
      'src',
      'data:image/webp;base64,UklGRg==',
    );
    expect(within(panel).getByRole('link', { name: 'Open the PDF at acme.test' })).toHaveAttribute(
      'href',
      'https://acme.test/suspicion.pdf',
    );
    const checks = within(panel).getByRole('list', { name: 'What Claude checked' });
    const [source, game, full] = within(checks).getAllByRole('listitem');
    expect(source).toHaveTextContent('Source: yes. the publisher');
    expect(within(source!).getByRole('link', { name: 'Source: acme.test' })).toHaveAttribute(
      'href',
      'https://acme.test',
    );
    expect(game).toHaveTextContent('Right game');
    expect(full).toHaveTextContent('Full rules: no. It looks like a quick start. 12 pages · 2.3 MB');
  });

  it('turns through the pages with the arrows, stopping at each end', async () => {
    renderBox({ FillInRun: () => PREVIEWED, RulebookReview: () => REVIEW });
    const panel = await screen.findByRole('group', { name: 'Rulebook found for Suspicion' });
    const [back, forward] = [
      within(panel).getByRole('button', { name: 'Previous page' }),
      within(panel).getByRole('button', { name: 'Next page' }),
    ];
    expect(back).toBeDisabled();
    expect(panel).toHaveTextContent('1 / 2');
    fireEvent.click(forward);
    expect(within(panel).getByRole('img', { name: 'Page 2 of the rulebook found for Suspicion' })).toHaveAttribute(
      'src',
      'data:image/webp;base64,UklGRgA=',
    );
    expect(forward).toBeDisabled();
    fireEvent.click(back);
    expect(within(panel).getByRole('img', { name: /Page 1 of/ })).toBeInTheDocument();
  });

  it('shows a source that is not the publisher with a warning, and no arrows for a single page', async () => {
    const other = {
      rulebookReview: {
        ...REVIEW.rulebookReview,
        pictures: ['data:image/webp;base64,UklGRg=='],
        checks: [{ label: 'Source', ok: false, note: 'Not the publisher' }],
      },
    };
    renderBox({ FillInRun: () => PREVIEWED, RulebookReview: () => other });
    const panel = await screen.findByRole('group', { name: 'Rulebook found for Suspicion' });
    expect(within(panel).getByRole('listitem')).toHaveTextContent('⚠ Source: no. Not the publisher');
    expect(within(panel).queryByRole('button', { name: 'Next page' })).toBeNull();
  });

  it('Approve starts the publish run and takes the review away, saying it is filling in', async () => {
    const spy = renderBox({
      FillInRun: () => PREVIEWED,
      RulebookReview: () => REVIEW,
      ApproveRulebook: () => ({ approveRulebook: RUNNING.fillInRun }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: /Rulebook found/ })).toBeNull());
    expect(within(box()).getByText('Filling in…')).toBeInTheDocument();
    expect(operations(spy).find((op) => op.operationName === 'ApproveRulebook')?.variables).toEqual({
      id: 'suspicion',
      hash: 'abcdef012345',
    });
  });

  it('Turn down starts the draft run from the description and takes the review away', async () => {
    const spy = renderBox({
      FillInRun: () => PREVIEWED,
      RulebookReview: () => REVIEW,
      TurnDownRulebook: () => ({ turnDownRulebook: RUNNING.fillInRun }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Turn down' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: /Rulebook found/ })).toBeNull());
    expect(operations(spy).some((op) => op.operationName === 'TurnDownRulebook')).toBe(true);
  });

  it('reads the review again when Approve finds it replaced, so the next tap names the new PDF', async () => {
    let reads = 0;
    const spy = renderBox({
      FillInRun: () => PREVIEWED,
      RulebookReview: () => {
        reads += 1;
        return reads === 1 ? REVIEW : { rulebookReview: { ...REVIEW.rulebookReview, hash: '999999999999' } };
      },
      ApproveRulebook: ({ hash }) =>
        hash === 'abcdef012345'
          ? gqlError("Suspicion's rulebook review isn't there any more: search again", 'REVIEW_GONE', 409)
          : { approveRulebook: RUNNING.fillInRun },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(reads).toBe(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(within(box()).getByText('Filling in…')).toBeInTheDocument());
    const approvals = operations(spy).filter((op) => op.operationName === 'ApproveRulebook');
    expect(approvals.map((op) => op.variables)).toEqual([
      { id: 'suspicion', hash: 'abcdef012345' },
      { id: 'suspicion', hash: '999999999999' },
    ]);
  });

  it('says what the search came to when it found nothing, and offers Fill in again', async () => {
    renderBox({
      FillInRun: () =>
        ended(
          jobs(
            ['find', 'SUCCEEDED', 'Nothing found: no rulebook turned up.'],
            ['write-up', 'SUCCEEDED', 'Drafted: 2 sections'],
          ),
        ),
    });
    expect(await within(box()).findByText('Nothing found: no rulebook turned up.')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Rulebook found/ })).toBeNull();
    expect(within(box()).getByRole('button', { name: 'Fill in' })).toBeEnabled();
  });

  it('asks for no review until a run has previewed one', async () => {
    const spy = renderBox({ FillInRun: () => ended(jobs(['write-up', 'SUCCEEDED', 'Drafted: 2 sections'])) });
    await within(box()).findByRole('button', { name: 'Fill in' });
    expect(operations(spy).some((op) => op.operationName === 'RulebookReview')).toBe(false);
    expect(within(box()).getByText('No rulebook yet: Rules searches the web')).toBeInTheDocument();
  });
});
