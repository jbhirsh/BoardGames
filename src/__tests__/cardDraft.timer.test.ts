// Who starts, the timer and the How to play lines of a draft (split from cardDraft.test.ts).
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  siblingLines,
  paragraphLines,
  CARD_TOOLS,
  DRAFT_KINDS,
  parseCards,
  verifyCards,
  type DraftKind,
} from '../../api/_lib/cardDraft';
import type { WriteUpSource } from '../../api/_lib/writeUp';

// cardDraft.ts over a fake model: prompts, parsing, and dropping lines whose
// quote isn't on the cited page. Site answers: gameCardsGenerate.test.ts.

const BOOK = [
  '[Page 1]',
  'Each player takes a board and 5 tiles.',
  'The youngest player goes first, then play passes left.',
  '[Page 2]',
  'You score 1 point for every 3 coins you keep and 2 points for each',
  'building you built. The game ends when a player has 30 points; the',
  'player with the most points wins. Scores never go below zero.',
  'A de-',
  'velopment card is worth 4 points.',
  'A team turn lasts 60 seconds and the team to reach 25 points wins.',
].join('\n');
const SRC: WriteUpSource = { name: 'Azul', players: '2–4', dur: '30 min', description: 'Tiles.', rulebooks: [BOOK] };

const at = (page: number, quote: string, book = 1) => ({ book, page, quote });
const Q_SETUP = 'Each player takes a board and 5 tiles.';
const Q_FIRST = 'The youngest player goes first, then play passes left.';
const Q_COINS = 'You score 1 point for every 3 coins you keep and 2 points for each building you built.';
const Q_TEAM = 'A team turn lasts 60 seconds and the team to reach 25 points wins.';
const Q_END = 'The game ends when a player has 30 points; the player with the most points wins.';

const SETUP = {
  counts: [4, 2, 3, 3],
  lines: [
    {
      text: 'Give each player a board and {5} tiles.',
      counts: null,
      level: null,
      starts: false,
      sources: [at(1, Q_SETUP)],
    },
    { text: 'The youngest goes first.', counts: [2, 9], level: 'new', starts: true, sources: [at(1, Q_FIRST)] },
  ],
};
const SCORING = {
  rules: [
    { text: 'Score **1** point for every **3** coins.', counts: null, outcome: null, sources: [at(2, Q_COINS)] },
    { text: 'The game ends at **30** points.', counts: null, outcome: 'win', sources: [at(2, Q_END)] },
  ],
};
const HOWTO = {
  lines: [
    { section: 'turn', text: 'Play passes to the left.', counts: null, level: null, sources: [at(1, Q_FIRST)] },
    { section: 'goal', text: 'Reach **30** points first.', counts: [2, 9], level: null, sources: [at(2, Q_END)] },
  ],
};

const verify = (answer: Record<string, unknown>, kinds: DraftKind[] = [...DRAFT_KINDS], src = SRC) => {
  const parsed = parseCards(JSON.stringify(answer), kinds);
  if ('refused' in parsed) throw new Error(parsed.refused);
  return verifyCards(parsed, src, kinds);
};

const toolSchema = (kind: string) =>
  CARD_TOOLS.find((t) => t.name === `save_${kind}`)!.input_schema as unknown as {
    properties: Record<string, unknown>;
    required: string[];
  };

/** The listed block between a finding's tags. */
const listed = (finding: string | undefined, tag: string) => finding?.split(`<${tag}>\n`)[1]?.split(`\n</${tag}>`)[0];
const rules = (...lines: (string | Record<string, unknown>)[]) => ({
  rules: lines.map((line) => (typeof line === 'string' ? { text: line } : line)),
});

