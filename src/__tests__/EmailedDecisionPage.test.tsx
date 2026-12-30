import { describe, it, expect, vi, afterEach } from 'vitest';

// The page's sign-in for anyone but the owner: Better Auth's client, faked.
vi.mock('../client/auth', () => ({
  signedInEmail: vi.fn(() => Promise.resolve(null)),
  signInWithGoogle: vi.fn(() => Promise.resolve({ ok: true })),
  signInWithPasskey: vi.fn(() => Promise.resolve({ ok: true })),
}));
import { act, screen, fireEvent, waitFor, within } from '@testing-library/react';
import EmailedDecisionPage from '../components/EmailedDecisionPage';
import { AuthContext } from '../context/authContextValue';
import { signInWithGoogle, signInWithPasskey, signedInEmail } from '../client/auth';
import { GAME_MAX, GAME_MIN } from '../data/suggestionLimits';
import { renderRouted } from './routed';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

const ARKHAM_FOUND = {
  bggId: 15987,
  name: 'Arkham Horror',
  year: 2005,
  min: 1,
  max: 8,
  mins: 240,
  desc: 'Investigate Arkham.',
  kw: ['cooperative', 'thematic'],
  img: 'https://cf.geekdo-images.com/ah.jpg',
  weight: null,
  section: 'coop',
  summary: null,
  honours: [],
};
const ARKHAM = {
  bggId: 15987,
  year: 2005,
  min: 1,
  max: 8,
  mins: 240,
  desc: 'Investigate Arkham.',
  kw: ['cooperative', 'thematic'],
  img: 'https://cf.geekdo-images.com/ah.jpg',
  section: 'coop',
};
const MISSPELT = { game: 'Arkham Horry', name: 'Robin', note: 'Spooky', status: 'PENDING' };

/** The emailed link's suggestion, a preview for each name looked up, and what a decision answers. */
function api({
  suggestion = MISSPELT,
  preview = (game: string): { outcome: string; details: unknown } =>
    game === 'Arkham Horror' ? { outcome: 'FOUND', details: ARKHAM_FOUND } : { outcome: 'NO_MATCH', details: null },
  decided = { decideSuggestion: { item: { game: 'x' }, lookup: null } },
  open,
}: {
  suggestion?: Record<string, unknown>;
  preview?: (game: string) => { outcome: string; details: unknown };
  decided?: unknown;
  open?: Handlers[string];
} = {}) {
  return stubGraphql({
    EmailedSuggestion:
      open ??
      (({ game }) => ({
        emailedSuggestion: { suggestion, preview: preview(String(game ?? suggestion.game)) },
      })),
    DecideByLink: () => decided,
  });
}

/** The page as `admin` (the owner by default) sees it. */
const asOwner = (admin = true) => (
  <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
    <EmailedDecisionPage />
  </AuthContext.Provider>
);
const visit = (path: string, admin = true) => renderRouted(asOwner(admin), [path], path.split('?')[0]);
const approve = (extra = '') => visit(`/approve?id=sug-aaaaaa${extra}`);
const deny = () => visit('/deny?id=sug-aaaaaa');
const sent = (spy: ReturnType<typeof api>, name: string) => operations(spy).filter((o) => o.operationName === name);

