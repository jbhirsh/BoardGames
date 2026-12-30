import LineText from './LineText';
import type { Game } from '../data/types';

/** A Monster Box rule's stored text starts so (isBoxRule): it shows after the rule's name instead. */
const BOX = 'Monster Box: ';

/** A rule as one line: its name in bold, then what it says. */
function lineOf({ name, text }: { name: string; text: string }): string {
  if (!text.startsWith(BOX)) return `**${name}:** ${text}`;
  const rest = text.slice(BOX.length);
  return `**${name} (Monster Box):** ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
}

/** The owner's house rules for a game, styled like the card's other rules. A wide card shows two columns. */
export default function HouseRules({ rules }: { rules: NonNullable<Game['houseRules']> }) {
  return (
    <ul className="py-1 @min-[600px]:grid @min-[600px]:grid-cols-2">
      {rules.map((r) => (
        <li key={r.name} className="px-4 py-2 text-[14px] leading-[1.4] text-text2">
          <LineText text={lineOf(r)} />
        </li>
      ))}
    </ul>
  );
}
