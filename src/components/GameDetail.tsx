import type { DetailSection } from '../data/types';
import LineText from './LineText';
import {
  detailHeadingClass,
  detailSectionClass,
  detailTextClass,
  smallDetailHeadingClass,
  smallDetailTextClass,
} from './sharedClasses';

/**
 * A long write-up: headed sections, on More (`small`, a size down, for add-ons). A body with lists,
 * tables or bold words draws them as the rule cards do (#697).
 */
export default function GameDetail({ sections, small = false }: { sections: DetailSection[]; small?: boolean }) {
  return (
    <>
      {sections.map((s) => {
        // Several lines can hold a list, which a paragraph can't.
        const Body = s.body.includes('\n') ? 'div' : 'p';
        return (
          <div key={s.heading} className={detailSectionClass}>
            <h3 className={small ? smallDetailHeadingClass : detailHeadingClass}>{s.heading}</h3>
            <Body className={small ? smallDetailTextClass : detailTextClass}>
              <LineText text={s.body} />
            </Body>
          </div>
        );
      })}
    </>
  );
}
