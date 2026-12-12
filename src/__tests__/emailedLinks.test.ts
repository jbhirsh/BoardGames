// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  approvalDetails,
  approvedText,
  filterTokens,
  linkProblem,
  missText,
  withoutToken,
} from '../utils/emailedLinks';

const DETAILS = {
  bggId: 1,
  name: 'Root',
  min: 2,
  max: 4,
  mins: 90,
  desc: '',
  kw: [],
  section: 'strategy',
  honours: [],
};

describe('emailedLinks', () => {
  it('names a refused link by its code', () => {
    expect(linkProblem('BAD_REQUEST')).toBe('Link not recognised');
    expect(linkProblem('NOT_FOUND')).toBe('Suggestion not found');
    expect(linkProblem('FORBIDDEN')).toBe('Link not valid');
    expect(linkProblem('BAD_NAME')).toBe('Name not recognised');
    expect(linkProblem('AMBIGUOUS')).toBe('Several games share the name');
    expect(linkProblem('INTERNAL_SERVER_ERROR')).toBe('Something went wrong');
    expect(linkProblem(undefined)).toBe('Something went wrong');
  });

  it('says why BoardGameGeek has nothing, and what approving does about it', () => {
    expect(missText('Arkham Horry', 'no-match')).toBe(
      'BoardGameGeek had no match for “Arkham Horry”. Approving adds it without details, to fill in with Edit on the site; or correct the name below and look it up again.',
    );
    expect(missText('Arkham Horry', 'no-token')).toMatch(
      /^“Arkham Horry” couldn't be looked up: BGG_API_TOKEN isn't set\. Approving adds it without details/,
    );
    expect(missText('Arkham Horry', 'refused')).toMatch(
      /^“Arkham Horry” couldn't be looked up: BoardGameGeek refused the request \(check BGG_API_TOKEN\)\. Approving adds/,
    );
    expect(missText('Arkham Horry', 'unavailable')).toBe(
      "BoardGameGeek didn't answer for “Arkham Horry”. Approving tries again, and adds it without details if BoardGameGeek still has nothing; or look it up again below.",
    );
  });

  it('approves with what the preview found, none for a miss, and leaves the lookup to the server otherwise', () => {
    expect(approvalDetails({ outcome: 'found', details: DETAILS })).toBe(DETAILS);
    expect(approvalDetails({ outcome: 'found' })).toBeNull();
    for (const outcome of ['no-match', 'no-token', 'refused'] as const) expect(approvalDetails({ outcome })).toBeNull();
    // Details that came with a miss are not the game's: it is approved without any.
    for (const outcome of ['no-match', 'no-token', 'refused'] as const)
      expect(approvalDetails({ outcome, details: DETAILS })).toBeNull();
    expect(approvalDetails({ outcome: 'unavailable' })).toBeUndefined();
    expect(approvalDetails(null)).toBeUndefined();
  });

  it('says what an approval did, and what the game still lacks', () => {
    expect(approvedText('Root', 'Alex', 'found', DETAILS)).toBe('Root is now on the wishlist, credited to Alex.');
    expect(approvedText('Root', 'Alex', undefined, undefined)).toBe('Root is now on the wishlist, credited to Alex.');
    expect(approvedText('Root', 'Alex', undefined, null)).toBe(
      'Root is now on the wishlist, credited to Alex. It has no details yet: sign in on the site to fill them in with Edit.',
    );
    expect(approvedText('Root', 'Alex', 'no-match', undefined)).toContain('BoardGameGeek had no match for it');
    expect(approvedText('Root', 'Alex', 'no-token', undefined)).toContain("BGG_API_TOKEN isn't set");
    expect(approvedText('Root', 'Alex', 'refused', undefined)).toContain(
      'BoardGameGeek refused the request (check BGG_API_TOKEN)',
    );
    expect(approvedText('Root', 'Alex', 'unavailable', undefined)).toContain("BoardGameGeek didn't answer");
  });

  it('takes a token out of an address, keeping the rest of it', () => {
    expect(withoutToken('https://games.example/approve?id=sug-1&token=abc#x')).toBe(
      'https://games.example/approve?id=sug-1#x',
    );
    expect(withoutToken('/deny?token=abc')).toBe('/deny');
    expect(withoutToken('/?c=want')).toBe('/?c=want');
    expect(withoutToken('https://games.example/poll/0123456789abcdef')).toBe('https://games.example/poll/:id');
    expect(withoutToken('/poll/0123456789abcdef?x=1')).toBe('/poll/:id?x=1');
    expect(withoutToken('/sign-in?callbackURL=%2Fpoll%2F0123456789abcdef')).toBe('/sign-in?callbackURL=%2Fpoll%2F:id');
    expect(withoutToken('/sign-in?callbackURL=%252Fpoll%252F0123456789abcdef')).toBe(
      '/sign-in?callbackURL=%252Fpoll%252F:id',
    );
    expect(withoutToken('/poll/0123456789abcdef0')).toBe('/poll/0123456789abcdef0');
    expect(withoutToken('https://games.example/rules/catan')).toBe('https://games.example/rules/catan');
  });

  it('refuses to guess between several games of one name', () => {
    expect(missText('Root', 'ambiguous')).toBe(
      'BoardGameGeek has several games called “Root”. Approving here would have to guess, so it is refused: choose which one you mean on the site, or correct the name below and look it up again.',
    );
    expect(approvalDetails({ outcome: 'ambiguous' })).toBeUndefined();
    expect(approvalDetails({ outcome: 'ambiguous', details: DETAILS })).toBeUndefined();
    expect(approvedText('Root', 'Alex', 'ambiguous', undefined)).toBe(
      'Root is now on the wishlist, credited to Alex. BoardGameGeek has several games with that name, so it was not approved: sign in on the site and choose the one you mean.',
    );
  });
});

