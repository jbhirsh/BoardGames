import { use } from 'react';
import { RulePiecesContext } from '../context/rulePiecesValue';
import type { RulePiece } from '../data/rulePieces';
import Popover from './Popover';
import { must, present } from '../../shared/must.ts';

/** How tall a set's pictures, and one in the words, are drawn against a pop-up of one piece. */
const IN_SET = 32 / 88;
const IN_WORDS = 20 / 88;

function PiecePicture({ piece, scale = 1, inline = false }: { piece: RulePiece; scale?: number; inline?: boolean }) {
  const { image, dark, size } = must(present(use(RulePiecesContext)).pictures.get(piece));
  const [width, height] = size.map((px) => Math.round(px * scale));
  return (
    <picture>
      {dark && <source srcSet={dark} media="(prefers-color-scheme: dark)" />}
      <img
        src={image}
        alt=""
        width={width}
        height={height}
        className={inline ? 'mr-1 inline-block align-text-bottom' : 'block'}
      />
    </picture>
  );
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
/** A piece's own name, under it in a set: "catan/ore" is Ore, and "pandemic/cube-blue" Blue. */
const nameOf = (piece: RulePiece) =>
  piece === 'catan/sheep'
    ? 'Wool'
    : capital(
        piece
          .slice(piece.indexOf('/') + 1)
          .replace(/^(?:cube|tile)-/, '')
          .replaceAll('-', ' '),
      );

/** A piece's name in a rule: a dotted line under it, and a tap opens its picture. */
export default function PieceWord({ words, entry }: { words: string; entry: number }) {
  const game = use(RulePiecesContext);
  const pieces = game?.list[entry]?.pieces;
  // Text of the owner's that only looks like a mark.
  if (!game || !pieces?.length) return words;
  if (game.shown)
    return (
      <>
        {pieces.map((piece) => (
          <PiecePicture key={piece} piece={piece} scale={IN_WORDS} inline />
        ))}
        {words}
      </>
    );
  return (
    <Popover
      buttonClassName={() =>
        'cursor-pointer underline decoration-text3 decoration-dotted decoration-1 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue'
      }
      label={`${words}, show its picture`}
      title={words}
      quiet
      inText
      trigger={words}
    >
      {/* One piece says only what the panel is named. */}
      <span
        aria-hidden={pieces.length === 1 || undefined}
        className="flex flex-wrap items-end justify-center gap-x-4 gap-y-3 p-1"
      >
        {pieces.map((piece) => (
          <span
            key={piece}
            className={`flex flex-col items-center gap-2 text-text ${pieces.length > 1 ? 'text-[12px] leading-4' : 'text-[14px] leading-4.25 font-semibold'}`}
          >
            <PiecePicture piece={piece} scale={pieces.length > 1 ? IN_SET : 1} />
            {pieces.length > 1 ? nameOf(piece) : capital(words)}
          </span>
        ))}
      </span>
    </Popover>
  );
}
