import { Fragment, use, useState, type ReactNode } from 'react';
import { TimerRowContext, useHelperTimer, type HelperTimerValue } from '../context/helperTimerValue';
import { changeWords, howtoLayout, type HowtoBlock } from '../utils/howtoLayout';
import { runsOf, spoken } from '../data/lineMarks';
import { isPictured } from '../context/cardPicturesValue';
import { useMarkPieces } from '../context/rulePiecesValue';
import { ListCredit, WithCard } from './CardPictures';
import PieceWord from './PieceWord';
import { must } from '../../shared/must.ts';

interface Look {
  /** The line's bold words and headings stand out from its own colour; a ticked setup step's don't. */
  strong: string;
  /** What draws `{pick}`: the page's button that opens the first-player picker, else its words. */
  pick?: (words: string) => ReactNode;
  /** Words to mark in the plain text, for the owner to check. */
  flags?: readonly string[];
  /** The line's timer: whether it is open, and the tap on its words. */
  timer?: { open: boolean; toggle: () => void; Word: HelperTimerValue['Word'] };
}

/** Plain words with each flagged one in a mark. */
function Marked({ text, flags }: { text: string; flags: readonly string[] }) {
  const escaped = flags.map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.split(new RegExp(`(${escaped.join('|')})`)).map((part, i) =>
    flags.includes(part) ? (
      <mark key={i} className="inline-block rounded-sm bg-warn-bg px-1 text-warn-fg">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** Words with their marks drawn: bold, and in blue a number the player count changes. */
function Words({ text, look }: { text: string; look: Look }) {
  return runsOf(text).map((run, i) => {
    if (run.kind === 'number')
      return (
        <b key={i} className="font-semibold text-blue">
          {run.text}
        </b>
      );
    const words =
      run.kind === 'pick' && look.pick ? (
        <Fragment key={i}>{look.pick(run.text)}</Fragment>
      ) : run.kind === 'timer' && look.timer ? (
        <look.timer.Word key={i} words={run.text} open={look.timer.open} onToggle={look.timer.toggle} />
      ) : run.piece !== undefined ? (
        <PieceWord key={i} words={run.text} entry={run.piece} />
      ) : (
        run.text
      );
    if (run.bold)
      return (
        <b key={i} className={look.strong}>
          {words}
        </b>
      );
    return look.flags?.length && run.kind === 'plain' ? <Marked key={i} text={run.text} flags={look.flags} /> : words;
  });
}

/** The card each row is about, when every row is about one: a list of a game's cards. */
const cardsOf = (names: readonly string[]) => (names.every(isPictured) ? names : []);

/** A line's list under its first sentence: numbered steps, a table of labels, bullets, a small table or paragraphs. */
function Block({ lead, block, look }: { lead: string; block: HowtoBlock; look: Look }) {
  const words = (text: string) => <Words text={text} look={look} />;
  if (block.kind === 'steps')
    return (
      <ol className="mt-1 list-decimal pl-5">
        {block.items.map((item, i) => (
          <li key={i} className="py-0.5 pl-0.5">
            {words(item)}
          </li>
        ))}
      </ol>
    );
  if (block.kind === 'bullets')
    return (
      <ul className="mt-1 list-disc pl-5">
        {block.items.map((item, i) => (
          <li key={i} className="py-0.5">
            {words(item)}
          </li>
        ))}
      </ul>
    );
  if (block.kind === 'labels') {
    const cards = cardsOf(block.rows.map((r) => r.label));
    return (
      <>
        <dl className="mt-1 grid grid-cols-[fit-content(55%)_minmax(0,1fr)]">
          {block.rows.map((row, i) => (
            <div
              key={i}
              className={`col-span-2 grid grid-cols-subgrid ${cards.length > 0 ? 'items-center' : ''} py-1.5 ${i > 0 ? 'border-t border-border' : ''}`}
            >
              <dt className={`pr-3 ${look.strong}`}>
                <WithCard name={cards[i]}>{words(row.label)}</WithCard>
              </dt>
              <dd>{words(row.text)}</dd>
            </div>
          ))}
        </dl>
        {cards.length > 0 && <ListCredit />}
      </>
    );
  }
  if (block.kind === 'table') {
    const cards = cardsOf(block.rows.map((r) => must(r[0])));
    return (
      <div className="mt-1 overflow-x-auto">
        <table aria-label={spoken(lead) || undefined} className="w-full border-collapse">
          <thead>
            <tr>
              {block.head.map((cell, i) => (
                <th key={i} scope="col" className={`py-1 pr-2 text-left ${look.strong}`}>
                  {words(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, i) => (
              <tr key={i} className="border-t border-border">
                {row.map((cell, j) => (
                  <td key={j} className={`py-1 pr-2 ${cards.length > 0 ? 'align-middle' : 'align-top'}`}>
                    <WithCard name={j === 0 ? cards[i] : undefined}>{words(cell)}</WithCard>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {cards.length > 0 && <ListCredit />}
      </div>
    );
  }
  return block.items.map((item, i) => (
    <p key={i} className="mt-1">
      {words(item)}
    </p>
  ));
}

/**
 * A rule card line (#696) or a section of a game's description (#697). `howtoLayout` gives its
 * layout and `lineMarks` its marks. A list is a block, so never put one in a `span`, `p` or button.
 */
export default function LineText({
  text,
  dim,
  pick,
  flags,
}: { text: string; dim?: boolean } & Pick<Look, 'pick' | 'flags'>) {
  const marking = useMarkPieces();
  const helper = useHelperTimer();
  const row = use(TimerRowContext);
  const [own, setOwn] = useState(false);
  const open = row ? row.open : own;
  const toggle = row ? row.toggle : () => setOwn(!own);
  let layout = howtoLayout(text);
  if (helper) {
    const seen = {};
    layout = changeWords(layout, (words) => helper.mark(words, seen));
  }
  const { lead, block } = marking ? changeWords(layout, marking()) : layout;
  const look = {
    strong: dim ? 'font-semibold' : 'font-semibold text-text',
    pick,
    flags,
    timer: helper ? { open, toggle, Word: helper.Word } : undefined,
  };
  return (
    <>
      <Words text={lead} look={look} />
      {block && <Block lead={lead} block={block} look={look} />}
      {helper && !row && open && <helper.Inline />}
    </>
  );
}
