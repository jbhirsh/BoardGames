import { Fragment, type ReactNode } from 'react';
import { howtoLayout, type HowtoBlock } from '../utils/howtoLayout';
import { runsOf, spoken } from '../data/lineMarks';

interface Look {
  /** The line's bold words and headings stand out from its own colour; a ticked setup step's don't. */
  strong: string;
  /** What draws `{pick}`: the page's link to the first-player picker, else its words. */
  pick?: (words: string) => ReactNode;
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
    const words = run.kind === 'pick' && look.pick ? <Fragment key={i}>{look.pick(run.text)}</Fragment> : run.text;
    return run.bold ? (
      <b key={i} className={look.strong}>
        {words}
      </b>
    ) : (
      words
    );
  });
}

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
  if (block.kind === 'labels')
    return (
      <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)]">
        {block.rows.map((row, i) => (
          <div key={i} className={`col-span-2 grid grid-cols-subgrid py-1.5 ${i > 0 ? 'border-t border-border' : ''}`}>
            <dt className={`pr-3 ${look.strong}`}>{words(row.label)}</dt>
            <dd>{words(row.text)}</dd>
          </div>
        ))}
      </dl>
    );
  if (block.kind === 'table')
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
                  <td key={j} className="py-1 pr-2 align-top">
                    {words(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return block.items.map((item, i) => (
    <p key={i} className="mt-1">
      {words(item)}
    </p>
  ));
}

/**
 * A rule card line as every card draws it (#696). It uses `howtoLayout` for its layout and
 * `lineMarks` for its marks. A list is a block, so never put one in a `span`, `p` or button.
 */
export default function LineText({ text, dim, pick }: { text: string; dim?: boolean; pick?: Look['pick'] }) {
  const { lead, block } = howtoLayout(text);
  const look = { strong: dim ? 'font-semibold' : 'font-semibold text-text', pick };
  return (
    <>
      <Words text={lead} look={look} />
      {block && <Block lead={lead} block={block} look={look} />}
    </>
  );
}