describe('verifyCards: How to play phases and lists', () => {
  const run = (lines: Record<string, unknown>[]) => verify({ howto: { lines } }, ['howto']);
  const line = (over: Record<string, unknown>) => ({ ...HOWTO.lines[0], ...over });
  const stored = (out: ReturnType<typeof run>) =>
    (out.cards.howto as { lines: { text: string; phase: string | null }[] }).lines;

  it('keeps a turn line its phase and a forgotten rule its topic, trimmed, and gives one elsewhere none', () => {
    const out = run([
      line({ phase: ' Upkeep ' }),
      line({ phase: 'Mythos', section: 'forget' }),
      line({ phase: 'P'.repeat(41) }),
      line({ phase: 'Goal', section: 'goal' }),
      line({}),
    ]);
    // Lines come back in section order: goal, turn, forget.
    expect(stored(out).map((l) => l.phase)).toEqual([null, 'Upkeep', null, null, 'Mythos']);
  });

  it('writes long words in capitals normally, keeping short forms, numerals and spelled words', () => {
    const text = 'Draw HOGWARTS cards: VOLDEMORTs, VP, XVIII, SPOON, DONKEY, S-P-O-O-N and CIVIL.';
    expect(stored(run([line({ text })])).map((l) => l.text)).toEqual([
      'Draw Hogwarts cards: Voldemorts, VP, XVIII, SPOON, DONKEY, S-P-O-O-N and Civil.',
    ]);
    const out = run([line({ phase: 'DARK ARTS' })]);
    // Only words of five capitals or more, so the prompt decides "DARK" and "ARTS".
    expect(stored(out).map((l) => l.phase)).toEqual(['DARK ARTS']);
  });

  it('reads a step’s own number as no figure, but a number in the step’s words as one', () => {
    const steps = 'Play passes to the left.\n1. First step.\n2. Second step.\n3. Third step.\n4. Fourth step.';
    expect(stored(run([line({ text: steps })])).map((l) => l.text)).toEqual([steps]);
    const out = run([line({ text: 'Play passes to the left.\n- Draw 4 cards.' })]);
    expect(out.cards.howto).toBeUndefined();
    expect(out.unsourced[0].reason).toBe('its 4 is not in its quote');
  });

  it('reads only a number that opens a line as a step’s, of up to two digits, and tidies the lines', () => {
    expect(run([line({ text: 'Play passes to the left.\nDraw 4. Then pass.' })]).unsourced[0].reason).toBe(
      'its 4 is not in its quote',
    );
    const ten = stored(run([line({ text: 'Play passes to the left.\n\n  9. Ninth step.\n10) Tenth step.' })]));
    expect(ten.map((l) => l.text)).toEqual(['Play passes to the left.\n9. Ninth step.\n10) Tenth step.']);
  });

  it('lets a setup step and a scoring rule number their steps and run to 400 characters, as a How to play line does', () => {
    const listed = (text: string, n: number) => `${text}\n1. Take it.\n\n 2. ${'a'.repeat(n - text.length - 16)}`;
    const step = (n: number) => ({ setup: { ...SETUP, lines: [{ ...SETUP.lines[0], text: listed('Set up:', n) }] } });
    const rule = (n: number) => ({ scoring: { rules: [{ ...SCORING.rules[0], text: listed('Score:', n) }] } });
    expect(verify(step(400), ['setup']).cards.setup!.lines[0].text).toEqual([
      `Set up:\n1. Take it.\n2. ${'a'.repeat(377)}`,
    ]);
    expect(verify(rule(400), ['scoring']).cards.scoring!.rules[0].text).toMatch(/^Score:\n1\. Take it\.\n2\. a{378}$/);
    for (const [answer, kind] of [
      [step(401), 'setup'],
      [rule(401), 'scoring'],
    ] as const) {
      expect(verify(answer, [kind]).unsourced[0].reason).toBe('the line is longer than 400 characters');
    }
    // Only the number that opens a step is no figure of the rule.
    const figure = { ...SCORING.rules[0], text: `${SCORING.rules[0].text}\n1. Take 4 more.` };
    expect(verify({ scoring: { rules: [figure] } }, ['scoring']).unsourced[0].reason).toBe('its 4 is not in its quote');
  });

  it('drops a setup step whose bold is not closed', () => {
    const step = { ...SETUP.lines[0], text: '**Boards. Give each player a board.' };
    expect(verify({ setup: { ...SETUP, lines: [step] } }, ['setup']).unsourced[0].reason).toBe(
      'its bold or blue markup is not closed',
    );
  });

  it('lets a How to play line with a list run to 400 characters', () => {
    const text = (n: number) => `Play passes to the left.\n- ${'a'.repeat(n - 27)}`;
    expect(stored(run([line({ text: text(400) })]))).toHaveLength(1);
    expect(run([line({ text: text(401) })]).unsourced[0].reason).toBe('the line is longer than 400 characters');
  });
});

