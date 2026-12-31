// Hogwarts Battle's picker: the game, on the castle with its visitor, and the heroes playing.
import { useEffect, useEffectEvent, useRef } from 'react';
import CampaignCastle from './CampaignCastle';
import { Capsule, Peek, Person, quietLinkClass } from './pickerParts';
import Segmented from './Segmented';
import { GAME_WINDOWS } from '../data/castleDrawing';
import { useCampaignRecord } from '../hooks/useCampaignRecord';
import { useScene, type HogwartsScene } from '../hooks/useScene';
import type { CampaignPickerState } from '../hooks/useCampaignPicker';
import { GAME_COUNT, HEROES, type Hero } from '../utils/campaignPicker';
import { GAMES, isWon, nextGame, type Attempt } from '../utils/hogwartsCampaign';
import { must, present } from '../../shared/must.ts';

/** The castle, with the game's visitor coming in to cast at its window. */
function Castle({
  scene,
  game,
  attempts,
  onPick,
}: {
  scene: HogwartsScene | null;
  game: number;
  attempts: readonly Attempt[];
  onPick: (n: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const duel = useRef<ReturnType<HogwartsScene['duel']> | null>(null);
  const won = isWon(attempts, must(GAMES[game - 1]));
  const at = useEffectEvent(() => {
    const { cx, top } = must(GAME_WINDOWS[game - 1]);
    scene?.enchant(present(present(host.current).querySelector('svg')));
    duel.current?.front();
    duel.current?.at(game, [cx, top + 14.5], won);
  });
  useEffect(() => {
    if (!scene) return;
    const box = present(host.current);
    const svg = present(box.querySelector('svg'));
    const made = scene.duel(svg);
    duel.current = made;
    const clock = scene.clock(box, (s) => made.tick(s));
    made.open();
    at();
    clock.start();
    return () => {
      clock.stop();
      svg.querySelector('[data-duel]')?.remove();
    };
  }, [scene]);
  useEffect(() => {
    at();
  }, [game, won, attempts]);
  return (
    <div ref={host}>
      <CampaignCastle
        attempts={attempts}
        selected={`game-${game}`}
        stamped={null}
        onPick={(id) => onPick(must(GAMES.find((g) => g.id === id)).n)}
      />
    </div>
  );
}

function Open({
  picker,
  game,
  attempts,
  onGame,
  onTries,
  onPlayers,
}: {
  picker: CampaignPickerState;
  game: number;
  onPlayers: (n: number) => void;
  attempts: readonly Attempt[];
  onGame: (n: number) => void;
  onTries: (() => void) | undefined;
}) {
  const scene = useScene('hogwarts');
  const toggle = (hero: Hero) => {
    const on = picker.heroes.includes(hero);
    // The game takes at least two.
    if (on && picker.heroes.length < 3) return;
    const heroes = on ? picker.heroes.filter((h) => h !== hero) : [...picker.heroes, hero];
    picker.setHeroes(heroes);
    onPlayers(heroes.length);
  };
  const wins = GAMES.filter((g) => isWon(attempts, g)).length;
  return (
    <>
      <Castle scene={scene} game={game} attempts={attempts} onPick={onGame} />
      <Segmented
        fill
        label="Game"
        value={String(game)}
        onChange={(n) => onGame(Number(n))}
        items={Array.from({ length: GAME_COUNT }, (_, i) => ({
          key: String(i + 1),
          label: String(i + 1),
          name: `Game ${i + 1}`,
        }))}
      />
      <div role="group" aria-label="Who’s playing" className="flex gap-2">
        {HEROES.map((h) => (
          <Person
            key={h.key}
            name={h.name}
            picture={h.key === 'harry' ? scene?.harry : undefined}
            on={picker.heroes.includes(h.key)}
            onClick={() => toggle(h.key)}
          />
        ))}
      </div>
      {onTries && (
        <button type="button" className={`${quietLinkClass} self-end`} onClick={onTries}>
          {wins} of {GAME_COUNT} won
        </button>
      )}
    </>
  );
}

export default function HogwartsPicker({
  picker,
  game,
  onGame,
  onPlayers,
  onTries,
}: {
  picker: CampaignPickerState;
  /** The campaign game whose rulebook is on screen. */
  game: number;
  onGame: (n: number) => void;
  onPlayers: (n: number) => void;
  /** Opens the record of tries. */
  onTries: () => void;
}) {
  const { admin, ready, attempts } = useCampaignRecord();
  const next = ready ? nextGame(attempts)?.n : undefined;
  const status = () => {
    if (!ready) return 'Campaign';
    if (isWon(attempts, must(GAMES[game - 1]))) return 'Won';
    return game === next ? 'Next' : 'Later';
  };
  return (
    <>
      <Capsule title={`Game ${game}`} note={status()}>
        <Open
          picker={picker}
          game={game}
          attempts={attempts}
          onGame={onGame}
          onTries={admin ? onTries : undefined}
          onPlayers={onPlayers}
        />
      </Capsule>
      {next !== undefined && game !== next && (
        <Peek
          text={isWon(attempts, must(GAMES[game - 1])) ? 'You won this one.' : 'Looking ahead.'}
          back={`Back to Game ${next}`}
          onBack={() => onGame(next)}
        />
      )}
    </>
  );
}
