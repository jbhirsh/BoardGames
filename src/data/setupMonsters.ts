/**
 * Setup cards for the four boxes of Hogwarts Battle's Monster Box of
 * Monsters, one for each of its tabs, written the way setupMore.ts's Hogwarts
 * cards are. Each cites the text version of that box's rule sheet.
 */
import { line, range } from './setupLines';
import type { SetupCard } from './setupTypes';

const box = (tab: string, lines: ReturnType<typeof line>[]): SetupCard => ({
  counts: range(2, 4),
  tags: {},
  lines: () => lines.map((l) => ({ ...l, part: tab })),
});

const BOX_1 = 'monster-box-of-monsters';

const monsterBox1 = box(BOX_1, [
  line(
    'contents',
    'Use Box 1 with its 12 Influence tokens and the Harp token.',
    8,
    'Use these contents: Box 1, 12 Influence Tokens and 1 Harp Token.',
  ),
  line(
    'leave',
    'Leave Boxes 2 to 4 and the 17 Sorting cards in the box.',
    8,
    'Leave in box: Boxes 2-4, 17 Sorting Cards.',
  ),
  line(
    'locations',
    'Stack the 3 Box 1 Location cards face up in order.',
    8,
    'Use the Box 1 Locations. Stack face up in order.',
  ),
  line(
    'dark-arts',
    'Shuffle the 8 Box 1 Dark Arts cards with the original Dark Arts cards.',
    8,
    'Shuffle these cards together with the original Dark Arts cards.',
  ),
  line(
    'encounters',
    'Stack the 3 Box 1 Encounters face up in order in the centre of the game board.',
    8,
    'Stack in order face up in the center of the game board.',
  ),
  line(
    'creatures',
    'Shuffle the 4 Creature and 2 Villain-Creature cards with 5 random Villains from Hogwarts Battle. Put the Game 5 Lord Voldemort face up on the bottom, then reveal the top three cards.',
    8,
    'Place the Game 5 LORD VOLDEMORT face up on the bottom of the stack. Reveal the top three cards.',
  ),
  line(
    'hogwarts',
    'Shuffle the 13 Box 1 HOGWARTS cards with the original ones, and put the 20 Detention! cards in a separate stack near the board.',
    8,
    'Shuffle the 13 HOGWARTS cards with the original HOGWARTS BATTLE cards.',
  ),
  line(
    'heroes',
    'Place your Hero card and chosen Proficiency above your player board. Luna Lovegood has her own 10-card starting deck.',
    8,
    'Place your Hero card and chosen Proficiency card above your player board.',
  ),
]);

const monsterBox2 = box('monster-box-2', [
  line(
    'locations',
    'Use only the 3 Box 2 Location cards, stacked in order.',
    3,
    'Use only the Box 2 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (7 are new).',
    3,
    'Shuffle all Dark Arts cards together.',
  ),
  line(
    'encounters',
    'Use only the 3 Box 2 Encounter cards, stacked in order.',
    3,
    'Use only the Box 2 Encounters. Stack in order.',
  ),
  line(
    'creatures',
    'Shuffle the 3 new Creature cards with Peter Pettigrew, Fenrir Greyback and 6 other random Villains or Creatures. Put the Game 6 Lord Voldemort face up on the bottom.',
    3,
    'Shuffle these cards with Peter Pettigrew, Fenrir Greyback and 6 other randomly selected',
  ),
  line('hogwarts', 'Shuffle all the HOGWARTS cards together (9 are new).', 3, 'Shuffle all HOGWARTS cards together.'),
  line(
    'tokens',
    'Punch out the 8 Reminder tokens and put them and the Creature Die near the game board.',
    3,
    'Carefully punch out, then recycle the waste. Place near game board.',
  ),
  line(
    'heroes',
    'Place your Hero card and chosen Game 6 Proficiency above your player board. You do not start with the extra HOGWARTS cards from earlier games.',
    3,
    'Place your Hero card and chosen Game 6 Proficiency above your player board.',
  ),
]);

const monsterBox3 = box('monster-box-3', [
  line(
    'locations',
    'Use only the 3 Box 3 Location cards, stacked in order.',
    3,
    'Use only the Box 3 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (8 are new).',
    3,
    'Shuffle all Dark Arts cards together.',
  ),
  line(
    'encounters',
    'Use only the 3 Box 3 Encounter cards, stacked in order.',
    3,
    'Use only the Box 3 Encounters. Stack in order.',
  ),
  line(
    'creatures',
    'Shuffle the 4 new Creature cards with Dolores Umbridge and 7 other random Villains or Creatures. Put the Game 7 Lord Voldemort face up on the bottom.',
    3,
    'Shuffle the included cards with DOLORES UMBRIDGE and 7 other randomly selected',
  ),
  line('hogwarts', 'Shuffle all the HOGWARTS cards together (8 are new).', 3, 'Shuffle all HOGWARTS cards together.'),
  line(
    'patronus',
    'The 5 Patronus cards are Hero specific and replace a Proficiency card above your player board.',
    3,
    'These cards are Hero specific and replace a Proficiency card above',
  ),
  line(
    'heroes',
    'Place your Hero card and its Patronus above your player board. You may take a Proficiency instead, but not both.',
    3,
    'Place your Hero card and associated Patronus above your player board.',
  ),
]);

const monsterBox4 = box('monster-box-4', [
  line(
    'locations',
    'Use only the 4 Box 4 Location cards, stacked in order.',
    3,
    'Use only the Box 4 Locations. Stack in order.',
  ),
  line(
    'dark-arts',
    'Shuffle all the Dark Arts cards together (5 are new).',
    3,
    'Shuffle all Dark Arts cards together.',
  ),
  line('encounters', 'Stack the 3 Encounter cards in order.', 3, '3 Encounter cards (3): Stack in order.'),
  line(
    'voldemort',
    'The Box 4 Lord Voldemort replaces the Game 5, 6 and 7 ones and goes face up on the bottom of the Villain and Creature stack.',
    3,
    'This replaces the Games 5, 6, and 7 LORD VOLDEMORT cards.',
  ),
  line(
    'creatures',
    'Shuffle the 6 new Creature cards with 8 other random Villains or Creatures to make the stack.',
    3,
    'Shuffle the included cards with 8 other randomly selected Villains/Creatures',
  ),
  line('hogwarts', 'Shuffle all the HOGWARTS cards together (8 are new).', 3, 'Shuffle all HOGWARTS cards together.'),
  line(
    'heroes',
    'Choose your Hero and either a Proficiency or your Patronus, not both, and take your 10-card deck.',
    3,
    'Select a Proficiency or your associated Patronus, but not both.',
  ),
]);

export const monsterCards: Readonly<Record<string, SetupCard>> = {
  'hogwarts-battle.monster-box-of-monsters': monsterBox1,
  'hogwarts-battle.monster-box-2': monsterBox2,
  'hogwarts-battle.monster-box-3': monsterBox3,
  'hogwarts-battle.monster-box-4': monsterBox4,
};