describe('who starts and the timer, on a drafted setup card', () => {
  const Q_STARTS = 'The Red team and the Blue team take turns, and each turn lasts 2 minutes.';
  const src: WriteUpSource = { ...SRC, rulebooks: [`${BOOK}\n${Q_STARTS}`] };
  const facts = (over: Record<string, unknown>) => {
    const out = verify({ setup: { ...SETUP, ...over } }, ['setup'], src);
    return { card: out.cards.setup as unknown as Record<string, unknown>, unsourced: out.unsourced };
  };
  const turn = (seconds: number, ...sources: unknown[]) => ({ turn: [{ seconds, sources }] });

  it('asks for each in the setup tool', () => {
    expect(toolSchema('setup').required).toEqual(
      expect.arrayContaining(['starter', 'teams', 'teamTimer', 'turn', 'teamNames', 'startingTeam']),
    );
  });

  it('keeps what the rulebook gives', () => {
    const { card, unsourced } = facts({
      starter: [{ text: ' The youngest player goes first. ', sources: [at(1, Q_FIRST)] }],
      teams: true,
      teamTimer: true,
      ...turn(60, at(2, Q_TEAM)),
      teamNames: [' Red ', 'Blue'],
      startingTeam: [{ text: 'The Red team starts.', sources: [at(2, Q_STARTS)] }],
    });
    expect(unsourced).toEqual([]);
    expect(card).toMatchObject({
      starter: { text: 'The youngest player goes first.', sources: [at(1, Q_FIRST)] },
      teams: true,
      teamTimer: true,
      turnSeconds: 60,
      teamNames: ['Red', 'Blue'],
      startingTeam: { text: 'The Red team starts.', sources: [at(2, Q_STARTS)] },
    });
  });

  it('adds nothing when the answer gives nothing', () => {
    const { card } = facts({ turn: [], teamNames: [] });
    expect(Object.keys(card)).toEqual(['counts', 'levels', 'lines']);
  });

  it('takes a length the rulebook says in minutes', () => {
    expect(facts(turn(120, at(2, Q_STARTS))).card).toHaveProperty('turnSeconds', 120);
  });

  it.each([
    ['not in its quote', 45, [at(2, Q_TEAM)], 'its 45 is not in its quote'],
    ['of a minute its quote does not say', 60, [at(1, Q_SETUP)], 'its 60 is not in its quote'],
    ['with no source', 60, [], 'it cites no rulebook page'],
    ['too long', 601, [at(2, Q_TEAM)], 'no timer runs that long'],
    ['too short', 4, [at(2, Q_TEAM)], 'no timer runs that long'],
  ])('leaves out a turn length %s', (_, seconds, sources, reason) => {
    const { card, unsourced } = facts(turn(seconds, ...sources));
    expect(card).not.toHaveProperty('turnSeconds');
    expect(unsourced).toEqual([{ kind: 'setup', text: `A turn of ${seconds} seconds`, reason }]);
  });

  it.each([5, 600])('takes a turn of %i seconds, the timer’s own end', (seconds) => {
    const quote = `A turn is ${seconds} seconds long here.`;
    const out = verify({ setup: { ...SETUP, ...turn(seconds, at(3, quote)) } }, ['setup'], {
      ...SRC,
      rulebooks: [`${BOOK}\n[Page 3]\n${quote}`],
    });
    expect(out.cards.setup).toHaveProperty('turnSeconds', seconds);
  });

  it.each(['Each turn lasts a minute.', 'Flip the one-minute timer.', 'You have 1 minute to act.'])(
    'reads a minute from "%s"',
    (quote) => {
      const out = verify({ setup: { ...SETUP, ...turn(60, at(3, quote)) } }, ['setup'], {
        ...SRC,
        rulebooks: [`${BOOK}\n[Page 3]\n${quote}`],
      });
      expect(out.cards.setup).toHaveProperty('turnSeconds', 60);
    },
  );

  it('reads a turn and a starter cited by sentence number, as Claude cites them', () => {
    const cite = { book: 1, page: 3, first: 1, last: 1 };
    const out = verify(
      {
        setup: {
          ...SETUP,
          turn: [{ seconds: 90, sources: [cite] }],
          starter: [{ text: 'A turn lasts 90 seconds.', sources: [cite] }],
        },
      },
      ['setup'],
      { ...SRC, rulebooks: [`${BOOK}\n[Page 3]\nEach team has 90 seconds.`] },
    );
    expect(out.cards.setup).toMatchObject({
      turnSeconds: 90,
      starter: { sources: [{ book: 1, page: 3, quote: 'Each team has 90 seconds.' }] },
    });
  });

  it('keeps a team name of 40 characters', () => {
    const long = 'x'.repeat(40);
    const out = verify({ setup: { ...SETUP, teamTimer: true, teamNames: [long, 'Blue'] } }, ['setup'], {
      ...src,
      rulebooks: [`${BOOK}\n${Q_STARTS} ${long} wins.`],
    });
    expect(out.cards.setup).toHaveProperty('teamNames', [long, 'Blue']);
  });

  it('leaves out a starting team that does not name the first team', () => {
    const { card, unsourced } = facts({
      teamTimer: true,
      teamNames: ['Blue', 'Red'],
      startingTeam: [{ text: 'The Red team starts.', sources: [at(2, Q_STARTS)] }],
    });
    expect(card).toHaveProperty('teamNames', ['Blue', 'Red']);
    expect(card).not.toHaveProperty('startingTeam');
    expect(unsourced.map((u) => u.reason)).toEqual(['it does not name Blue, the first team']);
  });

  it('leaves out a sentence with a list or bold in it, which the page would draw as typed', () => {
    for (const text of [
      'The **youngest** goes first.',
      'Going first:\n- The youngest player',
      `The youngest${' ago'.repeat(60)}`,
    ]) {
      const { card, unsourced } = facts({ starter: [{ text, sources: [at(1, Q_FIRST)] }] });
      expect(card).not.toHaveProperty('starter');
      expect(unsourced.map((u) => u.reason)).toEqual(['it is not one plain sentence']);
    }
  });

  it('leaves out a sentence the rulebook does not back', () => {
    const { card, unsourced } = facts({ starter: [{ text: 'The host goes first.', sources: [] }] });
    expect(card).not.toHaveProperty('starter');
    expect(unsourced).toEqual([{ kind: 'setup', text: 'The host goes first.', reason: 'it cites no rulebook page' }]);
  });

  it.each([
    [['Red']],
    [['Red', 'Green']],
    [['Red', '']],
    [['Red', 'x'.repeat(41)]],
    [['Red', 'red']],
    [['Red', 'urn']],
  ])('leaves out the team names %j and the starting team with them', (teamNames) => {
    const { card, unsourced } = facts({
      teamTimer: true,
      teamNames,
      startingTeam: [{ text: 'The Red team starts.', sources: [at(2, Q_STARTS)] }],
    });
    expect(card).toHaveProperty('teamTimer', true);
    expect(card).not.toHaveProperty('teamNames');
    expect(card).not.toHaveProperty('startingTeam');
    expect(unsourced.map((u) => u.reason)).toEqual(['the rulebook does not give two such names']);
  });

  it('says nothing of team names the answer leaves empty or out', () => {
    expect(facts({ teamTimer: true, teamNames: [] }).unsourced).toEqual([]);
    expect(facts({ teamTimer: true }).unsourced).toEqual([]);
  });

  const named = (rulebooks: string[], teamNames: string[]) =>
    verify({ setup: { ...SETUP, teamTimer: true, teamNames } }, ['setup'], { ...SRC, rulebooks }).cards.setup;

  it('finds a team name whatever its case and the punctuation round it, in any rulebook', () => {
    const books = [BOOK, '[Page 1]\nPlayers form the RED, TEAM. Then comes (blue).'];
    expect(named(books, ['Red Team', 'Blue'])).toHaveProperty('teamNames', ['Red Team', 'Blue']);
  });

  it('refuses a team name that holds an @name, though the rulebook says it', () => {
    expect(named([`${BOOK}\nThe @Red team and the Blue team.`], ['@Red', 'Blue'])).not.toHaveProperty('teamNames');
  });

  it.each([
    ['another length', 'Each turn lasts 3 minutes.'],
    ['another unit', 'The game lasts 2 hours.'],
  ])('leaves out two minutes its quote gives as %s', (_, quote) => {
    const out = verify({ setup: { ...SETUP, ...turn(120, at(3, quote)) } }, ['setup'], {
      ...SRC,
      rulebooks: [`${BOOK}\n[Page 3]\n${quote}`],
    });
    expect(out.cards.setup).not.toHaveProperty('turnSeconds');
  });

  it('keeps no team names or starting team without a two-team timer', () => {
    const { card } = facts({
      teamNames: ['Red', 'Blue'],
      startingTeam: [{ text: 'The Red team starts.', sources: [at(2, Q_STARTS)] }],
    });
    expect(card).not.toHaveProperty('teamNames');
    expect(card).not.toHaveProperty('startingTeam');
  });
});

