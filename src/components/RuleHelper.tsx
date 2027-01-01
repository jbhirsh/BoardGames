import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AiRulesIcon, CheckIcon } from './Icons';
import TutorialButton from './TutorialButton';
import Segmented from './Segmented';
import HelperFrame, { type FrameProps } from './HelperFrame';
import { SheetClose } from './SheetFrame';
import { useHelperTimer, type HelperTimerValue } from '../context/helperTimerValue';
import { headerButtonLiveClass } from './sharedClasses';

export type HelperTab = 'howto' | 'setup' | 'timer' | 'end' | 'ask';

const TITLES: Record<HelperTab, string> = {
  setup: 'Setup',
  howto: 'How to play',
  timer: 'Timer',
  end: 'Game end',
  ask: 'Ask AI',
};

/** The button that opens the Rule Helper, in the middle of the rulebook's bar. It goes while the helper is open. */
export function RuleHelperToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`rules-chat-toggle relative inline-flex h-8.5 shrink-0 items-center gap-2 rounded-control border px-3.5 text-[14px] leading-4 font-semibold whitespace-nowrap [transition:background_0.15s,border-color_0.15s] after:absolute after:-inset-1.25 after:content-[''] ${headerButtonLiveClass} ${open ? 'invisible' : ''}`}
      inert={open}
      aria-expanded={open}
      data-focus-target="setup"
      data-helper-opener=""
      onClick={onClick}
    >
      <AiRulesIcon size={16} />
      Rule Helper
    </button>
  );
}

/** The countdown, while a timer runs or is paused; the Timer tab's label then. */
const countdown = (helper: HelperTimerValue | null) =>
  helper && helper.timer.timer.status !== 'idle' ? helper.time : null;

function label(k: HelperTab, many: boolean, column: boolean, setupDone: boolean | undefined, time: string | null) {
  // Five equal tabs beside the rulebook have no room for all of this one. Its spoken name stays whole.
  if (k === 'howto' && many && column) return 'Play';
  if (k === 'timer' && time !== null) return <span className="text-blue tabular-nums">{time}</span>;
  if (k === 'setup' && setupDone) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="grid size-4 place-items-center rounded-full bg-ok-tint/20 text-ok-fg [&_svg]:size-2.5 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2"
        >
          <CheckIcon />
        </span>
        {TITLES[k]}
      </span>
    );
  }
  // Five tabs only fit a narrow bar with the last one's name cut short (#886). Its spoken name stays whole.
  if (k === 'ask' && many) {
    return (
      <>
        <span className="@max-[380px]:hidden">Ask AI</span>
        <span className="hidden @max-[380px]:inline">AI</span>
      </>
    );
  }
  return TITLES[k];
}

/** Which tabs have been opened, so each mounts when first shown and then stays, keeping its state. */
function useVisited(open: boolean, tab: HelperTab) {
  const [visited, setVisited] = useState<ReadonlySet<HelperTab>>(() => new Set(open ? [tab] : []));
  if (open && !visited.has(tab)) setVisited(new Set([...visited, tab]));
  return visited;
}

/**
 * The Rule Helper (#624, #886), in the column or the dock (HelperFrame).
 * Its tabs are those the game has: Setup, How to play, Timer, Game end, Campaign and Ask AI.
 */
export default function RuleHelper({
  tabs,
  tab,
  onTab,
  tutorial,
  setupDone,
  note,
  ...frame
}: FrameProps & {
  /** The tabs the game has, each with its content. */
  tabs: Partial<Record<HelperTab, ReactNode>>;
  tab: HelperTab;
  onTab: (tab: HelperTab) => void;
  /** The game's tutorial video when it has no How to play card to hold it: a button under the tabs. */
  tutorial?: string;
  /** Every Setup step is ticked: a green check on the Setup tab. */
  setupDone?: boolean;
  /** A row under the tabs, about the rulebook on screen. */
  note?: ReactNode;
}) {
  const keys = (Object.keys(TITLES) as HelperTab[]).filter((k) => Boolean(tabs[k]));
  const alone = keys.length === 1 && keys[0] === 'ask';
  const { column, open, onOpen, onClose } = frame;
  const time = countdown(useHelperTimer());
  const visited = useVisited(open, tab);
  // Each tab keeps its place: where it was scrolled to is put back as it is shown again.
  const panels = useRef(new Map<HelperTab, HTMLDivElement>());
  const places = useRef(new Map<HelperTab, number>());
  useLayoutEffect(() => {
    const el = panels.current.get(tab);
    if (el && open) el.scrollTop = places.current.get(tab) ?? 0;
  }, [tab, open]);
  const press = (k: HelperTab) => {
    onTab(k);
    if (!open) onOpen();
  };

  const header = alone ? (
    <div className="flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-[16px] font-semibold text-text">
        <span className="translate-y-[-0.5px] text-blue">
          <AiRulesIcon size={18} />
        </span>
        Ask AI
      </h2>
      {!column && <SheetClose label="Close Ask AI" onClick={onClose} />}
    </div>
  ) : (
    <Segmented
      fill
      tall={!column}
      tight={keys.length > 3}
      // Beside the rulebook there is room for five tabs of one width, How to play shortened.
      natural={keys.length > 4 && !column}
      label="Rule Helper"
      value={open ? tab : []}
      onChange={press}
      items={keys.map((k) => ({
        key: k,
        label: label(k, keys.length > 4, column, setupDone, time),
        name: k === 'ask' || k === 'howto' ? TITLES[k] : k === 'timer' && time !== null ? `Timer, ${time}` : undefined,
        focusTarget: k === 'setup' || k === 'timer' ? k : undefined,
      }))}
    />
  );

  return (
    <HelperFrame {...frame} peek={!alone} header={header}>
      {visited.size > 0 && (
        <>
          {tab !== 'ask' && note}
          {tab !== 'ask' && tutorial && (
            <div className={`px-4 pt-3 [&_a]:w-full [&_a]:justify-center ${tab === 'timer' ? 'pb-1' : ''}`}>
              <TutorialButton href={tutorial} />
            </div>
          )}
          {keys
            .filter((k) => visited.has(k))
            .map((k) => (
              <div
                key={k}
                data-helper-panel
                hidden={k !== tab}
                ref={(el) => {
                  if (el) panels.current.set(k, el);
                  else panels.current.delete(k);
                }}
                onScroll={(e) => places.current.set(k, e.currentTarget.scrollTop)}
                className={`min-h-0 flex-1 overscroll-contain ${k === 'ask' ? 'flex flex-col [[hidden]]:hidden' : 'overflow-y-auto'} ${k === 'timer' ? '@container-size' : ''}`}
              >
                {tabs[k]}
              </div>
            ))}
        </>
      )}
    </HelperFrame>
  );
}
