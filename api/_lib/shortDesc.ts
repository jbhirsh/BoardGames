// A description's first sentence, a moved game's card line without a BGG summary (moves.ts).
// The client's copy (src/utils/shortDesc.ts) is held equal by shortDesc.property.test.ts.

/** The first sentence of `desc`, or all of it when it has no full stop. */
import { must } from '../../shared/must.ts';

export function shortDesc(desc: string): string {
  // A closing quote or bracket after the stop stays with the sentence.
  const m = /^(.*?[.!?][”"')\]]*)(?=\s)/s.exec(desc.trim());
  return m ? must(m[1]) : desc.trim();
}
