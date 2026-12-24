import type { DetailSection } from '../data/types';
import {
  detailHeadingClass,
  detailSectionClass,
  detailTextClass,
  smallDetailHeadingClass,
  smallDetailTextClass,
} from './sharedClasses';

/**
 * A long write-up: headed paragraphs, on More (`small`, a size down, for
 * add-ons).
 */
export default function GameDetail({ sections, small = false }: { sections: DetailSection[]; small?: boolean }) {
  return (
    <>
      {sections.map((s) => (
        <div key={s.heading} className={detailSectionClass}>
          <h3 className={small ? smallDetailHeadingClass : detailHeadingClass}>{s.heading}</h3>
          <p className={small ? smallDetailTextClass : detailTextClass}>{s.body}</p>
        </div>
      ))}
    </>
  );
}
