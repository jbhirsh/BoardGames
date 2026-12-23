// Where our box differs from the rulebook on screen (#663): the Rule Helper's
// "Adjusted for our box" row, which opens the list. The PDF carries its own
// labels and last page, for when it is read outside the site.

import { useState } from 'react';
import type { RulebookChange } from '../data/types';
import SheetFrame from './SheetFrame';

const TITLE = 'Our older box';

function BoxIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      aria-hidden="true"
      className="size-3.5 flex-none"
    >
      <path strokeLinejoin="round" d="M8 1.8l5.6 3v6.4L8 14.2l-5.6-3V4.8zM2.6 4.9L8 7.8l5.4-2.9M8 7.8v6.2" />
    </svg>
  );
}

const cellClass = 'border-t border-border py-3 align-top leading-5.5';

export default function RulebookChanges({ changes }: { changes: RulebookChange[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 border-b border-border px-4 text-left text-[14px] text-text2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
        onClick={() => setOpen(true)}
      >
        <BoxIcon />
        <span className="flex-1">Adjusted for our box</span>
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
          className="size-3 flex-none"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 3.5L10.5 8 6 12.5" />
        </svg>
      </button>
      {open && (
        <SheetFrame title={TITLE} onClose={() => setOpen(false)}>
          <table aria-label="What we use instead" className="w-full table-fixed border-collapse text-left">
            <thead>
              <tr className="text-[14px]">
                <th scope="col" className="pb-2 font-semibold text-text2">
                  Rulebook says
                </th>
                <th scope="col" className="pb-2 pl-4 font-semibold text-blue">
                  We use
                </th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={`${c.says}|${c.use}`}>
                  <td className={`${cellClass} text-[14px] text-text2`}>{c.says}</td>
                  <td className={`${cellClass} pl-4 text-[16px] font-semibold text-text`}>
                    <span className="flex gap-2">
                      <span aria-hidden="true" className="font-normal text-text2">
                        →
                      </span>
                      {c.use}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SheetFrame>
      )}
    </>
  );
}