describe('filterTokens', () => {
  it('replaces a token whole, up to the next separator', () => {
    expect(filterTokens('go to /a?token=abc123&b=1')).toBe('go to /a?token=[Filtered]&b=1');
    expect(filterTokens('/a?b=1#token=abc123#x')).toBe('/a?b=1#token=[Filtered]#x');
    expect(filterTokens('say token=abc123 now')).toBe('say token=[Filtered] now');
    expect(filterTokens('say token=abc123"tail')).toBe('say token=[Filtered]"tail');
    expect(filterTokens("say token=abc123'tail")).toBe("say token=[Filtered]'tail");
  });

  it('replaces a token at the very start of the text', () => {
    expect(filterTokens('token=abc123')).toBe('token=[Filtered]');
    expect(filterTokens('TOKEN=abc123')).toBe('TOKEN=[Filtered]');
  });

  it('leaves a word that merely ends in "token"', () => {
    expect(filterTokens('mytoken=abc123')).toBe('mytoken=abc123');
    expect(filterTokens('a/token=abc123')).toBe('a/token=abc123');
  });

  it('replaces a token inside another link’s parameter, encoded once or twice', () => {
    expect(filterTokens('/in?callbackURL=%2Fa%3Ftoken%3Dabc123%26b%3D1')).toBe(
      '/in?callbackURL=%2Fa%3Ftoken%3D[Filtered]%26b%3D1',
    );
    expect(filterTokens('/in?callbackURL=%252Fa%253Ftoken%253Dabc123%2526b%253D1')).toBe(
      '/in?callbackURL=%252Fa%253Ftoken%253D[Filtered]%2526b%253D1',
    );
  });

  it('takes a poll’s id out of the text too', () => {
    expect(filterTokens('GET /poll/0123456789abcdef?token=abc')).toBe('GET /poll/:id?token=[Filtered]');
  });

  it('changes nothing in text with no token', () => {
    expect(filterTokens('GET /rules/catan?page=5')).toBe('GET /rules/catan?page=5');
  });
});
