import type { ComponentType } from 'react';
import { useFilterDispatch, useFilterLayout } from '../context/useFilter';
import { useWishlistItems } from '../context/useWishlistItems';
import { goToSuggest } from '../client/suggest';
import type { CollectionMode } from '../data/types';
import RandomPicker from './RandomPicker';
import { HeartIcon, PlusIcon, ShelfIcon } from './Icons';
import { phoneActionClass, pickButtonClass } from './sharedClasses';
import { must } from '../../shared/must.ts';

const TABS: { mode: CollectionMode; label: string; Icon: ComponentType }[] = [
  { mode: 'own', label: 'Collection', Icon: ShelfIcon },
  { mode: 'want', label: 'Wishlist', Icon: HeartIcon },
];

/**
 * The phone's bottom bar: Collection/Wishlist toggle, with Pick for us or Suggest a game
 * between. Sticky; hidden while a text field has focus. Suggest waits disabled for
 * wishlist entries.
 */
export default function PhoneNav() {
  const { collection } = useFilterLayout();
  const dispatch = useFilterDispatch();
  const { loaded } = useWishlistItems();
  const tab = ({ mode, label, Icon }: (typeof TABS)[number]) => (
    <button
      key={mode}
      type="button"
      className="flex h-13 cursor-pointer flex-col items-center justify-center gap-0.75 rounded-xl text-[12px] font-semibold tracking-[0.2px] whitespace-nowrap text-text2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue aria-pressed:text-blue"
      aria-pressed={collection === mode}
      onClick={() => dispatch({ type: 'SET_COLLECTION', payload: mode })}
    >
      <Icon />
      {label}
    </button>
  );

  // Foot padding is the larger of 8px and the home indicator inset. iOS pads 8px less, none in
  // Safari, as its toolbar made buttons sit high.
  // Its colour carries on below, over a sliver Safari can show.
  return (
    <nav
      className="sticky bottom-0 z-150 grid grid-cols-[1fr_auto_1fr] items-center gap-1 bg-bg px-gutter pt-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-[0_24px_0_var(--color-bg)] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-[linear-gradient(to_bottom,transparent,var(--color-bg))] before:content-[''] supports-[-webkit-touch-callout:none]:pb-[max(0px,env(safe-area-inset-bottom)-8px)] [body:has(:is(input:not([type=checkbox],[type=radio]),textarea):focus)_&]:invisible"
      aria-label="Which games to show"
      data-phone-nav
    >
      {tab(must(TABS[0]))}
      <div className="flex justify-center">
        <RandomPicker variant="bar" hidden={collection !== 'own'} />
        <button
          type="button"
          className={`pick-btn phone-action ${pickButtonClass} ${phoneActionClass} pr-[22.5px] max-xs:pr-3.5`}
          hidden={collection !== 'want'}
          disabled={!loaded}
          onClick={goToSuggest}
        >
          <PlusIcon />
          Suggest a game
        </button>
      </div>
      {tab(must(TABS[1]))}
    </nav>
  );
}
