import { dotClass, markClass, markOffClass, markOnClass, optionClass } from './optionClasses';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { CheckIcon } from '../Icons';
import { radioMove } from '../../utils/radioMove';

interface Option<T> {
  value: T;
  label: string;
  /** An icon before the label (menu rows). */
  icon?: ReactNode;
}

interface Props<T> {
  /** Names the group for assistive tech, e.g. "Players". */
  label: string;
  options: readonly Option<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** Menu rows: the chosen one is blue with a tick at the right, no round mark. */
  menu?: boolean;
}

/**
 * A dropdown's single-choice options: a radio group, so assistive tech
 * announces one choice out of several (the multi-choice keywords list keeps
 * its checkboxes), drawn with round marks to match. The group is one Tab
 * stop, on the chosen option; the arrow keys, Home and End move between
 * options and Enter or Space picks one. Unlike a standalone radio group,
 * moving doesn't pick, because picking closes the dropdown.
 */
export default function RadioOptions<T extends string | number>({
  label,
  options,
  selected,
  onSelect,
  menu = false,
}: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.findIndex((opt) => opt.value === selected);
  const tabStop = chosen === -1 ? 0 : chosen;

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const to = radioMove(e.key, from, options.length);
    if (to === null) return;
    e.preventDefault();
    refs.current[to]!.focus();
  };

  return (
    <div role="radiogroup" aria-label={label}>
      {options.map((opt, i) => {
        const isSel = opt.value === selected;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isSel}
            tabIndex={i === tabStop ? 0 : -1}
            className={
              menu
                ? `${optionClass(isSel)} min-h-11 px-3.5 font-medium sm:min-h-0 ${isSel ? '' : 'text-text!'}`
                : optionClass(isSel)
            }
            onClick={() => onSelect(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {menu ? (
              <>
                {opt.icon}
                <span className="flex-1">{opt.label}</span>
                {isSel && (
                  <span className="size-3.5 [&_svg]:size-3.5 [&_svg]:fill-none [&_svg]:stroke-current">
                    <CheckIcon />
                  </span>
                )}
              </>
            ) : (
              <>
                <span className={`${markClass} rounded-[50%] ${isSel ? `${markOnClass} ${dotClass}` : markOffClass}`} />
                {opt.label}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
