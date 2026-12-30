import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../context/useAuth';
import { usePlayLog } from '../context/usePlayLog';
import {
  addPasskey,
  signedInEmail,
  signInWithGoogle,
  signInWithPasskey,
  signOut,
  type AuthOutcome,
} from '../client/auth';
import { hasPasskeyHere, rememberPasskeyHere } from '../client/passkeyHere';
import { addPasskeyProblem, signInProblem, signOutProblem } from '../utils/signInErrors';
import { GoogleIcon, KeyIcon } from './Icons';
import Notice from './Notice';
import { useConfirm } from './ConfirmSheet';
import { SIGN_IN_INTRO, SIGN_IN_TITLE } from '../data/signIn';
import { pageDescClass, pageHeaderClass, pageTitleClass } from './sharedClasses';
import {
  signInButtonClass,
  signInGhostClass,
  signInPanelClass,
  signInPrimaryClass,
  signInStatusClass,
} from './signInClasses';

/** A full-width button of the panel's, a thumb's height, its icon beside its label. */
const buttonClass = `flex h-11 w-full items-center justify-center gap-3 ${signInButtonClass}`;
const ghostClass = `${buttonClass} ${signInGhostClass}`;
/** The panel's buttons, one under another. */
const stackClass = 'flex flex-col gap-3';

/** Which action is under way, its button saying so and the rest waiting. */
type Busy = 'google' | 'passkey' | 'add' | 'out' | null;

/** A message at the top of the panel: why something failed, or the passkey added or already there. */
type Message = { tone: 'error'; text: string } | { tone: 'added' } | { tone: 'known' } | { tone: 'stale' } | null;

/** The device's refusal of a second passkey for the same account: it has one. */
const ALREADY_HERE = 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED';

/** What to say when each action fails. */
const PROBLEMS = { google: signInProblem, passkey: signInProblem, add: addPasskeyProblem, out: signOutProblem };

/** What the panels' buttons do, and which one is at work. */
interface Actions {
  busy: Busy;
  google: () => void;
  passkey: () => void;
  add: () => void;
  out: () => void;
}

