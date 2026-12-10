import VoteHeart from './VoteHeart';
import WishPageLink from './WishPageLink';

/** A wishlist game's two actions on its card or line: the vote heart, and the link to its own page. */
export default function WishActions({
  id,
  name,
  voteCount,
  voted,
  disabled,
  onVote,
}: {
  id: string;
  name: string;
  voteCount: number;
  voted: boolean;
  disabled?: boolean;
  onVote: (id: string) => void;
}) {
  return (
    <>
      <VoteHeart
        where="line"
        itemName={name}
        voteCount={voteCount}
        voted={voted}
        onClick={() => onVote(id)}
        disabled={disabled}
      />
      <WishPageLink id={id} name={name} />
    </>
  );
}
