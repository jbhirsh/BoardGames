import { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import SignInPage from '../components/SignInPage';
import { AuthContext } from '../context/authContextValue';
import { PlayLogContext, type PlayLog } from '../context/playLogValue';
import type { Auth } from '../hooks/useAuth';
import { useAuth } from '../context/useAuth';
import type { AuthOutcome } from '../client/auth';
import { renderRouted } from './routed';

/** The page under a session the test can flip between owner and not, from outside. */
const session: { setOwner: (admin: boolean) => void } = { setOwner: () => {} };
function FlippingSession() {
  const [admin, set] = useState(false);
  useEffect(() => {
    session.setOwner = set;
  }, []);
  return (
    <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
      <SignInPage />
    </AuthContext.Provider>
  );
}

/** A promise the test settles by hand. */
function later<T>() {
  let settle: (v: T) => void = () => {};
  const promise = new Promise<T>((r) => (settle = r));
  return { promise, settle };
}

// The page's own words for each state and failure; Better Auth's client
// (client/auth.ts) is the test's.
const client = vi.hoisted(() => ({
  signInWithGoogle: vi.fn<() => Promise<AuthOutcome>>(),
  signInWithPasskey: vi.fn<() => Promise<AuthOutcome>>(),
  addPasskey: vi.fn<() => Promise<AuthOutcome>>(),
  signOut: vi.fn<() => Promise<AuthOutcome>>(),
  signedInEmail: vi.fn<() => Promise<string | null>>(),
}));
vi.mock('../client/auth', () => client);

const OK: AuthOutcome = { ok: true };
const failed = (code: string): AuthOutcome => ({ ok: false, code });

beforeEach(() => {
  for (const fn of Object.values(client)) fn.mockReset();
  client.signedInEmail.mockResolvedValue(null);
  // What this browser remembers about its device's passkey (client/passkeyHere.ts).
  localStorage.clear();
});

/** The page at `entry`, under an owner session state of the test's own. */
function renderPage(over: Partial<Auth> = {}, entry = '/sign-in') {
  const auth: Auth = { admin: false, loaded: true, refresh: vi.fn(async () => {}), ...over };
  const router = renderRouted(
    <AuthContext.Provider value={auth}>
      <SignInPage />
    </AuthContext.Provider>,
    [entry],
    '/sign-in',
  );
  return { auth, router };
}

const googleButton = () => screen.findByRole('button', { name: 'Sign in with Google' });

describe('SignInPage', () => {
  it('is signed out outside the provider, which never refreshes anything', async () => {
    renderRouted(<SignInPage />, ['/sign-in'], '/sign-in');
    expect(await googleButton()).toBeInTheDocument();
    const { result } = renderHook(() => useAuth());
    expect(result.current).toMatchObject({ admin: false, loaded: true });
    await expect(result.current.refresh()).resolves.toBeUndefined();
  });

  it('shows only the heading until the session check settles', () => {
    renderPage({ loaded: false });
    expect(screen.getByRole('heading', { name: 'Owner sign-in' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(client.signedInEmail).not.toHaveBeenCalled();
  });

  it('offers Google and a passkey when signed out, and says whose controls they are', async () => {
    renderPage();
    expect(await googleButton()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeEnabled();
    expect(
      screen.getByText(
        "These controls are the owner's: any other account signs in to nothing extra. A passkey works once you've added one on this device.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('leaves for Google, its button busy while it goes', async () => {
    client.signInWithGoogle.mockResolvedValue(OK);
    renderPage();
    fireEvent.click(await googleButton());
    expect(await screen.findByRole('button', { name: 'Opening Google…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeDisabled();
    expect(client.signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  it("comes back from Google's page (the browser's cached copy) ready to try again", async () => {
    client.signInWithGoogle.mockResolvedValue(OK);
    renderPage();
    fireEvent.click(await googleButton());
    expect(await screen.findByRole('button', { name: 'Opening Google…' })).toBeDisabled();
    // A fresh load of the page isn't the cached copy, and changes nothing.
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    });
    expect(screen.getByRole('button', { name: 'Opening Google…' })).toBeDisabled();
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeEnabled();
  });

  it("says why Google couldn't start", async () => {
    client.signInWithGoogle.mockResolvedValue(failed('NETWORK'));
    renderPage();
    fireEvent.click(await googleButton());
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach The Game Room.");
    expect(await googleButton()).toBeEnabled();
  });

  it.each([
    ['access_denied', 'Signing in with Google was cancelled.'],
    ['state_mismatch', 'That sign-in expired before it finished. Try again.'],
    ['unable_to_get_user_info', "Google couldn't sign you in just now. Try again in a minute."],
    ['email_not_found', "Google didn't share an email address for that account"],
    ['something_new', "Signing in didn't work. Try again."],
  ])(
    "shows Google's %s in its own words at the top of the panel, and takes it out of the address",
    async (code, text) => {
      const { router } = renderPage({}, `/sign-in?error=${code}&error_description=%3Cb%3EEvil%20words%3C%2Fb%3E`);
      expect(await screen.findByRole('alert')).toHaveTextContent(text);
      expect(screen.queryByText(/Evil words/)).not.toBeInTheDocument();
      await waitFor(() => expect(router.state.location.search).toBe(''));
      expect(router.state.historyAction).toBe('REPLACE');
      expect(screen.getByRole('alert')).toHaveTextContent(text);
    },
  );

  it('signs in with a passkey, then asks who this is', async () => {
    client.signInWithPasskey.mockResolvedValue(OK);
    const { auth } = renderPage();
    client.signedInEmail.mockResolvedValue('sam.rivera@gmail.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }));
    await waitFor(() => expect(auth.refresh).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/You're signed in as sam\.rivera@gmail\.com/)).toBeInTheDocument();
  });

  it.each([
    ['AUTH_CANCELLED', 'Signing in with a passkey was cancelled or timed out.'],
    ['ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', 'Signing in with a passkey was cancelled or timed out.'],
    ['PASSKEY_NOT_FOUND', "This site doesn't know that passkey."],
    ['CHALLENGE_NOT_FOUND', 'That sign-in expired before it finished.'],
  ])('says why a passkey sign-in failed (%s)', async (code, text) => {
    client.signInWithPasskey.mockResolvedValue(failed(code));
    const { auth } = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(auth.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in with a passkey' })).toBeEnabled();
  });

  it("says whose account another Google sign-in is, and that it's no one special", async () => {
    client.signedInEmail.mockResolvedValue('sam.rivera@gmail.com');
    client.signOut.mockResolvedValue(OK);
    const { auth } = renderPage();
    expect(await screen.findByRole('status')).toHaveTextContent(
      "You're signed in as sam.rivera@gmail.com, which isn't the owner's account, so the site works as it does for everyone. To sign in as the owner, sign out and choose the owner's Google account.",
    );
    expect(screen.queryByRole('link', { name: 'Go to the wishlist' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /passkey/ })).not.toBeInTheDocument();

    client.signedInEmail.mockResolvedValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await googleButton()).toBeInTheDocument();
    expect(client.signOut).toHaveBeenCalledTimes(1);
    expect(auth.refresh).toHaveBeenCalledTimes(1);
  });

  it('offers the owner the wishlist, a passkey and a sign-out', () => {
    renderPage({ admin: true });
    expect(screen.getByRole('status')).toHaveTextContent("You're signed in as the owner on this browser.");
    expect(screen.getByRole('link', { name: 'Go to the wishlist' })).toHaveAttribute('href', '/?c=want');
    expect(screen.getByRole('button', { name: 'Add a passkey on this device' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
    expect(client.signedInEmail).not.toHaveBeenCalled();
  });

  it("trims a line of text at the panel's edge, so the room around it looks even", async () => {
    renderPage();
    await googleButton();
    expect(screen.getByText(/^These controls are the owner's/)).toHaveClass('last:-mb-1.25');
    cleanup();
    client.signedInEmail.mockResolvedValue('sam.rivera@gmail.com');
    renderPage();
    expect(await screen.findByRole('status')).toHaveClass('first:-mt-1.25');
    cleanup();
    renderPage({ admin: true });
    expect(screen.getByRole('status')).toHaveClass('first:-mt-1.25');
  });

  it('adds a passkey, then says Face ID is next and offers no second one', async () => {
    let resolve: (o: AuthOutcome) => void = () => {};
    client.addPasskey.mockReturnValue(new Promise((r) => (resolve = r)));
    const { auth } = renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    expect(screen.getByRole('button', { name: 'Adding a passkey…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDisabled();
    await act(() => Promise.resolve(resolve(OK)));
    expect(await screen.findByText('Passkey added. Next time, sign in with Face ID.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add a passkey/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the wishlist' })).toBeInTheDocument();
    expect(auth.refresh).toHaveBeenCalledTimes(1);
  });

  it("takes the device's refusal of a second passkey as news that it has one, not as a failure", async () => {
    client.addPasskey.mockResolvedValue(failed('ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'));
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    expect(
      await screen.findByText('This device already has a passkey. Next time, sign in with Face ID.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add a passkey/ })).not.toBeInTheDocument();
  });

  it.each([
    ['added', OK],
    ['already there', failed('ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED')],
  ])('remembers a passkey %s, so the next visit offers none and says why', async (_, outcome) => {
    client.addPasskey.mockResolvedValue(outcome);
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Add a passkey/ })).not.toBeInTheDocument());
    cleanup();
    renderPage({ admin: true });
    expect(screen.getByText('This device has a passkey. Next time, sign in with Face ID.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add a passkey/ })).not.toBeInTheDocument();
  });

  it('still offers a passkey where a failed attempt taught it nothing', async () => {
    client.addPasskey.mockResolvedValue(failed('ERROR_CEREMONY_ABORTED'));
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    await screen.findByRole('alert');
    cleanup();
    renderPage({ admin: true });
    expect(screen.getByRole('button', { name: 'Add a passkey on this device' })).toBeInTheDocument();
  });

  it('asks for Google again first on a session over a day old, which comes back here', async () => {
    client.addPasskey.mockResolvedValue(failed('SESSION_NOT_FRESH'));
    client.signInWithGoogle.mockResolvedValue(OK);
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    const notice = await screen.findByText(/Adding a passkey needs a sign-in from today/);
    expect(notice).toHaveTextContent('Adding a passkey needs a sign-in from today: sign in with Google again first.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() => expect(client.signInWithGoogle).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['ERROR_CEREMONY_ABORTED', 'Adding the passkey was cancelled or timed out.'],
    ['NETWORK', "Couldn't reach The Game Room."],
    ['FAILED_TO_VERIFY_REGISTRATION', 'No passkey was added. Try again.'],
  ])('says why adding a passkey failed (%s)', async (code, text) => {
    client.addPasskey.mockResolvedValue(failed(code));
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: 'Add a passkey on this device' })).toBeEnabled();
  });

  it("signs the owner out on the server, and says so if it couldn't", async () => {
    client.signOut.mockResolvedValue(failed('NETWORK'));
    const { auth } = renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach The Game Room.");
    expect(auth.refresh).not.toHaveBeenCalled();

    client.signOut.mockResolvedValue(failed('HTTP_500'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Signing out didn't work. Try again."));

    client.signOut.mockResolvedValue(OK);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(auth.refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('takes only the error out of the address, keeping whatever else it carries', async () => {
    const { router } = renderPage({}, '/sign-in?foo=bar&error=access_denied&error_description=x');
    await waitFor(() => expect(router.state.location.search).toBe('?foo=bar'));
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('leaves an address with no error alone, and takes one out that arrives later', async () => {
    const { router } = renderPage({}, '/sign-in?foo=bar');
    await googleButton();
    expect(router.state.location.search).toBe('?foo=bar');
    expect(router.state.historyAction).toBe('POP');
    await act(async () => {
      await router.navigate('/sign-in?error=access_denied&foo=bar');
    });
    await waitFor(() => expect(router.state.location.search).toBe('?foo=bar'));
  });

  it('stops listening for the cached page coming back once it is gone', async () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    const added = vi.spyOn(window, 'addEventListener');
    renderPage();
    const [, shown] = added.mock.calls.find(([type]) => type === 'pageshow')!;
    await googleButton();
    cleanup();
    expect(removed).toHaveBeenCalledWith('pageshow', shown);
  });

  it('shows nothing of the panel until it is known who is signed in', async () => {
    const asking = later<string | null>();
    client.signedInEmail.mockReturnValue(asking.promise);
    renderPage();
    const container = document.body;
    expect(client.signedInEmail).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(container.querySelector('.mx-auto.rounded-panel')).toBeNull();
    asking.settle(null);
    expect(await googleButton()).toBeInTheDocument();
    expect(container.querySelector('.mx-auto.rounded-panel')).not.toBeNull();
  });

  it('forgets an answer that comes late, after the session changed under it', async () => {
    const first = later<string | null>();
    const second = later<string | null>();
    client.signedInEmail.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderRouted(<FlippingSession />, ['/sign-in'], '/sign-in');
    expect(client.signedInEmail).toHaveBeenCalledTimes(1);
    act(() => session.setOwner(true));
    expect(screen.getByText("You're signed in as the owner on this browser.")).toBeInTheDocument();
    act(() => session.setOwner(false));
    expect(client.signedInEmail).toHaveBeenCalledTimes(2);
    // The first lookup answers now: it is out of date, and nothing shows of it.
    await act(() => Promise.resolve(first.settle('stale@example.com')));
    expect(screen.queryByText(/stale@example\.com/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await act(() => Promise.resolve(second.settle(null)));
    expect(await googleButton()).toBeInTheDocument();
  });

  it('asks who is signed in again after each sign-in or sign-out, not only the first', async () => {
    client.signInWithPasskey.mockResolvedValue(OK);
    client.signOut.mockResolvedValue(OK);
    const { auth } = renderPage();
    client.signedInEmail.mockResolvedValue('sam.rivera@gmail.com');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }));
    expect(await screen.findByText(/You're signed in as sam\.rivera@gmail\.com/)).toBeInTheDocument();
    // Nothing is left busy after the sign-in.
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
    client.signedInEmail.mockResolvedValue(null);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await googleButton()).toBeInTheDocument();
    expect(auth.refresh).toHaveBeenCalledTimes(2);
    expect(client.signedInEmail).toHaveBeenCalledTimes(3);
  });

  it("shows a sign-out under way, in the owner's panel and in another account's, with its button held", async () => {
    const owner = later<AuthOutcome>();
    client.signOut.mockReturnValueOnce(owner.promise);
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('button', { name: 'Signing out…' })).toBeDisabled();
    cleanup();

    const other = later<AuthOutcome>();
    client.signOut.mockReturnValueOnce(other.promise);
    client.signedInEmail.mockResolvedValue('sam.rivera@gmail.com');
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('button', { name: 'Signing out…' })).toBeDisabled();
  });

  it('shows a passkey sign-in under way on its button', async () => {
    const pending = later<AuthOutcome>();
    client.signInWithPasskey.mockReturnValue(pending.promise);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }));
    expect(await screen.findByRole('button', { name: 'Signing in…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeDisabled();
  });

  it('says this device has a passkey as a status line only once it has one, and not beside its own notice', async () => {
    const note = 'This device has a passkey. Next time, sign in with Face ID.';
    renderPage({ admin: true });
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    client.addPasskey.mockResolvedValue(OK);
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    await screen.findByText('Passkey added. Next time, sign in with Face ID.');
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    cleanup();
    localStorage.setItem('gameroom:passkey', '1');
    renderPage({ admin: true });
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it("says the device's refusal of a second passkey once, not also as the status line", async () => {
    client.addPasskey.mockResolvedValue(failed('ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'));
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Add a passkey on this device' }));
    await screen.findByText('This device already has a passkey. Next time, sign in with Face ID.');
    expect(screen.queryByText('This device has a passkey. Next time, sign in with Face ID.')).not.toBeInTheDocument();
  });

  it('treats the stale-session code as a plain failure when another action meets it', async () => {
    client.signOut.mockResolvedValue(failed('SESSION_NOT_FRESH'));
    renderPage({ admin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Signing out didn't work. Try again.");
    expect(screen.queryByText(/needs a sign-in from today/)).not.toBeInTheDocument();
  });

  it("treats the device's 'already has one' code as a failure when another action meets it", async () => {
    client.signInWithPasskey.mockResolvedValue(failed('ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in with a passkey' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Signing in didn't work. Try again.");
    // Nothing was learned about this device: a later owner visit still offers to add one.
    cleanup();
    renderPage({ admin: true });
    expect(screen.getByRole('button', { name: 'Add a passkey on this device' })).toBeInTheDocument();
  });
});

describe('signing out with plays not sent (#627)', () => {
  const defaultLog: PlayLog = {
    log: vi.fn(),
    edit: vi.fn(),
    remove: vi.fn(),
    retry: vi.fn(),
    clear: vi.fn(),
    status: () => undefined,
    waiting: 0,
    pending: [],
  };
  /** The page with a play log whose `waiting` plays are still to send. */
  function withQueue(waiting: number) {
    const log = { ...defaultLog, waiting, clear: vi.fn() };
    renderRouted(
      <AuthContext.Provider value={{ admin: true, loaded: true, refresh: vi.fn(async () => {}) }}>
        <PlayLogContext.Provider value={log}>
          <SignInPage />
        </PlayLogContext.Provider>
      </AuthContext.Provider>,
      ['/sign-in'],
      '/sign-in',
    );
    return log;
  }

  it('asks first, says how many go, and deletes them only once signed out', async () => {
    client.signOut.mockResolvedValue(OK);
    const log = withQueue(2);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByText('2 plays saved on this phone haven’t reached your log yet. Signing out deletes them.'),
    ).toBeInTheDocument();
    expect(client.signOut).not.toHaveBeenCalled();
    // Red, as it deletes them.
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' })).toHaveClass('text-danger-fg');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(log.clear).toHaveBeenCalledTimes(1));
    expect(client.signOut).toHaveBeenCalledTimes(1);
  });

  it('signs out at once with nothing waiting, and forgets the pads’ plays', async () => {
    client.signOut.mockResolvedValue(OK);
    const log = withQueue(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(log.clear).toHaveBeenCalledTimes(1));
    expect(client.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the plays when signing out fails, and says one play as one', async () => {
    client.signOut.mockResolvedValue(failed('NETWORK'));
    const log = withQueue(1);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByText('One play saved on this phone hasn’t reached your log yet. Signing out deletes it.'),
    ).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(client.signOut).toHaveBeenCalledTimes(1));
    expect(log.clear).not.toHaveBeenCalled();
  });
});
