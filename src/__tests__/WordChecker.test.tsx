import { describe, it, expect, vi, beforeEach } from 'vitest';
import { urlOf } from './helpers/urlOf';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import * as Sentry from '../client/sentry';
import WordChecker from '../components/WordChecker';
import { loadWordList } from '../client/wordList';

vi.mock('../client/sentry', () => ({
  captureMessage: vi.fn(),
}));

// With no word list (null) the checker asks only the dictionary, as the
// first block tests.
vi.mock('../client/wordList', () => ({ loadWordList: vi.fn(() => Promise.resolve(null)) }));

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(Sentry.captureMessage).mockClear();
  vi.mocked(loadWordList).mockResolvedValue(null);
});

function renderChecker() {
  return render(<WordChecker />);
}

/** Wiktionary's answer for a page it doesn't have. */
const notFound = () =>
  ({ ok: false, status: 404, json: () => Promise.resolve({ status: 404, type: 'Internal error' }) }) as Response;

/** A Wiktionary definition-API body with one English sense. */
function wiktionary(partOfSpeech: string, ...definitions: string[]) {
  return {
    en: [{ partOfSpeech, language: 'English', definitions: definitions.map((definition) => ({ definition })) }],
  };
}

describe('WordChecker', () => {
  it('renders the empty state message', () => {
    renderChecker();
    expect(screen.getByText(/Type a word to check/)).toBeInTheDocument();
  });

  it('renders input and disabled check button', () => {
    renderChecker();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeInTheDocument();
    expect(screen.getByText('Check')).toBeDisabled();
  });

  it('opts the input out of iOS autocapitalise and autocorrect', () => {
    renderChecker();
    const input = screen.getByPlaceholderText('Enter a word...');
    // A dictionary lookup must receive exactly what was typed; iOS would
    // otherwise capitalise the first letter and autocorrect the word.
    expect(input).toHaveAttribute('autocapitalize', 'off');
    expect(input).toHaveAttribute('autocorrect', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(input).toHaveAttribute('enterkeyhint', 'search');
  });

  it('enables check button when input has text', () => {
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    expect(screen.getByText('Check')).not.toBeDisabled();
  });

  it('does not submit when input is empty whitespace', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: '   ' } });
    fireEvent.submit(screen.getByPlaceholderText('Enter a word...').closest('form')!);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows valid result with definitions for a valid word', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          en: [
            {
              partOfSpeech: 'Noun',
              language: 'English',
              definitions: [
                {
                  definition: 'A <a rel="mw:WikiLink" href="/wiki/greeting">greeting</a>',
                  parsedExamples: [{ example: 'She said <b>hello</b>' }],
                },
                { definition: 'An exclamation' },
              ],
            },
          ],
        }),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText('Valid word')).toBeInTheDocument();
    });

    expect(screen.getByText('hello')).toBeInTheDocument();
    expect(screen.getByText('noun')).toBeInTheDocument();
    expect(screen.getByText(/A greeting/)).toBeInTheDocument();
    expect(screen.getByText(/"She said hello"/)).toBeInTheDocument();
    // Wiktionary's text is CC BY-SA 4.0: credit, source, licence, and the change.
    expect(screen.getByText(/^Definitions from/)).toHaveTextContent(
      'Definitions from Wiktionary (CC BY-SA 4.0), shortened',
    );
    expect(screen.getByRole('link', { name: 'Wiktionary' })).toHaveAttribute(
      'href',
      'https://en.wiktionary.org/wiki/hello',
    );
    expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/4.0/',
    );
  });

  it('shows invalid result for an unknown word', async () => {
    // Wiktionary answers a page it doesn't have with a 404 of its own shape.
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(notFound());

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'xyzzy' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText('Not a valid word')).toBeInTheDocument();
    });
    // Only a valid word has a meaning to look up, and an invalid one has no notes at all.
    expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument();
    expect(screen.queryByText('Checking the dictionary…')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('calls a word invalid when Wiktionary has it, but only as something unplayable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve(wiktionary('Article', 'Deliberate misspelling of <a href="/wiki/the">the</a>.')),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'teh' } });
    fireEvent.click(screen.getByText('Check'));

    expect(await screen.findByText('Not a valid word')).toBeInTheDocument();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("says the word could not be checked on a 404 that isn't Wiktionary saying it has no such page", async () => {
    // What a retired or moved route answers.
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ httpCode: 404, httpReason: 'Not Found' }),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'xyzzy' } });
    fireEvent.click(screen.getByText('Check'));

    expect(await screen.findByText("Couldn't check right now")).toBeInTheDocument();
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
  });

  // Only a 404 Anything else says
  // nothing about the word, so calling it invalid would be wrong information.
  it('says the word could not be checked on a network error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network error'));

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'test' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText("Couldn't check right now")).toBeInTheDocument();
    });
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
  });

  it('checks again from the start when nothing could be reached', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network error'));
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'test' } });
    fireEvent.click(screen.getByText('Check'));
    expect(await screen.findByText('Neither the word list nor the dictionary could be reached.')).toBeInTheDocument();

    // The list loads this time.
    vi.mocked(loadWordList).mockResolvedValue(new Set(['test']));
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 503 } as Response);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
  });

  it('waits on the dictionary, box locked, when there is no list to answer from', async () => {
    let answer!: (r: Response) => void;
    vi.spyOn(globalThis, 'fetch').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'test' } });
    fireEvent.click(screen.getByText('Check'));
    expect(await screen.findByText('Checking...')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeDisabled();
    await act(() => {
      answer(notFound());

      return Promise.resolve();
    });
    expect(screen.getByText('Not a valid word')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeEnabled();
  });

  it('puts the box above the answer', () => {
    renderChecker();
    const box = screen.getByPlaceholderText('Enter a word...');
    const empty = screen.getByText(/Type a word to check/);
    expect(box.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([429, 500, 503])('says the word could not be checked on HTTP %i', async (status) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status,
      json: () => Promise.resolve({ title: 'Something went wrong' }),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText("Couldn't check right now")).toBeInTheDocument();
    });
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    expect(screen.queryByText('Valid word')).not.toBeInTheDocument();
    // Whether it's reported is up to client/dictionary.ts (dictionary.test.ts).
    expect(Sentry.captureMessage).not.toHaveBeenCalledWith(
      'word checker: unexpected dictionary response',
      expect.anything(),
    );
  });

  it.each([
    ['senses that are not a list', { en: 'oops' }],
    ['a sense without a part of speech', { en: [{ language: 'English', definitions: [] }] }],
    ['definitions that are not a list', { en: [{ partOfSpeech: 'Noun', definitions: null }] }],
    ['a definition that is not text', { en: [{ partOfSpeech: 'Noun', definitions: [{ definition: 42 }] }] }],
    ['a list instead of an object', []],
    ['null', null],
  ])('says the word could not be checked when a 200 body has %s', async (_label, body) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve(body),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText("Couldn't check right now")).toBeInTheDocument();
    });
    expect(screen.queryByText('Valid word')).not.toBeInTheDocument();
    // Reported once per page load, so dictionary.test.ts checks the report.
  });

  it('says the word could not be checked when a 200 body is not JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => {
        return Promise.reject(new SyntaxError('Unexpected token <'));
      },
    } as unknown as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText("Couldn't check right now")).toBeInTheDocument();
    });
  });

  it('ignores optional fields of the wrong type and keeps the rest', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          en: [
            { partOfSpeech: 'Noun', language: 7, definitions: [{ definition: 'A greeting', parsedExamples: ['x'] }] },
          ],
        }),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Check'));

    await waitFor(() => {
      expect(screen.getByText('Valid word')).toBeInTheDocument();
    });
    expect(screen.getByText(/A greeting/)).toBeInTheDocument();
    expect(screen.queryByText(/"x"/)).not.toBeInTheDocument();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('shows only the senses that make a word playable, two definitions each', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          en: [
            { partOfSpeech: 'Proper noun', language: 'English', definitions: [{ definition: 'A city.' }] },
            {
              partOfSpeech: 'Verb',
              language: 'English',
              definitions: [{ definition: 'To move.' }, { definition: 'To leave.' }, { definition: 'To work.' }],
            },
          ],
        }),
    } as Response);

    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'go' } });
    fireEvent.click(screen.getByText('Check'));

    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    expect(screen.getByText('verb')).toBeInTheDocument();
    expect(screen.getByText(/To leave\./)).toBeInTheDocument();
    expect(screen.queryByText(/To work\./)).not.toBeInTheDocument();
    expect(screen.queryByText('proper noun')).not.toBeInTheDocument();
    expect(screen.queryByText(/A city\./)).not.toBeInTheDocument();
  });
});

