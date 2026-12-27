import { lazy, Suspense, useState } from 'react';
import { useParams } from 'react-router';
import type { WishlistItem } from '../data/types';
import { useGames } from '../context/useGames';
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
import Notice from './Notice';
import VoteNotices from './VoteNotices';
import {
  creditClass,
  detailSectionClass,
  headerActionsClass,
  headerButtonClass,
  headerButtonLiveClass,
  pageHeaderClass,
  pageTitleClass,
  tagsClass,
} from './sharedClasses';
import { voteLabel } from '../utils/voteLabel';
import { reportRulebookFailure } from '../client/loadFailures';
import { outOfReach } from '../pdfjs/saved';

const PdfReader = lazy(() => import('./PdfReader'));

/** Reports a rulebook the reader couldn't show, as the rules page does. */
function reportFailure(pdf: string) {
  void outOfReach(pdf).then((unreachable) => reportRulebookFailure(pdf, !unreachable));
}

/** A wishlist game's rulebooks: its own first, then its further ones. */
function wishBooks(item: WishlistItem) {
  const own = item.rules ? [{ label: item.rulesLabel ?? 'Rules', pdf: item.rules }] : [];
  return [...own, ...(item.moreRules ?? []).map((m) => ({ label: m.label, pdf: m.pdf }))];
}

/**
 * /wish/:id (WishPageLink): PageHeader with art, tutorial, buy and vote buttons, facts, keywords, suggester, awards,
 * rulebook tabs; no write-up. Everything besides the vote moved here from the list.
 */
export default function WishPage() {
  const { id } = useParams<{ id: string }>();
  const { items, loaded, failed, reload } = useWishlistItems();
  const { stale } = useGames();
  const item = items.find((w) => w.id === id);
  if (!item) {
    if (failed) {
      // No answer and none saved: the game may well exist, so don't call the box empty.
      return (
        <>
          <title>Game not loaded · The Game Room</title>
          {/* The page's one heading: with no answer there is no name to give it. */}
          <header className={pageHeaderClass}>
            <h1 className={pageTitleClass}>Wishlist game</h1>
          </header>
          <Notice tone="error" action={{ label: 'Try again', onClick: reload }}>
            The game didn't load. Check the connection, then try again.
          </Notice>
        </>
      );
    }
    return loaded && !stale ? <NotFoundPage /> : <RouteFallback />;
  }
  return <WishPageFor key={item.id} item={item} pages={familyOf(item, items)} />;
}

function WishPageFor({ item, pages }: { item: WishlistItem; pages: readonly WishlistItem[] }) {
  const { counts, myVotes, toggle, loaded, loadFailed, reload, failedVote, retryVote } = useWishlistVotes([item.id]);
  const count = counts[item.id] ?? 0;
  const voted = myVotes.has(item.id);
  const pager = useWishPageRoute(pages, item.id);
  const books = wishBooks(item);
  const [shown, setShown] = useState(0);
  const book = books[shown];
  return (
    <>
      <title>{`${item.name} · The Game Room`}</title>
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
            aria-label={voteLabel(voted, loaded ? count : undefined, item.name)}
            className={`${headerButtonClass} disabled:cursor-not-allowed disabled:opacity-50 ${
              voted
                ? 'cursor-pointer border-vote bg-vote text-on-fill'
                : 'cursor-pointer border-vote/60 bg-blue-bg text-text hover:bg-blue-tint/12'
            }`}
          >
            <span className={`flex translate-y-[-0.5px] ${voted ? 'text-on-fill' : 'text-vote'}`}>
              <VoteHeartIcon filled={voted} />
            </span>
            <span className="tabular-nums">
              {voted ? 'Voted' : 'Vote'}
              {count > 0 && ` · ${count}`}
            </span>
          </button>
        </div>
      </PageHeader>
      <VoteNotices loadFailed={loadFailed} onReload={reload} failed={failedVote !== null} onRetry={retryVote} />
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
            <PdfReader key={book.pdf} src={book.pdf} title={`${item.name} rules`} onFail={reportFailure} />
          </Suspense>
        </section>
      )}
    </>
  );
}
