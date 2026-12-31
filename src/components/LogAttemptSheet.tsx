import { useId, useState } from 'react';
import CampaignMark from './CampaignMark';
import PlayDateInput from './PlayDateInput';
import PlayerNames from './PlayerNames';
import SheetFrame from './SheetFrame';
import TickBox from './TickBox';
import { sheetMainClass } from './formClasses';
import { rowsBoxClass } from './playLogClasses';
import { usePlayLog } from '../context/usePlayLog';
import { CAMPAIGN_GAME } from '../data/hogwartsCampaign';
import type { Game } from '../data/types';
import { useRememberedNames } from '../hooks/useRememberedNames';
import {
  GAMES,
  MONSTER_BOXES,
  chapterLog,
  freshAttempt,
  isBoxRule,
  nextToPlay,
  type Attempt,
  type Chapter,
} from '../utils/hogwartsCampaign';
import { playDay } from '../utils/playLog';
import { logName } from '../utils/playQueue';
import { mergeNames, namesToRemember } from '../utils/playerNames';

interface Props {
  game: Pick<Game, 'min' | 'max' | 'houseRules'>;
  attempts: readonly Attempt[];
  /** Every attempt logged, those before the campaign was last started over among them. */
  history: readonly Attempt[];
  /** The game to log, as picked on the page. Without it the sheet asks. */
  picked?: Chapter;
  today: string;
  /** Gets the attempt as queued. */
  onSaved: (id: string, chapter: Chapter, won: boolean) => void;
  onClose: () => void;
}

const seatName = (i: number) => `Player ${i + 1}`;

const headingClass = 'mb-1.5 text-[14px] font-semibold text-dark';

/** A choice whose own input is unseen: the ring, and the blue once it's chosen. */
const choiceClass =
  'flex cursor-pointer items-center justify-center border-[1.5px] border-field bg-surface text-text has-checked:border-blue has-checked:bg-blue-bg has-checked:text-blue has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue';

/**
 * Logs one attempt at the campaign, starting from the last one's players and house rules. Save queues it as a play
 * (PlayLogContext), so one logged offline is kept.
 */