describe('WordChecker with the word-game list', () => {
  const ENTRY = wiktionary('Noun', 'A fruit.');
  const ok = (body: unknown) => ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;

  function check(word: string) {
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: word } });
    fireEvent.click(screen.getByText('Check'));
  }

  beforeEach(() => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['banana', 'cat']));
  });

  it('says a listed word is valid before the dictionary answers, then shows its meaning', async () => {
    let answer!: (r: Response) => void;
    vi.spyOn(globalThis, 'fetch').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    check('Banana');

    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    expect(screen.getByText('Looking up the meaning…')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeEnabled();

    answer(ok(ENTRY));
    expect(await screen.findByText(/A fruit\./)).toBeInTheDocument();
    expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument();
  });

  it('keeps a listed word valid when the dictionary is down, just without a meaning', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 522 } as Response);
    check('cat');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument());
    expect(screen.queryByText(/word-game list/)).not.toBeInTheDocument();
  });

  it('asks the dictionary about a word the list lacks, and says so when it has it', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(ok(ENTRY));
    check('qi');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    expect(screen.getByText('Not in our word list, but the dictionary has it.')).toBeInTheDocument();
    expect(urlOf(fetchSpy.mock.calls[0][0])).toBe('https://en.wiktionary.org/api/rest_v1/page/definition/qi');
  });

  it('calls a word neither has not valid', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(notFound());
    check('teh');
    expect(await screen.findByText('Not a valid word')).toBeInTheDocument();
    expect(screen.queryByText(/double-check/)).not.toBeInTheDocument();
  });

  it('shows no meaning for a listed word the dictionary has nothing playable for', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ok(wiktionary('Proper noun', 'A cat.')));
    check('cat');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument());
    expect(screen.queryByText(/A cat\./)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Wiktionary' })).not.toBeInTheDocument();
  });

  it('says at once that the list lacks a word, before the dictionary answers', async () => {
    let answer!: (r: Response) => void;
    vi.spyOn(globalThis, 'fetch').mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    check('teh');
    expect(await screen.findByText('Not in our word list')).toBeInTheDocument();
    expect(screen.getByText('Checking the dictionary…')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeEnabled();
    await act(() => {
      answer(notFound());

      return Promise.resolve();
    });
    expect(screen.getByText('Not a valid word')).toBeInTheDocument();
    expect(screen.queryByText('Checking the dictionary…')).not.toBeInTheDocument();
  });

  it("never calls an unlisted word invalid when the dictionary can't be reached, and can ask again", async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    check('teh');
    expect(await screen.findByText(/couldn't be reached to double-check/)).toBeInTheDocument();
    expect(screen.getByText('Not in our word list')).toBeInTheDocument();
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('notice-warning');

    fetchSpy.mockResolvedValueOnce(ok(ENTRY));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    expect(screen.getByText('Not in our word list, but the dictionary has it.')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("doesn't let an unlisted word's late verdict replace the next word's", async () => {
    const answers: ((r: Response) => void)[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    );
    check('teh');
    expect(await screen.findByText('teh')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'cat' } });
    fireEvent.click(screen.getByText('Check'));
    expect(await screen.findByText('cat')).toBeInTheDocument();
    await act(() => {
      answers[0](notFound());

      return Promise.resolve();
    });
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    expect(screen.getByText('Valid word')).toBeInTheDocument();
  });

  it('gives up on a dictionary that never answers', async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, init) =>
          new Promise((_, reject) => {
            init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          }),
      );
      check('teh');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(screen.getByText('Not in our word list')).toBeInTheDocument();
      expect(screen.getByText(/couldn't be reached to double-check/)).toBeInTheDocument();
      expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['a', 'X.', ' i '])('asks for two letters or more, without a verdict or a lookup, for %j', async (typed) => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    check(typed);
    expect(await screen.findByText('Words need at least two letters.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveClass('notice-info');
    expect(screen.queryByText('Valid word')).not.toBeInTheDocument();
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('takes a two-letter word', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(ok(ENTRY));
    check('qi');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    expect(screen.queryByText(/at least two letters/)).not.toBeInTheDocument();
  });

  it('asks for letters only, without a verdict or a lookup, for anything else', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    check("rock'n'roll");
    expect(await screen.findByText(/one word of letters only/)).toBeInTheDocument();
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("takes a word with a phone's full stop after it", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 522 } as Response);
    check('Cat.');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
  });

  it('keeps the box usable while the list loads', async () => {
    let listReady!: (s: Set<string>) => void;
    vi.mocked(loadWordList).mockReturnValue(
      new Promise((resolve) => {
        listReady = resolve;
      }),
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 522 } as Response);
    check('cat');
    expect(await screen.findByText('Checking...')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter a word...')).toBeEnabled();
    await act(() => {
      listReady(new Set(['cat']));

      return Promise.resolve();
    });
    expect(screen.getByText('Valid word')).toBeInTheDocument();
  });

  it('drops a pending check\'s "Checking..." when letters-only input supersedes it', async () => {
    vi.mocked(loadWordList).mockReturnValue(new Promise(() => {}));
    check('cat');
    expect(await screen.findByText('Checking...')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'two words' } });
    fireEvent.click(screen.getByText('Check'));
    expect(await screen.findByText(/one word of letters only/)).toBeInTheDocument();
    expect(screen.queryByText('Checking...')).not.toBeInTheDocument();
  });

  it('answers a word checked twice from its latest lookup', async () => {
    const answers: ((r: Response) => void)[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    );
    check('teh');
    expect(await screen.findByText('Checking the dictionary…')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Check'));
    await waitFor(() => expect(answers).toHaveLength(2));
    // The first lookup fails after the second was asked; the second answers.
    await act(() => {
      answers[0]({ ok: false, status: 522 } as Response);

      return Promise.resolve();
    });
    expect(screen.queryByText(/couldn't be reached/)).not.toBeInTheDocument();
    await act(() => {
      answers[1](ok(ENTRY));

      return Promise.resolve();
    });
    expect(screen.getByText('Valid word')).toBeInTheDocument();
  });

  it('announces a verdict as it changes, and keeps the box focused on Try again', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(ok(ENTRY));
    check('teh');
    expect(await screen.findByText('Not in our word list')).toBeInTheDocument();
    expect(screen.getByText('teh').closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getByPlaceholderText('Enter a word...')).toHaveFocus();
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
  });

  it('starts loading the list as soon as it appears', () => {
    vi.mocked(loadWordList).mockClear();
    renderChecker();
    expect(loadWordList).toHaveBeenCalledTimes(1);
  });

  it("doesn't give a word another word's late-arriving meaning", async () => {
    const answers: ((r: Response) => void)[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          answers.push(resolve);
        }),
    );
    check('banana');
    expect(await screen.findByText('banana')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'cat' } });
    fireEvent.click(screen.getByText('Check'));
    expect(await screen.findByText('cat')).toBeInTheDocument();

    // banana's lookup answers after cat's check began; cat keeps waiting for its own.
    await act(() => {
      answers[0](ok(ENTRY));

      return Promise.resolve();
    });
    expect(screen.queryByText(/A fruit\./)).not.toBeInTheDocument();
    expect(screen.getByText('Looking up the meaning…')).toBeInTheDocument();
  });
});

