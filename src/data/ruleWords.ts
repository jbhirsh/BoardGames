import type { RulePiece } from './rulePieces';

/** Words a game's rules use for some of its pieces. With no pieces, they name something else, so stay plain. */
export interface PieceWords {
  pieces: readonly RulePiece[];
  /**
   * Phrases, as `utils/markPieces` matches them. One with a capital matches exactly, else any case does.
   * Brackets hold the words to mark, where the rest of the phrase only says which rule is meant.
   */
  words: readonly string[];
}

/*
 * A piece with several colors has words only where a rule means them all, never just one color. A test holds what each list marks in the fixture's rules.
 */

const CATAN: readonly PieceWords[] = [
  {
    pieces: [],
    words: [
      'Through the Desert',
      'no port (harbor)',
      'road building',
      'Longest Road',
      'longest route',
      'largest army',
      'distance rule',
      'no port needed',
      'no port',
      'number of cities',
      'connecting the cities',
    ],
  },
  {
    pieces: ['catan/development-card'],
    words: ['development cards', 'development card', 'Knight cards', 'Knight card'],
  },
  { pieces: ['catan/robber'], words: ['robber'] },
  { pieces: ['catan/desert'], words: ['desert'] },
  { pieces: ['catan/road'], words: ['roads', 'road'] },
  { pieces: ['catan/settlement'], words: ['settlements', 'settlement'] },
  { pieces: ['catan/city'], words: ['cities', 'city'] },
  { pieces: ['catan/port'], words: ['3:1 port', '2:1 port', 'ports', 'port', 'harbor'] },
  {
    pieces: ['catan/wood', 'catan/brick', 'catan/sheep', 'catan/wheat', 'catan/ore'],
    words: ['the [resource cards] by type'],
  },
  { pieces: ['catan/wood'], words: ['wood (lumber)', 'lumber', 'wood'] },
  { pieces: ['catan/brick'], words: ['brick'] },
  { pieces: ['catan/sheep'], words: ['wool'] },
  { pieces: ['catan/ore'], words: ['ore'] },
  { pieces: ['catan/wheat'], words: ['wheat (grain)', 'wheat'] },
];

const CITIES_AND_KNIGHTS: readonly PieceWords[] = [
  ...CATAN,
  {
    pieces: [],
    words: [
      'Cities & Knights',
      'city walls',
      'city wall',
      'city improvements',
      'city improvement',
      'barbarian track',
      'barbarian tile',
    ],
  },
  { pieces: ['catan-cities-and-knights/barbarian-ship'], words: ['barbarian ship'] },
  { pieces: ['catan-cities-and-knights/knight'], words: ['knights', 'knight'] },
  { pieces: ['catan-cities-and-knights/paper'], words: ['paper'] },
  { pieces: ['catan-cities-and-knights/cloth'], words: ['cloth'] },
  { pieces: ['catan-cities-and-knights/coin'], words: ['coin'] },
  {
    pieces: [
      'catan/wood',
      'catan/brick',
      'catan/sheep',
      'catan/wheat',
      'catan/ore',
      'catan-cities-and-knights/paper',
      'catan-cities-and-knights/cloth',
      'catan-cities-and-knights/coin',
    ],
    words: ['the [resource and commodity cards] by type'],
  },
];

const PANDEMIC: readonly PieceWords[] = [
  {
    pieces: ['pandemic/cube-blue', 'pandemic/cube-yellow', 'pandemic/cube-black', 'pandemic/cube-red'],
    words: ['[disease cubes] by color', '[disease cubes] near the board'],
  },
  { pieces: ['pandemic/research-station'], words: ['research stations', 'research station'] },
  { pieces: ['pandemic/outbreak-marker'], words: ['outbreaks marker'] },
  { pieces: ['pandemic/infection-marker'], words: ['infection rate marker', 'infection rate'] },
  { pieces: ['pandemic/cure-marker'], words: ['cure markers', 'cure marker', 'Discover a Cure'] },
  { pieces: ['pandemic/epidemic-card'], words: ['Epidemic cards', 'Epidemic card'] },
  { pieces: [], words: ['pawns matching'] },
  { pieces: ['pandemic/pawn'], words: ['pawns', 'pawn'] },
];

