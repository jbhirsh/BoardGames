import type { ReactNode } from 'react';
import { AiRulesIcon, CheckIcon } from './Icons';
import TutorialButton from './TutorialButton';
import Segmented from './Segmented';
import { headerButtonClass, headerButtonLiveClass } from './sharedClasses';

export type HelperTab = 'howto' | 'setup' | 'end' | 'campaign';

const TITLES: Record<HelperTab, string> = {
  setup: 'Setup',
  howto: 'How to play',
  end: 'Game end',
  campaign: 'Campaign',
};

/** The header's one button: it opens and closes the Rule Helper card. */
export function RuleHelperToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`${headerButtonClass} ${headerButtonLiveClass}`}
      aria-expanded={open}
      data-focus-target="setup"
      onClick={onClick}
    >
      <AiRulesIcon size={16} />
      {open ? 'Close Rule Helper' : 'Rule Helper'}
    </button>
  );
}

/**
 * The Rule Helper card (#624): Setup, How to play, Game end and the owner's Campaign tabs, those the game has. Ask AI
 * is the floating pill, not a tab.
 */
export default function RuleHelper({
  tabs,
  tab,
  onTab,
  tutorial,
  setupDone,
  note,
}: {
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
  return (
    <section
      aria-label="Rule Helper"
      className="min-w-0 flex-[1_1_22.5rem] overflow-hidden rounded-panel border border-border bg-surface"
    >
      <div className="flex items-center gap-3 border-b border-border bg-bg px-4 py-3">
        <div className="min-w-0 flex-1">
          <Segmented
            fill
            tight={keys.length > 3}
            label="Rule Helper"
            value={tab}
            onChange={onTab}
            items={keys.map((k) => ({
              key: k,
              label:
                k === 'setup' && setupDone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="grid size-4 place-items-center rounded-full bg-ok-tint/20 text-ok-fg [&_svg]:size-2.5 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2"
                    >
                      <CheckIcon />
                    </span>
                    {TITLES[k]}
                  </span>
                ) : (
                  TITLES[k]
                ),
              focusTarget: k === 'setup' ? 'setup' : undefined,
            }))}
          />
        </div>
      </div>
      {note}
      {tutorial && (
        <div className="px-4 pt-3 [&_a]:w-full [&_a]:justify-center">
          <TutorialButton href={tutorial} />
        </div>
      )}
      {tabs[tab]}
    </section>
  );
}