/** What Wiktionary answers, word by word, when the test says. */
function heldDictionary() {
  const held = new Map<string, (r: Response) => void>();
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    (url) =>
      new Promise((resolve) => {
        held.set(decodeURIComponent(urlOf(url).split('/').pop()!), resolve);
      }),
  );
  return held;
}
const found = (word: string, ...definitions: string[]) =>
  ({
    ok: true,
    status: 200,
    json: () => Promise.resolve(wiktionary('Noun', ...definitions.map((d) => `${d} (${word})`))),
  }) as Response;
const enter = (word: string) => {
  fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: word } });
  fireEvent.submit(screen.getByPlaceholderText('Enter a word...').closest('form')!);
};
const settled = () => act(async () => {});

describe('WordChecker: what each verdict shows', () => {
  it.each(
    (
      [
        ['valid from the list', new Set(['hello']), 'hello', 'reject', 'Valid word', '✓', 'bg-ok-tint/12'],
        ['invalid', null, 'hello', 'missing', 'Not a valid word', '✗', 'bg-bad-tint/10'],
        ['unlisted', new Set(['other']), 'hello', 'reject', 'Not in our word list', '?', 'bg-info-bg'],
        ['unchecked', null, 'hello', 'reject', "Couldn't check right now", '?', 'bg-gray-tint/12'],
      ] as const
    ).map(([name, list, word, dictionary, text, icon, tint]) => ({
      name,
      list,
      word,
      dictionary,
      text,
      icon,
      tint,
    })),
  )('marks a word $name with its own icon and colours', async ({ list, word, dictionary, text, icon, tint }) => {
    vi.mocked(loadWordList).mockResolvedValue(list);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    if (dictionary === 'reject') fetchSpy.mockRejectedValue(new Error('offline'));
    else fetchSpy.mockResolvedValue(notFound());
    renderChecker();
    enter(word);
    const label = await screen.findByText(text);
    await settled();
    const badge = label.parentElement!;
    expect(badge.querySelector('[aria-hidden="true"]')!.textContent).toBe(icon);
    expect(badge).toHaveClass(tint);
  });

  it("numbers a sense's first two definitions, and shows no third", async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(found('hello', 'One', 'Two', 'Three'));
    renderChecker();
    enter('hello');
    expect(await screen.findByText(/One \(hello\)/)).toBeInTheDocument();
    const numbers = Array.from(document.querySelectorAll('.font-semibold.text-text3')).map((n) => n.textContent);
    expect(numbers).toEqual(['1.', '2.']);
    expect(screen.queryByText(/Three/)).not.toBeInTheDocument();
  });

  it('says a word came from the dictionary only when the list lacked it', async () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['other']));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(found('hello', 'One'));
    const { unmount } = renderChecker();
    enter('hello');
    expect(await screen.findByText('Not in our word list, but the dictionary has it.')).toBeInTheDocument();
    unmount();

    vi.mocked(loadWordList).mockResolvedValue(new Set(['hello']));
    renderChecker();
    enter('hello');
    expect(await screen.findByText(/One \(hello\)/)).toBeInTheDocument();
    expect(screen.queryByText('Not in our word list, but the dictionary has it.')).not.toBeInTheDocument();
  });

  it('says it is asking the dictionary only while it is, and offers the retry only when it could not be reached', async () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['other']));
    const held = heldDictionary();
    renderChecker();
    enter('hello');
    expect(await screen.findByText('Checking the dictionary…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument();
    held.get('hello')!({ ok: false, status: 503 } as Response);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('Checking the dictionary…')).not.toBeInTheDocument();
    expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument();
  });

  it('looks up a meaning only for a word that is valid', async () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['hello']));
    const held = heldDictionary();
    renderChecker();
    enter('hello');
    expect(await screen.findByText('Looking up the meaning…')).toBeInTheDocument();
    held.get('hello')!(found('hello', 'One'));
    expect(await screen.findByText(/One \(hello\)/)).toBeInTheDocument();
    expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument();

    for (const word of ['nope', 'zzzz']) {
      held.clear();
      vi.mocked(loadWordList).mockResolvedValue(word === 'nope' ? null : new Set(['other']));
      enter(word);
      await waitFor(() => expect(held.has(word)).toBe(true));
      held.get(word)!(word === 'nope' ? notFound() : ({ ok: false, status: 503 } as Response));
      await screen.findByText(word === 'nope' ? 'Not a valid word' : 'Not in our word list');
      expect(screen.queryByText('Looking up the meaning…')).not.toBeInTheDocument();
    }
  });

  it('says only what is wrong with something that is not a word: no verdict beside the note', async () => {
    renderChecker();
    enter('hello world');
    expect(await screen.findByText(/Use one word of letters only/)).toBeInTheDocument();
    expect(document.querySelector('.lowercase')).toBeNull();
    expect(screen.queryByText(/Type a word to check/)).not.toBeInTheDocument();
    enter('a');
    expect(await screen.findByText('Words need at least two letters.')).toBeInTheDocument();
    expect(screen.queryByText(/Use one word of letters only/)).not.toBeInTheDocument();
    expect(document.querySelector('.lowercase')).toBeNull();
  });

  it('does nothing for a box of spaces, not even a note, and keeps Check off', () => {
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: '   ' } });
    expect(screen.getByText('Check')).toBeDisabled();
    fireEvent.submit(screen.getByPlaceholderText('Enter a word...').closest('form')!);
    expect(screen.queryByText(/Use one word of letters only/)).not.toBeInTheDocument();
    expect(screen.getByText(/Type a word to check/)).toBeInTheDocument();
  });

  it('is a form: submitting it keeps the page where it is', () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['hello']));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    renderChecker();
    fireEvent.change(screen.getByPlaceholderText('Enter a word...'), { target: { value: 'hello' } });
    expect(fireEvent.submit(screen.getByPlaceholderText('Enter a word...').closest('form')!)).toBe(false);
  });

  it('shows the box to type in only when there is nothing else to say', async () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['hello']));
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    renderChecker();
    enter('hello');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    await settled();
    expect(screen.queryByText(/Type a word to check/)).not.toBeInTheDocument();
    expect(screen.queryByText('Checking...')).not.toBeInTheDocument();
  });

  it('shows Checking... alone while it waits for the list, and the old verdict goes at once', async () => {
    let listed!: (words: Set<string>) => void;
    vi.mocked(loadWordList)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(new Set(['hello']))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            listed = resolve;
          }),
      );
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(notFound());
    renderChecker();
    enter('hello');
    expect(await screen.findByText('Valid word')).toBeInTheDocument();
    await settled();
    enter('world');
    expect(await screen.findByText('Checking...')).toBeInTheDocument();
    expect(screen.queryByText('Valid word')).not.toBeInTheDocument();
    expect(screen.queryByText(/Type a word to check/)).not.toBeInTheDocument();
    await act(() => Promise.resolve(listed(new Set())));
    await screen.findByText('Not a valid word');
    expect(screen.queryByText('Checking...')).not.toBeInTheDocument();
  });

  it('frees the box and drops Checking... once the dictionary has answered with no list', async () => {
    const held = heldDictionary();
    renderChecker();
    enter('hello');
    await waitFor(() => expect(held.has('hello')).toBe(true));
    expect(screen.getByPlaceholderText('Enter a word...')).toBeDisabled();
    expect(screen.getByText('Checking...')).toBeInTheDocument();
    held.get('hello')!(notFound());
    await screen.findByText('Not a valid word');
    expect(screen.getByPlaceholderText('Enter a word...')).toBeEnabled();
    expect(screen.queryByText('Checking...')).not.toBeInTheDocument();
  });
});

