import { present } from '../../shared/must';
import { useRef, useState } from 'react';
import { unlockSound } from '../client/tableSound';
import type { Game } from '../data/types';
import FortuneHand from './FortuneHand';
import Spotlight, { type SpotlightHandle } from './Spotlight';
import Wheel, { type WheelHandle, type WheelLine } from './Wheel';

/** What a spin runs on: the spotlight's games and their winner, or the slot machine's. */
export type SpinPlay =
  | { way: 'light'; games: readonly Game[]; winner: Game }
  | { way: 'slot'; games: readonly Game[]; lines: readonly WheelLine[] };

/**
 * The first stage of a way that spins, with its button: Spin, then Stop. The slot machine rests until
 * it's flicked or Spin is pressed; the spotlight is off at once. Key it by its deal.
 */
export default function SpinStage({
  play,
  title,
  line,
  sound,
  onToggleSound,
  draw,
  onLand,
}: {
  play: SpinPlay;
  title: string;
  line: string;
  sound: boolean;
  onToggleSound: () => void;
  /** The slot machine's winner, one of its games: asked as its spin starts. */
  draw: () => Game;
  /** It has landed on `game`, whose cover is at `cover`. `instant`: there was no spin. */
  onLand: (game: Game, cover: HTMLElement, instant: boolean) => void;
}) {
  const [started, setStarted] = useState(false);
  const [stopped, setStopped] = useState(false);
  const wheelRef = useRef<WheelHandle>(null);
  const spotlightRef = useRef<SpotlightHandle>(null);
  const winnerRef = useRef<Game>(null);
  const waiting = play.way === 'slot' && !started;
  const spin = () => {
    if (sound) unlockSound();
    present(wheelRef.current).spin();
  };
  const stop = () => {
    setStopped(true);
    present((play.way === 'slot' ? wheelRef : spotlightRef).current).stop();
  };
  return (
    <FortuneHand
      title={title}
      line={line}
      sound={{ on: sound, onToggle: onToggleSound }}
      action={
        waiting
          ? { label: 'Spin', primary: true, onPress: spin }
          : { label: stopped ? 'Stopping…' : 'Stop', busy: stopped, onPress: stop }
      }
      stage={
        play.way === 'slot' ? (
          <Wheel
            ref={wheelRef}
            lines={play.lines}
            pick={() => {
              winnerRef.current = draw();
              return play.games.indexOf(winnerRef.current);
            }}
            sound={sound}
            onStart={() => setStarted(true)}
            onLand={(cover, instant) => onLand(present(winnerRef.current), cover, instant)}
            className="[--row:clamp(54px,calc((100dvh-var(--rest)-34px)/5.6),78px)]"
          />
        ) : (
          <Spotlight
            ref={spotlightRef}
            games={play.games}
            winner={play.winner}
            sound={sound}
            onLand={(cover, instant) => onLand(play.winner, cover, instant)}
          />
        )
      }
    />
  );
}