const WONDERS: readonly PieceWords[] = [
  { pieces: [], words: ['one of two raw materials', 'Wonder cards', 'Wonder of Babylon'] },
  { pieces: ['7-wonders/coin'], words: ['coins', 'coin'] },
  { pieces: ['7-wonders/shield'], words: ['shields', 'shield'] },
  {
    pieces: ['7-wonders/wonder-pyramid'],
    words: ['Wonder boards', 'Wonder board', 'Wonder stages', 'Wonder stage', 'Wonder', 'Wonders'],
  },
];

const TICKET_TO_RIDE: readonly PieceWords[] = [
  { pieces: [], words: ['long routes', 'short routes'] },
  {
    pieces: ['ticket-to-ride/ticket'],
    words: ['Destination Ticket cards', 'Destination Ticket deck', 'Destination Tickets', 'Destination Ticket'],
  },
  { pieces: ['ticket-to-ride/train'], words: ['plastic trains', 'Colored Train Cars', 'your [trains]'] },
  { pieces: ['ticket-to-ride/route-pin'], words: ['routes', 'route'] },
];

const HOGWARTS_BATTLE: readonly PieceWords[] = [
  { pieces: [], words: ['Villain Control'] },
  { pieces: ['hogwarts-battle/attack-bolt'], words: ['Attack tokens', 'Attack'] },
  { pieces: ['hogwarts-battle/influence-coin'], words: ['Influence tokens', 'Influence'] },
  { pieces: ['hogwarts-battle/heart'], words: ['Health Tracker', 'Health'] },
  { pieces: ['hogwarts-battle/location'], words: ['Location cards', 'Locations', 'Location'] },
  { pieces: ['hogwarts-battle/villain'], words: ['Villain cards', 'Villains', 'Villain'] },
  { pieces: ['hogwarts-battle/dice'], words: ['dice', 'die'] },
];

const WEREWOLF: readonly PieceWords[] = [
  { pieces: [], words: ['Ultimate Werewolf', 'Werewolf veteran'] },
  { pieces: ['one-night-werewolf/wolf'], words: ['Werewolf team', 'Werewolves', 'Werewolf'] },
  { pieces: ['one-night-werewolf/role-card'], words: ['role card'] },
  { pieces: ['one-night-werewolf/moon'], words: ['night phase', 'at night'] },
];

const SUITS: readonly PieceWords[] = [
  { pieces: ['uno-and-cards/heart'], words: ['hearts', 'heart'] },
  { pieces: ['uno-and-cards/spade'], words: ['spades', 'spade'] },
  { pieces: ['uno-and-cards/diamond'], words: ['diamonds', 'diamond'] },
  { pieces: ['uno-and-cards/club-suit'], words: ['clubs', 'club'] },
];

/** The die faces mark the six 4th rounds; the peach is the tag on the cards for adults. */
const MONIKERS: readonly PieceWords[] = [
  { pieces: ['monikers/die-1'], words: ['[Bed sheet]:'] },
  { pieces: ['monikers/die-2'], words: ['[Arms]:'] },
  { pieces: ['monikers/die-3'], words: ['[Two players]:'] },
  { pieces: ['monikers/die-4'], words: ['[Posed]:'] },
  { pieces: ['monikers/die-5'], words: ['[Head]:'] },
  { pieces: ['monikers/die-6'], words: ['[Reverse]:'] },
  { pieces: ['monikers/peach'], words: ['NSFW tag'] },
];