describe('WordChecker: only the latest check answers', () => {
  it('ignores a check whose list arrives after a later one began, even when a note came between', async () => {
    let first!: (words: Set<string>) => void;
    let second!: (words: Set<string>) => void;
    vi.mocked(loadWordList)
      .mockResolvedValueOnce(null)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            first = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            second = resolve;
          }),
      );
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    renderChecker();
    enter('hello');
    await waitFor(() => expect(first).toBeDefined());
    enter('a');
    expect(await screen.findByText('Words need at least two letters.')).toBeInTheDocument();
    enter('world');
    await waitFor(() => expect(second).toBeDefined());
    await act(() => Promise.resolve(first(new Set(['hello']))));
    expect(screen.queryByText('hello')).not.toBeInTheDocument();
    expect(screen.getByText('Checking...')).toBeInTheDocument();
    await act(() => Promise.resolve(second(new Set(['world']))));
    expect(await screen.findByText('world')).toBeInTheDocument();
    expect(screen.queryByText('hello')).not.toBeInTheDocument();
  });

  it('ignores the meanings of an earlier word when a later one has been checked', async () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['hello', 'world']));
    const held = heldDictionary();
    renderChecker();
    enter('hello');
    await waitFor(() => expect(held.has('hello')).toBe(true));
    enter('world');
    await waitFor(() => expect(held.has('world')).toBe(true));
    await act(() => Promise.resolve(held.get('hello')!(found('hello', 'Greeting'))));
    expect(screen.queryByText(/Greeting/)).not.toBeInTheDocument();
    expect(screen.getByText('world')).toBeInTheDocument();
    await act(() => Promise.resolve(held.get('world')!(found('world', 'Planet'))));
    expect(await screen.findByText(/Planet \(world\)/)).toBeInTheDocument();
  });

  it("ignores the dictionary's answer for an earlier word when a later one has been checked", async () => {
    vi.mocked(loadWordList).mockResolvedValue(new Set(['other']));
    const held = heldDictionary();
    renderChecker();
    enter('hello');
    await waitFor(() => expect(held.has('hello')).toBe(true));
    enter('world');
    await waitFor(() => expect(held.has('world')).toBe(true));
    await act(() => Promise.resolve(held.get('hello')!(notFound())));
    expect(screen.queryByText('Not a valid word')).not.toBeInTheDocument();
    expect(screen.getByText('Checking the dictionary…')).toBeInTheDocument();
  });
  it('ignores the dictionary alone answering for an earlier word when there is no list', async () => {
    vi.mocked(loadWordList).mockResolvedValue(null);
    const held = heldDictionary();
    renderChecker();
    enter('hello');
    await waitFor(() => expect(held.has('hello')).toBe(true));
    enter('world');
    await waitFor(() => expect(held.has('world')).toBe(true));
    await act(() => Promise.resolve(held.get('hello')!(found('hello', 'Greeting'))));
    expect(screen.queryByText('hello')).not.toBeInTheDocument();
    expect(screen.queryByText(/Greeting/)).not.toBeInTheDocument();
    await act(() => Promise.resolve(held.get('world')!(found('world', 'Planet'))));
    expect(await screen.findByText(/Planet \(world\)/)).toBeInTheDocument();
    expect(screen.queryByText('hello')).not.toBeInTheDocument();
  });
  it('keeps a retry of the dictionary ahead of a slower check begun before it', async () => {
    let list!: (words: Set<string>) => void;
    vi.mocked(loadWordList)
      .mockResolvedValueOnce(new Set(['other']))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            list = resolve;
          }),
      )
      .mockResolvedValue(new Set(['other']));
    const held = new Map<string, (r: Response) => void>();
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      if (calls++ === 0) return Promise.reject(new Error('offline'));
      return new Promise((resolve) => {
        held.set(`call ${calls}`, resolve);
      });
    });
    renderChecker();
    enter('hello');
    await waitFor(() => expect(list).toBeDefined());
    enter('world');
    expect(await screen.findByText("The dictionary couldn't be reached to double-check.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(held.size).toBe(1));
    // The earlier check's list comes in last, and has its word: it is no longer wanted.
    await act(() => Promise.resolve(list(new Set(['hello']))));
    expect(screen.queryByText('hello')).not.toBeInTheDocument();
    expect(screen.getByText('world')).toBeInTheDocument();
    expect(screen.getByText('Checking the dictionary…')).toBeInTheDocument();
  });
});
