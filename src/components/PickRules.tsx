import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';
import { FROM_LIST } from '../utils/fromList';
import type { Pick } from '../utils/resolvePick';
import { rulebookPath } from '../utils/rulebooks';
import { rulesURL } from '../utils/urls';
import ExternalLink from './ExternalLink';
import { rulesButtonClass } from './fortuneClasses';
import { usePollVote } from '../context/pollContext';

/** A pick's View rules: its rules page, closing the picker first. */
export default function PickRules({ pick: { game, sub: part }, onClose }: { pick: Pick; onClose: () => void }) {
  const navigate = useNavigate();
  // A poll leads to nothing past its own games.
  if (usePollVote()) return null;
  if (!game.rules && !part?.rules) {
    // A game without its own rulebook (one the owner moved) has no rules page: search the web instead.
    return (
      <ExternalLink className={rulesButtonClass} href={rulesURL(game.name)}>
        View rules
      </ExternalLink>
    );
  }
  return (
    <button
      type="button"
      className={rulesButtonClass}
      onClick={() => {
        const to = rulebookPath(game.slug, part?.rules ? part.slug : undefined);
        // Closed before leaving: the scroll lock's cleanup restores the list's offset, which the
        // router saves for Back. Still pinned, the page would read as 0.
        flushSync(onClose);
        void navigate(to, { state: FROM_LIST });
      }}
    >
      View rules
    </button>
  );
}