/** Signed in as the owner: the way to the wishlist, this device's passkey and signing out. */
function OwnerPanel({
  error,
  message,
  passkeyHere,
  actions: { busy, google, add, out },
}: {
  error: ReactNode;
  message: Message;
  passkeyHere: boolean;
  actions: Actions;
}) {
  return (
    <>
      {error}
      <p className={`first:-mt-1.25 ${signInStatusClass}`} role="status">
        You're signed in as the owner on this browser.
      </p>
      <div className={`mt-3 ${stackClass}`}>
        {message?.tone === 'added' && <Notice tone="info">Passkey added. Next time, sign in with Face ID.</Notice>}
        {message?.tone === 'known' && (
          <Notice tone="info">This device already has a passkey. Next time, sign in with Face ID.</Notice>
        )}
        {message?.tone === 'stale' && (
          <Notice tone="warning" action={{ label: 'Sign in with Google', onClick: google }}>
            Adding a passkey needs a sign-in from today: sign in with Google again first.
          </Notice>
        )}
        <Link to="/?c=want" className={`${buttonClass} ${signInPrimaryClass}`}>
          Go to the wishlist
        </Link>
        {passkeyHere && message?.tone !== 'added' && message?.tone !== 'known' && (
          <p className={signInStatusClass}>This device has a passkey. Next time, sign in with Face ID.</p>
        )}
        {!passkeyHere && (
          <button type="button" className={ghostClass} disabled={busy !== null} onClick={add}>
            <KeyIcon />
            {busy === 'add' ? 'Adding a passkey…' : 'Add a passkey on this device'}
          </button>
        )}
        <button type="button" className={ghostClass} disabled={busy !== null} onClick={out}>
          {busy === 'out' ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </>
  );
}

/** Signed in as someone else, which opens nothing: signing out is the way on. */
function OtherAccountPanel({
  error,
  email,
  actions: { busy, out },
}: {
  error: ReactNode;
  email: string;
  actions: Actions;
}) {
  return (
    <>
      {error}
      <p className={`first:-mt-1.25 ${signInStatusClass}`} role="status">
        You're signed in as {email}, which isn't the owner's account, so the site works as it does for everyone. To sign
        in as the owner, sign out and choose the owner's Google account.
      </p>
      <button type="button" className={`mt-3 ${ghostClass}`} disabled={busy !== null} onClick={out}>
        {busy === 'out' ? 'Signing out…' : 'Sign out'}
      </button>
    </>
  );
}

function SignedOutPanel({ error, actions: { busy, google, passkey } }: { error: ReactNode; actions: Actions }) {
  return (
    <>
      {error}
      <div className={stackClass}>
        <button type="button" className={ghostClass} disabled={busy !== null} onClick={google}>
          <GoogleIcon />
          {busy === 'google' ? 'Opening Google…' : 'Sign in with Google'}
        </button>
        <button type="button" className={ghostClass} disabled={busy !== null} onClick={passkey}>
          <KeyIcon />
          {busy === 'passkey' ? 'Signing in…' : 'Sign in with a passkey'}
        </button>
      </div>
      <p className={`mt-3 last:-mb-1.25 ${signInStatusClass}`}>
        These controls are the owner's: any other account signs in to nothing extra. A passkey works once you've added
        one on this device.
      </p>
    </>
  );
}

/**
 * /sign-in: the owner's admin entry (api/_auth.ts), unlinked and bookmarked. Google or passkey signed out; a
 * failed return's ?error is read once. Owner: wishlist, passkeys, sign out.
 */
export default function SignInPage() {
  const { admin, loaded, refresh } = useAuth();
  const log = usePlayLog();
  const { ask, dialog } = useConfirm();
  const [params, setParams] = useSearchParams();
  const [message, setMessage] = useState<Message>(() => {
    const code = params.get('error');
    return code ? { tone: 'error', text: signInProblem(code) } : null;
  });
  const [busy, setBusy] = useState<Busy>(null);
  const [passkeyHere, setPasskeyHere] = useState(hasPasskeyHere);
  // The account for a non-owner session; `asked` counts actions that could change it.
  const [asked, setAsked] = useState(0);
  const [account, setAccount] = useState<{ asked: number; email: string | null } | null>(null);

  // The error code has been read: take it (and anything with it) out of the address.
  useEffect(() => {
    if (!params.has('error')) return;
    setParams(
      (now) => {
        now.delete('error');
        now.delete('error_description');
        return now;
      },
      { replace: true },
    );
  }, [params, setParams]);

  // Back from Google, a cached page would still say it's opening Google.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(null);
    };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, []);

  useEffect(() => {
    if (!loaded || admin) return;
    let live = true;
    void signedInEmail().then((email) => {
      if (live) setAccount({ asked, email });
    });
    return () => {
      live = false;
    };
  }, [loaded, admin, asked]);

  /** Runs one action, then shows its failure, or what follows it. */
  const run = async (which: Exclude<Busy, null>, action: () => Promise<AuthOutcome>, after: () => Promise<void>) => {
    setBusy(which);
    setMessage(null);
    const outcome = await action();
    if (outcome.ok) await after();
    else if (which === 'add' && outcome.code === 'SESSION_NOT_FRESH') setMessage({ tone: 'stale' });
    else if (which === 'add' && outcome.code === ALREADY_HERE) {
      knowPasskeyHere();
      setMessage({ tone: 'known' });
    } else
      setMessage({
        tone: 'error',
        text: PROBLEMS[which](outcome.code),
      });
    // A Google sign-in that started has left for Google: its button stays busy.
    if (!(which === 'google' && outcome.ok)) setBusy(null);
  };

  /** This device holds a passkey: say so from now on, rather than offer to add one. */
  const knowPasskeyHere = () => {
    rememberPasskeyHere();
    setPasskeyHere(true);
  };

  /** After a sign-in or out that stays on the page: ask again who this is. */
  const reread = async () => {
    await refresh();
    setAsked((n) => n + 1);
  };

  const google = () =>
    void run(
      'google',
      () => signInWithGoogle(),
      async () => {},
    );
  const passkey = () => void run('passkey', signInWithPasskey, reread);
  const add = () =>
    void run('add', addPasskey, async () => {
      knowPasskeyHere();
      setMessage({ tone: 'added' });
      await refresh();
    });
  // Once signed out, the phone forgets the log's queue and every pad's play, with the names in them.
  const signOutNow = () =>
    void run('out', signOut, async () => {
      log.clear();
      await reread();
    });
  // Signing out deletes unsent plays (#627), so it asks first.
  const out = () => {
    if (log.waiting === 0) return signOutNow();
    ask({
      title: 'Sign out and lose the plays not sent?',
      body: `${log.waiting === 1 ? 'One play saved on this phone hasn’t' : `${log.waiting} plays saved on this phone haven’t`} reached your log yet. Signing out deletes ${log.waiting === 1 ? 'it' : 'them'}.`,
      yes: 'Sign out',
      danger: true,
      run: signOutNow,
    });
  };

  const email = account?.asked === asked ? account.email : undefined;
  const error = message?.tone === 'error' && (
    <Notice tone="error" className="mb-4">
      {message.text}
    </Notice>
  );

  const actions = { busy, google, passkey, add, out };
  let panel: ReactNode = null;
  if (loaded && admin)
    panel = <OwnerPanel error={error} message={message} passkeyHere={passkeyHere} actions={actions} />;
  else if (loaded && typeof email === 'string')
    panel = <OtherAccountPanel error={error} email={email} actions={actions} />;
  else if (loaded && email === null) panel = <SignedOutPanel error={error} actions={actions} />;

  return (
    <>
      {dialog}
      <title>Sign in · The Game Room</title>
      <header className={pageHeaderClass}>
        <div className="mx-auto max-w-110">
          <h1 className={pageTitleClass}>{SIGN_IN_TITLE}</h1>
          <p className={pageDescClass}>{SIGN_IN_INTRO}</p>
        </div>
      </header>
      {panel && <div className={`${signInPanelClass} mx-auto`}>{panel}</div>}
    </>
  );
}
