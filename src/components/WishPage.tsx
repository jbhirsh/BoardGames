import { lazy, Suspense, useState } from 'react';
import { useParams } from 'react-router';
import type { WishlistItem } from '../data/types';
import { useWishlistItems } from '../context/useWishlistItems';
import { familyOf } from '../utils/wishFamilies';
import { useWishPageRoute } from '../hooks/useWishPager';
import { useWishlistVotes } from '../hooks/useWishlistVotes';
import { amazonURL, ytURL } from '../utils/urls';
import NotFoundPage from './NotFoundPage';
import CardEditButton from './CardEditButton';
import PageHeader from './PageHeader';
import { fromWishlist } from '../utils/editTarget';
import ExternalLink from './ExternalLink';
import DifficultyMeta from './DifficultyMeta';
import { FactPills, KeywordsLine } from './HeaderFacts';
import KindTag from './KindTag';
import TutorialButton from './TutorialButton';
import ArtPager from './ArtPager';
import { CartIcon, VoteHeartIcon } from './Icons';
import RouteFallback from './RouteFallback';
import {
  creditClass,
  detailSectionClass,
  headerActionsClass,
  headerButtonClass,
  headerButtonLiveClass,
  tagsClass,
} from './sharedClasses';

const PdfReader = lazy(() => import('./PdfReader'));

/** A wishlist game's rulebooks: its own first, then its further ones. */
function wishBooks(item: WishlistItem) {
  const own = item.rules ? [{ label: item.rulesLabel ?? 'Rules', pdf: item.rules }] : [];
  return [...own, ...(item.moreRules ?? []).map((m) => ({ label: m.label, pdf: m.pdf }))];
}

/**
 * /wish/:id: one wishlist game's own page, reached by the arrow on its card
 * or line (WishPageLink). The collection's page header (PageHeader, as the rules page draws it): its box art, name and one line, its
 * tutorial, where to buy it and its vote as the same header buttons, then the card's
 * line of facts and its keywords as plain pills, then who suggested it, its awards and its rulebook (the same reader
 * the rules page draws, a tab for each further book), with no long write-up. Everything the wishlist's cards and lines used to carry
 * besides the vote heart moved here.
 */
export default function WishPage() {
  const { id } = useParams<{ id: string }>();
  const { items, loaded } = useWishlistItems();
  const item = items.find((w) => w.id === id);
  if (!item) return loaded ? <NotFoundPage /> : <RouteFallback />;
  return <WishPageFor key={item.id} item={item} pages={familyOf(item, items)} />;
}

function WishPageFor({ item, pages }: { item: WishlistItem; pages: readonly WishlistItem[] }) {
  const { counts, myVotes, toggle, loaded } = useWishlistVotes([item.id]);
  const count = counts[item.id] ?? 0;
  const voted = myVotes.has(item.id);
  const pager = useWishPageRoute(pages, item.id);
  const books = wishBooks(item);
  const [shown, setShown] = useState(0);
  const book = books[shown];
  return (
    <>
      <PageHeader
        title={item.name}
        titleTag={item.expands && <KindTag>{item.expandsKind ?? 'expansion'}</KindTag>}
        desc={item.short ?? item.desc}
        art={item.img ? { img: item.img, imgEdge: item.imgEdge, name: item.name } : true}
        pills={
          <FactPills players={item.players} dur={item.dur} difficulty={<DifficultyMeta item={item} bars labelled />} />
        }
        keywords={<KeywordsLine kw={item.kw} />}
        artCorner={
          <>
            <ArtPager pager={pager} />
            <CardEditButton name={item.name} target={() => fromWishlist(item)} />
          </>
        }
      >
        {/* The collection page's header buttons: the tutorial, then where to buy it, then the vote. */}
        <div className={headerActionsClass(3)}>
          <TutorialButton href={ytURL(item.yt)} label={`Watch ${item.name} tutorial on YouTube`} />
          <ExternalLink
            href={amazonURL(item.name)}
            aria-label={`Buy ${item.name} on Amazon`}
            className={`${headerButtonClass} ${headerButtonLiveClass}`}
          >
            <CartIcon /> Buy
          </ExternalLink>
          <button
            type="button"
            onClick={() => void toggle(item.id)}
            disabled={!loaded}
            aria-pressed={voted}
            aria-label={`${voted ? 'Voted' : 'Vote'} for ${item.name} (${count} ${count === 1 ? 'vote' : 'votes'})`}
            className={`${headerButtonClass} disabled:cursor-not-allowed disabled:opacity-50 ${
              voted
                ? 'cursor-pointer border-vote bg-vote text-on-fill'
                : 'cursor-pointer border-vote/60 bg-blue-bg text-text hover:bg-blue-tint/12'
            }`}
          >
            <span className={voted ? 'text-on-fill' : 'text-vote'}>
              <VoteHeartIcon filled={voted} />
            </span>
            <span className="tabular-nums">
              {voted ? 'Voted' : 'Vote'}
              {count > 0 && ` · ${count}`}
            </span>
          </button>
        </div>
      </PageHeader>
      {item.suggestedBy && (
        <div className={detailSectionClass}>
          <p className={creditClass}>Suggested by {item.suggestedBy}</p>
        </div>
      )}
      {book && (
        <section aria-label="Rulebook" className="mt-4">
          {books.length > 1 && (
            <div className={`${tagsClass} mb-3 justify-center`}>
              {books.map((b, i) => (
                <button
                  key={b.pdf}
                  type="button"
                  aria-pressed={i === shown}
                  onClick={() => setShown(i)}
                  className={`${headerButtonClass} cursor-pointer ${i === shown ? 'border-blue-fill bg-blue-fill text-on-fill' : headerButtonLiveClass}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          )}
          <Suspense fallback={<p className="text-center text-[14px] text-text2">Loading the rulebook…</p>}>
            <PdfReader key={book.pdf} src={book.pdf} title={`${item.name} rules`} />
          </Suspense>
        </section>
      )}
    </>
  );
}
