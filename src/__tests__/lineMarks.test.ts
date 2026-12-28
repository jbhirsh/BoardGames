// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { numbersPlain, ruleToText, runsOf, setupToText, spoken, textToRule } from '../data/lineMarks';
import { textToSetup } from '../utils/cardEdit';

describe('a line’s marks', () => {
  it('reads a number alone as one the player count changes, and any other starred words as bold', () => {
    expect(runsOf('**First round.** Take **5** or the **6th** card.')).toEqual([
      { text: 'First round.', kind: 'plain', bold: true },
      { text: ' Take ', kind: 'plain', bold: false },
      { text: '5', kind: 'number', bold: false },
      { text: ' or the ', kind: 'plain', bold: false },
      { text: '6th', kind: 'number', bold: false },
      { text: ' card.', kind: 'plain', bold: false },
    ]);
  });

  it.each(['1,000', '2–3', '+2', '−1', '21st', '2nd', '3rd', '$1,500', '-$5', '4+', '50%'])(
    'reads **%s** as a number',
    (n) => {
      expect(runsOf(`**${n}**`)).toEqual([{ text: n, kind: 'number', bold: false }]);
    },
  );

  it.each(['5 cards', 'Age 5', '5x'])('reads **%s** as bold words', (words) => {
    expect(runsOf(`**${words}**`)).toEqual([{ text: words, kind: 'plain', bold: true }]);
  });

  it('keeps a changing number inside bold words, and draws the pick link’s words', () => {
    expect(runsOf('**Take {5} cards.** {pick} to start.')).toEqual([
      { text: 'Take ', kind: 'plain', bold: true },
      { text: '5', kind: 'number', bold: true },
      { text: ' cards.', kind: 'plain', bold: true },
      { text: ' ', kind: 'plain', bold: false },
      { text: 'Pick a player', kind: 'pick', bold: false },
      { text: ' to start.', kind: 'plain', bold: false },
    ]);
  });

  it('drops only a number’s stars from a line for every count', () => {
    expect(numbersPlain('**Bonus.** A set is **10**, a row **2**.')).toBe('**Bonus.** A set is 10, a row 2.');
  });

  it('puts only a number in braces for the editor, and stores braces as stars', () => {
    expect(ruleToText('**Bonus.** A row is **2**.')).toBe('**Bonus.** A row is {2}.');
    expect(textToRule('**Bonus.** A row is { 2 }.')).toBe('**Bonus.** A row is **2**.');
    expect(textToRule('{ } stays')).toBe('{ } stays');
  });

  it('keeps a pick link’s own words through the editor and onto the page', () => {
    const text = [{ pick: 'Decide which team' }, ' goes first.'];
    expect(setupToText(text)).toBe('{pick: Decide which team} goes first.');
    expect(textToSetup(setupToText(text))).toEqual(text);
    expect(textToSetup('{ Pick: }')).toEqual([{ pick: 'Pick a player' }]);
    expect(runsOf(setupToText(text))[0]).toEqual({ text: 'Decide which team', kind: 'pick', bold: false });
    expect(spoken(setupToText(text))).toBe('Decide which team goes first.');
  });

  it('reads a marked piece as its words, with its entry in the list', () => {
    expect(runsOf('**A {piece 12: 3:1 port}.** {piece: x}')).toEqual([
      { text: 'A ', kind: 'plain', bold: true },
      { text: '3:1 port', kind: 'piece', bold: true, piece: 12 },
      { text: '.', kind: 'plain', bold: true },
      { text: ' ', kind: 'plain', bold: false },
      { text: 'piece: x', kind: 'number', bold: false },
    ]);
    expect(spoken('Move the {piece 2: robber}.')).toBe('Move the robber.');
  });

  it('writes a setup line’s pieces as one string', () => {
    expect(setupToText(['Take ', { n: '5' }, '. ', { pick: 'Pick a player' }])).toBe('Take {5}. {pick}');
  });
});

describe('a line read aloud', () => {
  it('has no marks', () => {
    expect(spoken('**First round.** Take **5**. {pick} to start.')).toBe(
      'First round. Take 5. Pick a player to start.',
    );
  });

  it('reads its list as one sentence, with a comma only where a part has no stop of its own', () => {
    expect(spoken('Each player places:\n- 1 road\n• 1 city.\n\n12) Done!')).toBe(
      'Each player places: 1 road, 1 city. Done!',
    );
    expect(spoken('Limit:\n| Players | Cards |\n| 2 | 8 |')).toBe('Limit: Players, Cards, 2, 8');
  });
});