/** By the game's slug, or its slug and part ("catan/cities-and-knights"). A part with no list uses its game's. */
export const RULE_WORDS: Readonly<Record<string, readonly PieceWords[]>> = {
  catan: CATAN,
  'catan-seafarers': CATAN,
  'catan/cities-and-knights': CITIES_AND_KNIGHTS,
  pandemic: PANDEMIC,
  'pandemic-legacy-season-1': PANDEMIC,
  'ticket-to-ride': TICKET_TO_RIDE,
  'hogwarts-battle': HOGWARTS_BATTLE,
  'one-night-werewolf': WEREWOLF,
  'card-deck': SUITS,
  '7-wonders': [
    ...WONDERS,
    { pieces: ['7-wonders/wood', '7-wonders/stone', '7-wonders/clay', '7-wonders/ore'], words: ['raw materials'] },
    { pieces: ['7-wonders/glass', '7-wonders/papyrus', '7-wonders/cloth'], words: ['manufactured goods'] },
  ],
  // Its raw materials have no ore, and its manufactured goods no cloth.
  '7-wonders/7-wonders-duel': [
    ...WONDERS,
    { pieces: [], words: ['raw or manufactured goods'] },
    { pieces: ['7-wonders/wood', '7-wonders/stone', '7-wonders/clay'], words: ['raw materials'] },
    { pieces: ['7-wonders/glass', '7-wonders/papyrus'], words: ['manufactured goods'] },
  ],
  azul: [
    { pieces: ['azul/factory-display'], words: ['Factory displays', 'Factory display'] },
    { pieces: ['azul/floor-marker'], words: ['floor line'] },
    {
      pieces: ['azul/tile-blue', 'azul/tile-yellow', 'azul/tile-red', 'azul/tile-black', 'azul/tile-turquoise'],
      words: ['100 [tiles]'],
    },
  ],
  monikers: MONIKERS,
  codenames: [
    { pieces: [], words: ['red agent cards', 'blue agent cards', 'double agent'] },
    { pieces: ['codenames/agent'], words: ['agent cards', 'agent card', 'agents'] },
    { pieces: ['codenames/bystander'], words: ['bystander cards', 'bystander card', 'Bystander'] },
    { pieces: ['codenames/assassin'], words: ['assassin card', 'assassin'] },
    { pieces: ['codenames/key-grid'], words: ['key card'] },
  ],
  'dungeon-crawler-carl-unstoppable': [
    { pieces: [], words: ['can damage', 'threat side', 'threat deck', 'Threat and Cleanup', 'Threat Phase'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/gold'], words: ['gold tokens', 'gold'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/damage'], words: ['damage tokens', 'damage'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/danger-marker'], words: ['danger marker'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/health'], words: ['health marker', 'health'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/mana'], words: ['mana marker', 'mana'] },
    {
      pieces: ['dungeon-crawler-carl-unstoppable/action-points'],
      words: ['action point discs', 'action points', 'action point'],
    },
    { pieces: ['dungeon-crawler-carl-unstoppable/stairs'], words: ['Stairs cards', 'Stairs card', 'stairs'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/upgrade'], words: ['upgrade cards', 'upgrades', 'upgrade'] },
    { pieces: ['dungeon-crawler-carl-unstoppable/boss'], words: ['boss cards', 'bosses', 'boss'] },
    {
      pieces: ['dungeon-crawler-carl-unstoppable/threat'],
      words: ['threat cards', 'threat card', 'threats', 'threat'],
    },
    { pieces: ['dungeon-crawler-carl-unstoppable/card-refresh'], words: ['Refresh all'] },
    {
      pieces: [
        'dungeon-crawler-carl-unstoppable/strength',
        'dungeon-crawler-carl-unstoppable/intelligence',
        'dungeon-crawler-carl-unstoppable/constitution',
        'dungeon-crawler-carl-unstoppable/dexterity',
        'dungeon-crawler-carl-unstoppable/charisma',
      ],
      words: ['different [stats]'],
    },
  ],
  'exploding-kittens': [
    { pieces: ['exploding-kittens/bomb'], words: ['Exploding Kittens', 'Exploding Kitten'] },
    { pieces: ['exploding-kittens/defuse'], words: ['Defuse Cards', 'Defuse Card', 'Defuses', 'Defuse'] },
    { pieces: ['exploding-kittens/nope'], words: ['Nope Cards', 'Nope Card', 'Nopes', 'Nope'] },
    { pieces: ['exploding-kittens/kitten'], words: ['Cat Cards', 'Cat Card'] },
  ],
  uno: [
    { pieces: ['uno-and-cards/wild-draw-four'], words: ['Wild Draw Four'] },
    { pieces: ['uno-and-cards/draw-two'], words: ['Draw Two'] },
    { pieces: ['uno-and-cards/reverse'], words: ['Reverse'] },
    { pieces: ['uno-and-cards/skip'], words: ['Skip'] },
  ],
  mysterium: [
    { pieces: [], words: ['ghost cards', 'ghost card', 'ghost tokens', 'ghost token', 'clock board'] },
    { pieces: ['mysterium/ghost'], words: ['ghost'] },
    { pieces: ['mysterium/clock'], words: ['clock'] },
    { pieces: ['mysterium/crystal-ball'], words: ['vision cards', 'vision card'] },
  ],
  'love-letter': [
    { pieces: [], words: ['hand-wrote a letter', 'handwrote a letter'] },
    { pieces: ['love-letter/letter'], words: ['letter'] },
    { pieces: ['love-letter/guard'], words: ['Guards', 'Guard'] },
    { pieces: ['love-letter/crown'], words: ['Princess'] },
  ],
  wavelength: [{ pieces: ['wavelength/spectrum-dial'], words: ['dial'] }],
  'skull-and-roses': [
    { pieces: [], words: ['gave someone flowers (or a skull)'] },
    { pieces: ['skull-and-roses/skull'], words: ['skulls', 'skull'] },
    { pieces: ['skull-and-roses/rose'], words: ['flowers', 'flower'] },
  ],
  risk: [
    { pieces: ['risk/soldier'], words: ['Infantry'] },
    { pieces: ['risk/cannon'], words: ['Artillery'] },
    { pieces: [], words: ['territory cards', 'territory card'] },
    { pieces: ['risk/territory'], words: ['territories', 'territory'] },
  ],
  suspicion: [
    { pieces: ['suspicion/gems'], words: ['gem tiles', 'gem tile', 'Steal [gems]'] },
    { pieces: ['suspicion/dice'], words: ['dice'] },
  ],
  bananagrams: [{ pieces: ['party/banana-tile'], words: ['tiles', 'tile'] }],
  taboo: [{ pieces: ['party/buzzer'], words: ['squeaker', 'virtual [buzzer]'] }],
  'taco-goat-cheese-pizza': [
    { pieces: ['party/taco'], words: ['Taco'] },
    { pieces: ['party/goat'], words: ['Goat'] },
    { pieces: ['party/cheese'], words: ['Cheese'] },
    { pieces: ['party/pizza'], words: ['Pizza'] },
  ],
  'taco-vs-burrito': [
    { pieces: ['party/taco'], words: ['Taco'] },
    { pieces: ['party/burrito'], words: ['Burrito'] },
  ],
  'throw-throw-burrito': [
    { pieces: [], words: ['Burrito Bruises', 'Burrito Bruise', 'Burrito!'] },
    { pieces: ['party/burrito'], words: ['Burritos', 'Burrito'] },
  ],
  'cards-against-humanity': [
    { pieces: ['party/black-card'], words: ['Black Cards', 'Black Card'] },
    { pieces: ['party/white-card'], words: ['White Cards', 'White Card'] },
  ],
  cranium: [{ pieces: ['party/brain'], words: ['Planet Cranium', 'Cranium Central'] }],
  'these-cards-will-get-you-drunk': [{ pieces: ['party/drink'], words: ['drink'] }],
  'truth-or-dare-tower': [{ pieces: ['party/tower-block'], words: ['blocks', 'block'] }],
  'caroling-charades': [{ pieces: ['party/music-note'], words: ['holiday carols', 'holiday carol', 'song'] }],
  'poetry-for-neanderthals': [
    { pieces: ['poetry-for-neanderthals/club'], words: ['NO! Stick', 'Player-with-Stick'] },
    { pieces: ['poetry-for-neanderthals/point-token'], words: ['collect [your point]', '1 [point]', '3 [points]'] },
  ],
  dnup: [
    { pieces: ['dnup/player-aid'], words: ['Player Aid cards', 'Player Aid card'] },
    { pieces: ['dnup/star-card'], words: ['starting symbol'] },
    { pieces: ['dnup/discard-pile'], words: ['discard any set', 'Discarded cards'] },
    { pieces: ['dnup/rotate-card'], words: ['rotating each card', 'rotate them', 'rotate any card'] },
    { pieces: ['dnup/card-set'], words: ['set of cards', 'playing [sets]'] },
  ],
};