describe('siblingLines', () => {
  const sets = (part: unknown) => listed(siblingLines(part), 'same-opening');

  it('lists the lines of each set that opens with the same three words, marks and case aside', () => {
    const part = rules(
      '**A tie** goes to coins.',
      'Each city scores 2.',
      'a tie goes to cards.',
      'Each city scores 3.',
      'Farms score nothing.',
    );
    expect(sets(part)).toBe(
      '- **A tie** goes to coins.\n- a tie goes to cards.\n\n- Each city scores 2.\n- Each city scores 3.',
    );
    expect(siblingLines(part)).toContain('write it as one line');
  });

  it('reads the lines of a how-to part too', () => {
    const part = { lines: [{ text: 'On your turn, draw.' }, { text: 'On your turn, play.' }] };
    expect(sets(part)).toBe('- On your turn, draw.\n- On your turn, play.');
  });

  it.each([
    ['open differently', 'A road scores 1.', 'The longest road scores 2.'],
    ['differ in their third word', 'Each full row scores.', 'Each full column scores.'],
    ['only share first letters', 'Cities are tallied.', 'Coins are tallied.'],
    ['differ in their second word', 'A road: one point.', 'A city: two points.'],
    ['differ in a letter capitals would merge', 'Die Maße zählen.', 'Die Masse zählen.'],
  ])('leaves alone lines that %s', (_, a, b) => {
    expect(siblingLines(rules(a, b))).toBeUndefined();
  });

  it.each([
    ['counts', [2], [3]],
    ['outcome', 'win', 'lose'],
    ['level', 'new', 'experienced'],
    ['phase', 'Upkeep', 'Mythos'],
    ['section', 'trees', 'birds'],
  ])('keeps lines apart that differ in %s', (field, a, b) => {
    const text = 'The game ends at once.';
    expect(siblingLines(rules({ text, [field]: a }, { text, [field]: b }))).toBeUndefined();
    expect(sets(rules({ text, [field]: a }, { text, [field]: a }))).toBe(`- ${text}\n- ${text}`);
  });

  it('keeps forgotten rules together whatever their topics', () => {
    const text = 'The game ends at once.';
    const lines = ['Cards', 'Combat'].map((phase) => ({ text, section: 'forget', phase }));
    expect(sets(rules(...lines))).toBe(`- ${text}\n- ${text}`);
  });

  it('takes a line with no words, and a part with no lines', () => {
    expect(siblingLines(rules('2 + 2 = 4', 'A road scores 1.'))).toBeUndefined();
    expect(siblingLines(undefined)).toBeUndefined();
  });

  it('lists at most twelve sets', () => {
    const words = 'abcdefghijklm'.split('').map((letter) => `Set ${letter} scores`);
    const part = rules(...words.flatMap((opening) => [`${opening} one.`, `${opening} two.`]));
    expect(sets(part)?.split('\n\n')).toHaveLength(12);
  });
});

describe('paragraphLines', () => {
  const paragraphs = (...lines: string[]) => listed(paragraphLines(rules(...lines)), 'paragraphs');

  it('lists a line of three sentences, or past 130 characters', () => {
    const three = 'Draw. Play. Pass.';
    const long = 'a'.repeat(131);
    expect(paragraphs(three, 'Short.', long)).toBe(`- ${three}\n- ${long}`);
    expect(paragraphLines(rules(three))).toContain('Lay each out');
  });

  it('counts a sentence that ends in a question or an exclamation', () => {
    expect(paragraphs('Ready? Go! Stop.')).toBe('- Ready? Go! Stop.');
  });

  it.each([
    ['of two sentences', 'Draw. Play.'],
    ['of 130 characters', 'a'.repeat(130)],
    ['with no full stop', 'Draw a card'],
    ['with points that end no sentence', 'Pay 1.5.2.3 coins.'],
    ['laid out as a list', `Draw. Play. Pass.\n- ${'a'.repeat(131)}`],
  ])('leaves alone a line %s', (_, text) => {
    expect(paragraphLines(rules(text))).toBeUndefined();
  });
});