describe('EmailedDecisionPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it("looks the friend's spelling up and shows what it found, deciding nothing until Approve is pressed", async () => {
    const spy = api({ suggestion: { ...MISSPELT, game: 'Arkham Horror' } });
    approve();
    expect(await screen.findByRole('heading', { name: 'Approve Arkham Horror?' })).toBeInTheDocument();
    expect(screen.getByText('Robin', { selector: 'strong' }).parentElement).toHaveTextContent(/^Suggested by Robin$/);
    expect(screen.getByRole('blockquote')).toHaveTextContent('“Spooky”');
    expect(screen.getByText('Investigate Arkham.')).toBeInTheDocument();
    expect(screen.getByText('1–8 players · 4 hrs')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Keywords' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cooperative', 'Thematic']);
    expect(screen.getByRole('presentation')).toHaveAttribute('src', ARKHAM_FOUND.img);
    expect(sent(spy, 'EmailedSuggestion').map((o) => o.variables)).toEqual([{ id: 'sug-aaaaaa' }]);
    expect(sent(spy, 'DecideByLink')).toEqual([]);
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(document.querySelector('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('heading', { name: 'Approved' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Arkham Horror is now on the wishlist, credited to Robin.');
    expect(sent(spy, 'DecideByLink').map((o) => o.variables)).toEqual([
      { id: 'sug-aaaaaa', decision: 'APPROVE', game: 'Arkham Horror', details: ARKHAM },
    ]);
  });

  it('says why it found nothing, and approves without details, saying so', async () => {
    const spy = api();
    approve();
    expect(
      await screen.findByText(
        'BoardGameGeek had no match for “Arkham Horry”. Approving adds it without details, to fill in with Edit on the site. Or correct the name below and look it up again.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Arkham Horry is now on the wishlist, credited to Robin. It has no details yet. Sign in on the site to fill them in with Edit.',
    );
    expect(sent(spy, 'DecideByLink')[0].variables).toEqual({
      id: 'sug-aaaaaa',
      decision: 'APPROVE',
      game: 'Arkham Horry',
      details: null,
    });
  });

  it("leaves the details out after an outage, so the approval tries the lookup again, and says what it couldn't fill in", async () => {
    const spy = api({
      preview: () => ({ outcome: 'UNAVAILABLE', details: null }),
      decided: { decideSuggestion: { item: { game: 'Arkham Horry' }, lookup: 'NO_MATCH' } },
    });
    approve();
    expect(
      await screen.findByText(/^BoardGameGeek didn't answer for “Arkham Horry”\. Approving tries again/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Arkham Horry is now on the wishlist, credited to Robin. BoardGameGeek had no match for it',
    );
    expect(sent(spy, 'DecideByLink')[0].variables).not.toHaveProperty('details');
  });

  it('names a missing or refused token', async () => {
    api({ preview: () => ({ outcome: 'NO_TOKEN', details: null }) });
    approve();
    expect(await screen.findByText(/couldn't be looked up: BGG_API_TOKEN isn't set\./)).toBeInTheDocument();
  });

  it('corrects a misspelt name through the address, looking it up again, and approves it under that name', async () => {
    const spy = api();
    const router = approve();
    const box = await screen.findByRole('textbox', { name: 'Wrong game? Correct the name and look it up again.' });
    expect(box).toHaveValue('Arkham Horry');
    expect(box).toHaveAttribute('minlength', String(GAME_MIN));
    expect(box).toHaveAttribute('maxlength', String(GAME_MAX));
    fireEvent.change(box, { target: { value: ' Arkham   Horror ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByRole('heading', { name: 'Approve Arkham Horror?' })).toBeInTheDocument();
    expect(router.state.location).toMatchObject({
      search: '?id=sug-aaaaaa&game=Arkham+Horror',
    });
    expect(screen.getByText('Robin', { selector: 'strong' }).parentElement).toHaveTextContent(
      /^Suggested by Robin as “Arkham Horry”$/,
    );
    expect(screen.getByRole('blockquote')).toHaveTextContent('“Spooky”');
    expect(await screen.findByText('Investigate Arkham.')).toBeInTheDocument();
    expect(sent(spy, 'EmailedSuggestion').at(-1)?.variables).toMatchObject({ game: 'Arkham Horror' });
    expect(sent(spy, 'DecideByLink')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await screen.findByRole('heading', { name: 'Approved' });
    expect(sent(spy, 'DecideByLink')[0].variables).toMatchObject({ game: 'Arkham Horror', details: ARKHAM });
  });

  it('answers a corrected name it cannot look up', async () => {
    api({
      open: ({ game }) =>
        game === 'X'
          ? gqlError('Nothing was looked up: the game must be 2–80 characters.', 'BAD_NAME', 400)
          : { emailedSuggestion: { suggestion: MISSPELT, preview: { outcome: 'NO_MATCH', details: null } } },
    });
    approve('&game=X');
    expect(await screen.findByRole('heading', { name: 'Name not recognised' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nothing was looked up: the game must be 2–80 characters. Go back and try again.',
    );
  });

  it("denies, showing what BoardGameGeek has so the owner sees what's turned down", async () => {
    const spy = api({
      suggestion: { ...MISSPELT, game: 'Arkham Horror' },
      decided: { decideSuggestion: { item: { game: 'Arkham Horror' }, lookup: null } },
    });
    deny();
    expect(await screen.findByRole('heading', { name: 'Deny Arkham Horror?' })).toBeInTheDocument();
    expect(screen.getByText('Investigate Arkham.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(sent(spy, 'EmailedSuggestion')[0].variables).toEqual({ id: 'sug-aaaaaa' });
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(await screen.findByRole('heading', { name: 'Denied' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent("Arkham Horror won't appear on the wishlist.");
    expect(sent(spy, 'DecideByLink')[0].variables).toEqual({ id: 'sug-aaaaaa', decision: 'DENY' });
  });

  it('reads and shows nothing to anyone signed out, offering sign-in that comes back to the page', async () => {
    const spy = api();
    visit('/approve?id=sug-aaaaaa', false);
    expect(await screen.findByText('Sign in as the owner to see this suggestion and decide it.')).toBeInTheDocument();
    expect(screen.queryByText(/Arkham/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalledWith('/approve?id=sug-aaaaaa'));
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeInTheDocument();
    expect(operations(spy)).toEqual([]);
  });

  it("tells someone signed in with another account that it's the owner's to decide", async () => {
    vi.mocked(signedInEmail).mockResolvedValueOnce('friend@example.com');
    const spy = api();
    visit('/deny?id=sug-aaaaaa', false);
    expect(await screen.findByRole('status')).toHaveTextContent(
      "This is the owner's to decide. You're signed in as friend@example.com.",
    );
    expect(operations(spy)).toEqual([]);
  });

  it('tells a stale link the suggestion was already decided, offering nothing to press', async () => {
    api({ suggestion: { ...MISSPELT, status: 'APPROVED' } });
    approve();
    expect(await screen.findByRole('heading', { name: 'Already approved' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Arkham Horry was approved earlier. Nothing changed.');
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('tells a link whose game the owner removed since, the game deleted, that it was removed', async () => {
    // The suggestion keeps its row, its status `removed`, when Remove deletes its game; the page reads it alone.
    const spy = api({ suggestion: { ...MISSPELT, status: 'REMOVED' } });
    deny();
    expect(await screen.findByRole('heading', { name: 'Already removed' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Arkham Horry was removed earlier. Nothing changed.');
    expect(screen.queryByRole('button', { name: 'Deny' })).not.toBeInTheDocument();
    expect(sent(spy, 'DecideByLink')).toEqual([]);
  });

  it('answers a bad, unknown or mismatched link with what is wrong', async () => {
    for (const [code, status, title] of [
      ['BAD_REQUEST', 400, 'Link not recognised'],
      ['NOT_FOUND', 404, 'Suggestion not found'],
      ['FORBIDDEN', 403, 'Link not valid'],
    ] as const) {
      api({ open: () => gqlError(`the ${code} message`, code, status) });
      approve();
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
      expect(screen.getByText(`the ${code} message`)).toBeInTheDocument();
      document.body.innerHTML = '';
    }
  });

  it('says what stopped a decision: decided meanwhile, a name already listed, a bad name, or anything else', async () => {
    for (const [refusal, title, text] of [
      [
        gqlError('Arkham Horry was already denied', 'ALREADY_DECIDED', 409, { status: 'denied' }),
        'Already denied',
        'Arkham Horry was denied earlier. Nothing changed.',
      ],
      [
        gqlError('Arkham Horror is already on the list', 'CONFLICT', 409),
        'Already on the list',
        'Arkham Horror is already on the list. Nothing changed.',
      ],
      [
        gqlError('game must be 2–80 characters', 'BAD_REQUEST', 400),
        'Not approved',
        'Nothing changed: the game must be 2–80 characters. Open the link from the email again.',
      ],
      [gqlError('Server error', 'INTERNAL_SERVER_ERROR', 500), 'Something went wrong', 'Server error'],
    ] as const) {
      api({ decided: refusal });
      approve();
      fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(text);
      document.body.innerHTML = '';
    }
  });

  it('presses once: the button waits while the decision is out', async () => {
    let answer = () => {};
    const spy = stubGraphql({
      EmailedSuggestion: () => ({ emailedSuggestion: { suggestion: MISSPELT, preview: null } }),
      DecideByLink: () =>
        new Promise((resolve) => (answer = () => resolve({ decideSuggestion: { item: null, lookup: 'FOUND' } }))),
    });
    approve();
    const button = await screen.findByRole('button', { name: 'Approve' });
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    fireEvent.click(button);
    answer();
    expect(await screen.findByRole('heading', { name: 'Approved' })).toBeInTheDocument();
    expect(sent(spy, 'DecideByLink')).toHaveLength(1);
    // No preview (no lookup configured): no details, so the server looks it up.
    expect(sent(spy, 'DecideByLink')[0].variables).not.toHaveProperty('details');
  });
});

/** A promise the test settles by hand. */
function gate<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('EmailedDecisionPage: its loading, its refusals and its sign-in', () => {
  afterEach(() => vi.restoreAllMocks());

  const signedOut = (path = '/approve?id=sug-aaaaaa') => {
    const refresh = vi.fn(async () => {});
    renderRouted(
      <AuthContext.Provider value={{ admin: false, loaded: true, refresh }}>
        <EmailedDecisionPage />
      </AuthContext.Provider>,
      [path],
      path.split('?')[0],
    );
    return refresh;
  };
  const google = () => screen.getByRole('button', { name: /Google/ });
  const passkey = () => screen.getByRole('button', { name: /passkey/ });

  it.each([
    ['/approve', 'Approve a suggestion'],
    ['/deny', 'Deny a suggestion'],
  ])('waits for the session before reading anything at %s', (path, title) => {
    const spy = api();
    renderRouted(
      <AuthContext.Provider value={{ admin: true, loaded: false, refresh: vi.fn(async () => {}) }}>
        <EmailedDecisionPage />
      </AuthContext.Provider>,
      [`${path}?id=sug-aaaaaa`],
      path,
    );
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(operations(spy)).toEqual([]);
  });

  it.each([
    ['/approve', 'Approve a suggestion'],
    ['/deny', 'Deny a suggestion'],
  ])("says it is loading the suggestion, under the decision's own title, at %s", async (path, title) => {
    const held = gate<unknown>();
    stubGraphql({ EmailedSuggestion: () => held.promise });
    renderRouted(asOwner(), [`${path}?id=sug-aaaaaa`], path);
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('button', { name: /^(Approve|Deny)$/ })).not.toBeInTheDocument();
  });

  it('shows the sign-in only once it knows nobody is signed in, and no failure before one', async () => {
    const held = gate<string | null>();
    vi.mocked(signedInEmail).mockReturnValueOnce(held.promise);
    signedOut();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('button', { name: /Google/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /passkey/ })).not.toBeInTheDocument();
    await act(() => Promise.resolve(held.resolve(null)));
    expect(google()).toBeEnabled();
    expect(passkey()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps Google busy once it has left for Google, and offers nothing else meanwhile', async () => {
    const held = gate<{ ok: boolean }>();
    vi.mocked(signInWithGoogle).mockReturnValueOnce(held.promise as ReturnType<typeof signInWithGoogle>);
    signedOut();
    await screen.findByRole('button', { name: 'Sign in with Google' });
    fireEvent.click(google());
    expect(screen.getByRole('button', { name: 'Opening Google…' })).toBeDisabled();
    expect(passkey()).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(() => Promise.resolve(held.resolve({ ok: true })));
    expect(screen.getByRole('button', { name: 'Opening Google…' })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says when Google did not start, frees the buttons, and takes the failure back on the next try', async () => {
    const first = gate<{ ok: boolean }>();
    const second = gate<{ ok: boolean }>();
    vi.mocked(signInWithGoogle)
      .mockReturnValueOnce(first.promise as ReturnType<typeof signInWithGoogle>)
      .mockReturnValueOnce(second.promise as ReturnType<typeof signInWithGoogle>);
    signedOut();
    await screen.findByRole('button', { name: 'Sign in with Google' });
    fireEvent.click(google());
    await act(() => Promise.resolve(first.resolve({ ok: false })));
    expect(screen.getByRole('alert')).toHaveTextContent("That didn't sign you in. Try again.");
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
    expect(passkey()).toBeEnabled();
    fireEvent.click(google());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opening Google…' })).toBeDisabled();
  });

  it('signs in with a passkey: busy while it runs, the session refreshed when it works', async () => {
    const held = gate<{ ok: boolean }>();
    vi.mocked(signInWithPasskey).mockReturnValueOnce(held.promise as ReturnType<typeof signInWithPasskey>);
    const refresh = signedOut();
    await screen.findByRole('button', { name: 'Sign in with a passkey' });
    fireEvent.click(passkey());
    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled();
    expect(google()).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(() => Promise.resolve(held.resolve({ ok: true })));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeEnabled();
    expect(google()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says when the passkey did not sign in, frees the buttons, and takes it back on the next try', async () => {
    const second = gate<{ ok: boolean }>();
    vi.mocked(signInWithPasskey)
      .mockResolvedValueOnce({ ok: false, code: 'X' })
      .mockReturnValueOnce(second.promise as ReturnType<typeof signInWithPasskey>);
    const refresh = signedOut();
    await screen.findByRole('button', { name: 'Sign in with a passkey' });
    fireEvent.click(passkey());
    expect(await screen.findByRole('alert')).toHaveTextContent("That didn't sign you in. Try again.");
    expect(refresh).not.toHaveBeenCalled();
    expect(passkey()).toBeEnabled();
    expect(google()).toBeEnabled();
    fireEvent.click(passkey());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says what stopped a decision only as it was said: a code without its status is a link problem, a status is only for its own code', async () => {
    for (const [refusal, title, text] of [
      [gqlError('The link is not valid', 'ALREADY_DECIDED', 409), 'Something went wrong', 'The link is not valid'],
      [
        gqlError('Arkham Horror is already on the list', 'CONFLICT', 409, { status: 'denied' }),
        'Already on the list',
        'Arkham Horror is already on the list. Nothing changed.',
      ],
      [
        gqlError('the game must be 2–80 characters', 'BAD_NAME', 400),
        'Name not recognised',
        'the game must be 2–80 characters Go back and try again.',
      ],
    ] as const) {
      api({ decided: refusal });
      approve();
      fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(text);
      document.body.innerHTML = '';
    }
  });

  it('shows no suggestion of an earlier address once the page moves to another name, and asks for the new one', async () => {
    const calls: Array<{ vars: Record<string, unknown>; signal?: AbortSignal; answer: (v: unknown) => void }> = [];
    stubGraphql({
      EmailedSuggestion: (vars, init) =>
        new Promise((resolve) => calls.push({ vars, signal: init?.signal ?? undefined, answer: resolve })),
    });
    const router = visit('/approve?id=sug-aaaaaa&game=First');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].signal?.aborted).toBe(false);
    await act(async () => {
      await router.navigate('/approve?id=sug-aaaaaa&game=Second');
    });
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0].signal?.aborted).toBe(true);
    expect(calls[1].vars).toEqual({ id: 'sug-aaaaaa', game: 'Second' });
    await act(() => Promise.resolve(calls[1].answer({ emailedSuggestion: { suggestion: MISSPELT, preview: null } })));
    expect(await screen.findByRole('heading', { name: 'Approve Second?' })).toBeInTheDocument();
    // The first lookup's answer comes last, and means nothing now.
    await act(() =>
      Promise.resolve(
        calls[0].answer({
          emailedSuggestion: { suggestion: { ...MISSPELT, name: 'Stale' }, preview: null },
        }),
      ),
    );
    expect(screen.getByRole('heading', { name: 'Approve Second?' })).toBeInTheDocument();
    expect(screen.queryByText('Stale')).not.toBeInTheDocument();
    expect(screen.getByText('Robin', { selector: 'strong' })).toBeInTheDocument();
  });

  it('shows the old suggestion no longer than it takes to ask for the corrected name', async () => {
    const second = gate<unknown>();
    let calls = 0;
    stubGraphql({
      EmailedSuggestion: () =>
        ++calls === 1 ? { emailedSuggestion: { suggestion: MISSPELT, preview: null } } : second.promise,
    });
    approve();
    const box = await screen.findByRole('textbox', { name: 'Wrong game? Correct the name and look it up again.' });
    fireEvent.change(box, { target: { value: 'Arkham Horror' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(await screen.findByRole('heading', { name: 'Approve a suggestion' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByText('Robin')).not.toBeInTheDocument();
  });

  it('is a form that looks the name up without leaving the page', async () => {
    api();
    approve();
    const box = await screen.findByRole('textbox', { name: 'Wrong game? Correct the name and look it up again.' });
    expect(fireEvent.submit(box.closest('form')!)).toBe(false);
  });

  it('says on a denial only who suggested it, whatever name the address carries, and what BoardGameGeek has only when it found it', async () => {
    api({ preview: () => ({ outcome: 'NO_MATCH', details: null }) });
    visit('/deny?id=sug-aaaaaa&game=Something+Else');
    expect(await screen.findByRole('heading', { name: 'Deny Arkham Horry?' })).toBeInTheDocument();
    expect(screen.getByText('Robin', { selector: 'strong' }).parentElement).toHaveTextContent(/^Suggested by Robin$/);
    expect(screen.queryByText(/had no match/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^BoardGameGeek/)).not.toBeInTheDocument();
  });

  it('shows a card only for a lookup that found something, and a line only for one that found nothing', async () => {
    api({ preview: () => ({ outcome: 'FOUND', details: null }) });
    approve();
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.queryByText(/BoardGameGeek/)).not.toBeInTheDocument();
    expect(screen.queryByRole('presentation')).not.toBeInTheDocument();
    document.body.innerHTML = '';

    api({ preview: () => ({ outcome: 'NO_MATCH', details: ARKHAM_FOUND }) });
    approve();
    expect(await screen.findByText(/^BoardGameGeek had no match for “Arkham Horry”/)).toBeInTheDocument();
    expect(screen.queryByText('Investigate Arkham.')).not.toBeInTheDocument();
  });

  it("colours Approve as the page's filled button and Deny as a danger one", async () => {
    api();
    approve();
    const approveButton = await screen.findByRole('button', { name: 'Approve' });
    expect(approveButton).toHaveClass('bg-blue-fill', 'text-on-fill', 'h-11', 'w-full');
    expect(approveButton).not.toHaveClass('bg-danger-bg');
    document.body.innerHTML = '';
    api();
    deny();
    const denyButton = await screen.findByRole('button', { name: 'Deny' });
    expect(denyButton).toHaveClass('bg-danger-bg', 'text-danger-fg', 'border-danger-border', 'h-11', 'w-full');
    expect(denyButton).not.toHaveClass('bg-blue-fill');
  });
});