export default function LogAttemptSheet({ game, attempts, history, picked, today, onSaved, onClose }: Props) {
  const log = usePlayLog();
  const remembered = useRememberedNames();
  const uid = useId();
  const [fresh] = useState(() => freshAttempt(history));
  const [won, setWon] = useState<boolean | null>(null);
  const [chapter, setChapter] = useState<Chapter>(() => picked ?? nextToPlay(attempts));
  const [playedOn, setPlayedOn] = useState(today);
  // Last attempt's players, with empty boxes up to the fewest the game takes.
  const [seats, setSeats] = useState<string[]>(() => [
    ...fresh.players,
    ...Array.from({ length: Math.max(game.min - fresh.players.length, 0) }, () => ''),
  ]);
  const [rules, setRules] = useState<string[]>(fresh.rules);
  const [box, setBox] = useState(fresh.box);

  const houseRules = game.houseRules ?? [];
  // A Monster Box rule is offered only with a box added.
  const offered = houseRules.filter((rule) => box > 0 || !isBoxRule(rule));
  const players = mergeNames([], seats.map(logName));

  let missing = '';
  if (won === null) missing = 'Pick Won or Lost';
  else if (players.length < game.min) missing = `Name at least ${game.min} players`;
  else if (players.length > game.max) missing = `At most ${game.max} players can play`;

  const save = () => {
    const id = crypto.randomUUID();
    log.log({
      id,
      gameId: CAMPAIGN_GAME,
      part: '',
      playedOn,
      players: players.map((name) => ({ name, score: null, won: won === true })),
      chapter: chapterLog(chapter, box),
      // In the game's own order, whichever was ticked first.
      houseRules: offered.filter((r) => rules.includes(r.name)).map((r) => r.name),
    });
    remembered.remember(namesToRemember(players, seatName));
    onSaved(id, chapter, won === true);
  };

  return (
    <SheetFrame
      title={picked ? `Log ${picked.name}` : 'Log an attempt'}
      onClose={onClose}
      aside={
        <label className="relative flex min-h-11 min-w-11 items-center justify-end rounded-lg text-[14px] text-text2 focus-within:outline-2 focus-within:outline-blue">
          <span className="sr-only">Date</span>
          <span className="underline decoration-dotted underline-offset-4">{playDay(playedOn, today)}</span>
          <PlayDateInput value={playedOn} today={today} onChange={setPlayedOn} />
        </label>
      }
      footer={
        <button type="button" className={`${sheetMainClass} min-h-11`} disabled={missing !== ''} onClick={save}>
          {missing || `Save ${chapter.name}, ${won ? 'won' : 'lost'}`}
        </button>
      }
    >
      <fieldset className="flex gap-2">
        <legend className="sr-only">Result</legend>
        {[true, false].map((result) => (
          <label
            key={String(result)}
            className={`${choiceClass} min-h-11 flex-1 gap-2 rounded-control text-[16px] font-semibold ${
              result
                ? 'text-gold-text has-checked:border-gold-text has-checked:bg-win/12 has-checked:text-gold-text'
                : 'has-checked:border-text2 has-checked:bg-bg2 has-checked:text-text'
            }`}
          >
            <input
              type="radio"
              name={`${uid}-result`}
              className="sr-only"
              checked={won === result}
              onChange={() => setWon(result)}
            />
            {/* The cross sits well inside its box's sides. */}
            <CampaignMark won={result} className={`h-5 w-4.25 ${result ? '' : '-mx-0.5'}`} />
            {result ? 'Won' : 'Lost'}
          </label>
        ))}
      </fieldset>

      {!picked && (
        <fieldset>
          <legend className={headingClass}>Which game</legend>
          <div className="flex flex-wrap justify-between gap-y-2">
            {GAMES.map((g) => (
              <label key={g.id} className={`${choiceClass} size-11 rounded-full text-[16px] font-semibold`}>
                <input
                  type="radio"
                  name={`${uid}-game`}
                  className="sr-only"
                  aria-label={g.name}
                  checked={chapter.id === g.id}
                  onChange={() => setChapter(g)}
                />
                <span aria-hidden="true">{g.n}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className={headingClass}>Who played</legend>
        <PlayerNames
          names={seats}
          placeholder={seatName}
          remembered={remembered}
          onRename={(i, name) => setSeats((was) => was.map((s, at) => (at === i ? name : s)))}
          onRemove={seats.length > game.min ? (i) => setSeats((was) => was.filter((_, at) => at !== i)) : undefined}
          onAdd={seats.length < game.max ? () => setSeats((was) => [...was, '']) : undefined}
        />
      </fieldset>

      <fieldset>
        <legend className={headingClass}>Add a Monster Box</legend>
        <div className="flex gap-2">
          {MONSTER_BOXES.map((n) => (
            <label key={n} className={`${choiceClass} h-11 flex-1 rounded-control text-[14px] font-medium`}>
              <input
                type="checkbox"
                className="sr-only"
                aria-label={`Monster Box ${n}`}
                checked={box === n}
                // One box at most: a tap on the one added takes it off.
                onChange={() => setBox(box === n ? 0 : n)}
              />
              <span aria-hidden="true">{n}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {offered.length > 0 && (
        <fieldset>
          <legend className={headingClass}>House rules</legend>
          <div className={`${rowsBoxClass} overflow-hidden`}>
            {offered.map((rule) => {
              // By the game's own order, so a rule keeps its id as the box's come and go.
              const nameId = `${uid}-rule${houseRules.indexOf(rule)}`;
              return (
                <label
                  key={rule.name}
                  className="grid min-h-12 cursor-pointer grid-cols-[auto_minmax(0,1fr)] content-center items-center gap-x-3 px-3 py-1.5 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-blue"
                >
                  <span className="row-span-2 flex">
                    <TickBox
                      labelledBy={nameId}
                      describedBy={`${nameId}-text`}
                      checked={rules.includes(rule.name)}
                      onChange={(checked) =>
                        setRules((was) => (checked ? [...was, rule.name] : was.filter((name) => name !== rule.name)))
                      }
                    />
                  </span>
                  <span id={nameId} className="text-[14px] leading-4.5 font-medium text-text">
                    {rule.name}
                  </span>
                  <span id={`${nameId}-text`} className="text-[14px] leading-4.5 text-text2">
                    {rule.text}
                  </span>
                </label>
              );
            })}
          </div>
          {offered.some((rule) => fresh.rules.includes(rule.name)) && (
            <p className="mt-1.5 text-[12px] text-text2">Kept from last time</p>
          )}
        </fieldset>
      )}
    </SheetFrame>
  );
}
