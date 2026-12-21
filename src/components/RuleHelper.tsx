import type { ReactNode } from 'react';
import { AiRulesIcon } from './Icons';
import TutorialButton from './TutorialButton';
import Segmented from './Segmented';
import { headerButtonClass, headerButtonLiveClass } from './sharedClasses';

export type HelperTab = 'howto' | 'setup' | 'end';

const TITLES: Record<HelperTab, string> = { howto: 'How to play', setup: 'Setup', end: 'Game end' };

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
 * The Rule Helper card (#624): How to play, Setup and Game end as tabs of one
 * card (a game has the tabs it has cards for). Asking the AI is the page's floating pill, not a tab.
 */
export default function RuleHelper({
  tabs,
  tab,
  onTab,
  tutorial,
}: {
  /** The tabs the game has, each with its content. */
  tabs: Partial<Record<HelperTab, ReactNode>>;
  tab: HelperTab;
  onTab: (tab: HelperTab) => void;
  /** The game's tutorial video when it has no How to play tab to hold it: a button under the tabs. */
  tutorial?: string;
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
            label="Rule Helper"
            value={tab}
            onChange={onTab}
            items={keys.map((k) => ({ key: k, label: TITLES[k], focusTarget: k === 'setup' ? 'setup' : undefined }))}
          />
        </div>
      </div>
      {tutorial && (
        <div className="px-4 pt-3 [&_a]:w-full [&_a]:justify-center">
          <TutorialButton href={tutorial} />
        </div>
      )}
      {tabs[tab]}
    </section>
  );
}
