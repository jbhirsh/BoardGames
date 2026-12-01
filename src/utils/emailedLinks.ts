/**
 * What the pages behind the owner's emailed links say
 * (components/EmailedDecisionPage.tsx), in the words the API's own
 * confirmation pages used before they moved into the app: why a link can't
 * be used, why BoardGameGeek has nothing for a game and what approving does
 * about it, and what an approval did.
 */
import type { LookupOutcome, PreviewDetails } from './lookupNotice';

/** What a link the API refused is called, by the error's code. */
const PROBLEMS: Record<string, string> = {
  BAD_REQUEST: 'Link not recognised',
  NOT_FOUND: 'Suggestion not found',
  FORBIDDEN: 'Link not valid',
  BAD_NAME: 'Name not recognised',
  AMBIGUOUS: 'Several games share the name',
};

/** The heading for a link (or a corrected name) the API refused. */
export const linkProblem = (code: string | undefined): string =>
  (code !== undefined && PROBLEMS[code]) || 'Something went wrong';

type Miss = Exclude<LookupOutcome, 'found'>;

// Why the approve page has no preview to show, for the name it looked up.
const PREVIEW_MISSES: Record<Miss, (game: string) => string> = {
  ambiguous: (game) => `BoardGameGeek has several games called “${game}”.`,
  'no-match': (game) => `BoardGameGeek had no match for “${game}”.`,
  'no-token': (game) => `“${game}” couldn't be looked up: BGG_API_TOKEN isn't set.`,
  refused: (game) => `“${game}” couldn't be looked up: BoardGameGeek refused the request (check BGG_API_TOKEN).`,
  unavailable: (game) => `BoardGameGeek didn't answer for “${game}”.`,
};

/**
 * Why the approve page has nothing to show for `game`, and what approving
 * does about it: after an outage the approval tries the lookup again;
 * otherwise it adds the game without details.
 */
export function missText(game: string, outcome: Miss): string {
  const advice =
    outcome === 'ambiguous'
      ? 'Approving here would have to guess, so it is refused: choose which one you mean on the site, or correct the name below and look it up again.'
      : outcome === 'unavailable'
        ? 'Approving tries again, and adds it without details if BoardGameGeek still has nothing; or look it up again below.'
        : 'Approving adds it without details, to fill in with Edit on the site; or correct the name below and look it up again.';
  return `${PREVIEW_MISSES[outcome](game)} ${advice}`;
}

/**
 * The details an approval from the page sends: what the preview showed
 * (the caller drops BGG's name for it), null when it found nothing, so the
 * game is approved without any rather than looked up again, and none at
 * all (undefined) when BoardGameGeek didn't answer or no preview came, so
 * the approval looks it up itself.
 */
export function approvalDetails(
  preview: { outcome: LookupOutcome; details?: PreviewDetails } | null,
): PreviewDetails | null | undefined {
  if (!preview || preview.outcome === 'unavailable' || preview.outcome === 'ambiguous') return undefined;
  return preview.outcome === 'found' && preview.details ? preview.details : null;
}

// What the approval says when the lookup filled nothing in, so the owner
// hears about it where they approved rather than from an empty card.
const LOOKUP_NOTES: Record<Miss, string> = {
  ambiguous:
    'BoardGameGeek has several games with that name, so it was not approved: sign in on the site and choose the one you mean.',
  'no-match':
    'BoardGameGeek had no match for it, so it has no players, time or description yet: sign in on the site to fill them in with Edit.',
  'no-token':
    "It couldn't be looked up on BoardGameGeek because BGG_API_TOKEN isn't set, so it has no details yet: sign in on the site to fill them in with Edit.",
  refused:
    'BoardGameGeek refused the request (check BGG_API_TOKEN), so it has no details yet: sign in on the site to fill them in with Edit.',
  unavailable: "BoardGameGeek didn't answer, so it has no details yet: sign in on the site to fill them in with Edit.",
};

/** What an approval did: on the wishlist, credited to its suggester, and what it still lacks. */
export function approvedText(
  game: string,
  name: string,
  lookup: LookupOutcome | undefined,
  details: PreviewDetails | null | undefined,
): string {
  let note = '';
  if (lookup && lookup !== 'found') note = ` ${LOOKUP_NOTES[lookup]}`;
  else if (details === null) note = ' It has no details yet: sign in on the site to fill them in with Edit.';
  return `${game} is now on the wishlist, credited to ${name}.${note}`;
}

// A game night poll's address (#291): `/poll/` and its 16 hex characters, which
// are the whole capability, plain or as a path inside another URL's parameter
// (`%2Fpoll%2F…`, once or twice encoded). Page views and error reports name the page, never the poll.
const POLL_ADDRESS = /(\/|%2F|%252F)poll(\/|%2F|%252F)[0-9a-f]{16}(?![0-9a-f])/gi;
const POLL_ROUTE = '$1poll$2:id';

/** A link's token and a poll's id taken out of a URL, so page views and error reports never carry one. */
export function withoutToken(address: string): string {
  const url = address.replace(POLL_ADDRESS, POLL_ROUTE);
  const parsed = new URL(url, 'https://x.invalid');
  if (!parsed.searchParams.has('token')) return url;
  parsed.searchParams.delete('token');
  const rest = parsed.searchParams.toString();
  const path = `${parsed.pathname}${rest ? `?${rest}` : ''}${parsed.hash}`;
  return parsed.origin === 'https://x.invalid' ? path : `${parsed.origin}${path}`;
}

// A `token` parameter's value in any text, up to the next separator:
// plain (`token=`), or URL-encoded once (`token%3D`, as a link inside
// another's parameter, such as sign-in's `callbackURL`, carries it, its `&`
// as `%26`) or twice.
const TOKEN_VALUE = /(^|[?&#;\s]|%26|%3F|%23|%2526|%253F)(token(?:=|%3D|%253D))(?:(?!%26|%2526)[^&#\s"'])*/gi;

/**
 * Text with every link token's value replaced by `[Filtered]`, wherever it
 * sits: withoutToken works on a URL, this on any text, as span names and
 * log lines carry URLs among other words. Sentry marks what it filters the
 * same way.
 */
export function filterTokens(text: string): string {
  return text.replace(TOKEN_VALUE, '$1$2[Filtered]').replace(POLL_ADDRESS, POLL_ROUTE);
}
