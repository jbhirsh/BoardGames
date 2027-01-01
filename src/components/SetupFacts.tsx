import { useId, type ReactNode } from 'react';
import type { SetupCardJson, SetupFact } from '../data/gameCards';
import { longerTurn, shorterTurn, type Facts } from '../utils/cardEdit';
import { Chip, MoreEvidence, noteClass, Quote } from './CardEvidence';
import { fieldClass } from './formClasses';
import LongNotes from './LongNotes';
import { Field } from './LineEditor';
import Segmented from './Segmented';
import Stepper from './Stepper';
import Switch from './Switch';
import Clearable from './Clearable';

const rowClass =
  'flex min-h-12 flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2 text-[14px] leading-5 text-text';
const blockClass = 'flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-3 text-[14px] leading-5';

function Row({ label, id, children }: { label: string; id?: string; children: ReactNode }) {
  return (
    <div className={rowClass}>
      <span id={id}>{label}</span>
      {children}
    </div>
  );
}

const value = (words: string) => <span className="text-right text-text2">{words}</span>;

/** A sentence about who starts, with the rulebook's words and page where it has them. */
function Sentence({ label, fact, notes }: { label?: string; fact: SetupFact; notes: readonly string[] }) {
  const source = fact.sources[0];
  return (
    <div className={`${blockClass} text-text`}>
      <span className="min-w-0 flex-1">
        {label && <span className="block">{label}</span>}
        <span className="block text-text2">{fact.text}</span>
        <LongNotes notes={notes} />
        {source && <Quote quote={source.quote} line={fact.text} />}
      </span>
      {source && <Chip page={source.page} endPage={source.endPage} />}
      <MoreEvidence sources={fact.sources} line={fact.text} />
    </div>
  );
}

const headClass = 'border-t border-border bg-bg2 px-4 py-2 text-[12px] leading-4 font-semibold text-text2';

/** A setup card's facts about who starts and the timer, under its steps: read only, as visitors' pages use them. */
export function SetupFactsView({
  card,
  notesOf,
}: {
  card: SetupCardJson;
  notesOf: (line: string) => readonly string[];
}) {
  const onOff = (on: boolean | undefined) => value(on ? 'On' : 'Off');
  return (
    <section aria-label="Start and timer">
      <p className={headClass}>Start and timer</p>
      <Row label="Who starts">{value(card.starter ? 'Rules say' : card.nobodyStarts ? 'Nobody' : 'Pick a player')}</Row>
      {card.starter && <Sentence fact={card.starter} notes={notesOf('starter')} />}
      <Row label="Teams in Pick a player">{onOff(card.teams)}</Row>
      <Row label="Two-team timer">{onOff(card.teamTimer)}</Row>
      <Row label="Turn length">{value(card.turnSeconds === undefined ? 'None' : `${card.turnSeconds} s`)}</Row>
      {card.teamNames && <Row label="Team names">{value(card.teamNames.join(', '))}</Row>}
      {card.startingTeam && <Sentence label="Starting team" fact={card.startingTeam} notes={notesOf('startingTeam')} />}
    </section>
  );
}

/** The same facts in the sheet's edit mode. */
export function SetupFactsEditor({
  facts,
  card,
  onChange,
}: {
  facts: Facts;
  /** The stored card: its sentences' pages, and whether the game has no first player, which leaves nothing to choose. */
  card: SetupCardJson;
  onChange: (facts: Facts) => void;
}) {
  const id = useId();
  const patch = (next: Partial<Facts>) => onChange({ ...facts, ...next });
  const sentence = (label: string, text: string, set: (text: string) => void) => (
    <div className="basis-full">
      <Field plain label={label} value={text} onChange={set} />
    </div>
  );
  const page = (fact: SetupFact | undefined) => {
    const source = fact?.sources[0];
    return source && <Chip page={source.page} endPage={source.endPage} />;
  };
  const { turnSeconds } = facts;
  return (
    <section aria-label="Start and timer">
      <p className={headClass}>Start and timer</p>
      <Row label="Who starts">
        {card.nobodyStarts ? (
          value('Nobody')
        ) : (
          <Segmented
            label="Who starts"
            value={facts.rulesStart ? 'rules' : 'pick'}
            onChange={(v) => patch({ rulesStart: v === 'rules' })}
            items={[
              { key: 'pick', label: 'Pick' },
              { key: 'rules', label: 'Rules say' },
            ]}
          />
        )}
      </Row>
      {facts.rulesStart && (
        <div className={blockClass}>
          {sentence('What the rules say about who starts', facts.starter, (starter) => patch({ starter }))}
          {page(card.starter)}
        </div>
      )}
      <Row label="Teams in Pick a player" id={`${id}-teams`}>
        <Switch checked={facts.teams} labelledBy={`${id}-teams`} onChange={(teams) => patch({ teams })} />
      </Row>
      <Row label="Two-team timer" id={`${id}-timer`}>
        <Switch checked={facts.teamTimer} labelledBy={`${id}-timer`} onChange={(teamTimer) => patch({ teamTimer })} />
      </Row>
      <Row label="Turn length">
        <Stepper
          value={turnSeconds === null ? 'None' : `${turnSeconds} s`}
          label="seconds"
          onLess={turnSeconds === null ? undefined : () => patch({ turnSeconds: shorterTurn(turnSeconds) })}
          onMore={
            turnSeconds === longerTurn(turnSeconds) ? undefined : () => patch({ turnSeconds: longerTurn(turnSeconds) })
          }
        />
      </Row>
      {facts.teamTimer && (
        <>
          <Row label="Team names">
            <span className="flex min-w-58 flex-1 justify-end gap-2">
              {(['First team', 'Second team'] as const).map((label, i) => (
                // The label gives the 32px field a 44px tap area.
                <Clearable
                  key={label}
                  className="-my-1.5 max-w-28 flex-1"
                  value={facts.names[i] ?? ''}
                  onClear={() => patch({ names: i ? [facts.names[0], ''] : ['', facts.names[1]] })}
                >
                  <label className="py-1.5">
                    <input
                      aria-label={label}
                      className={`${fieldClass} h-8 w-full`}
                      maxLength={80}
                      value={facts.names[i]}
                      onChange={(e) =>
                        patch({ names: i ? [facts.names[0], e.target.value] : [e.target.value, facts.names[1]] })
                      }
                    />
                  </label>
                </Clearable>
              ))}
            </span>
          </Row>
          <div className={blockClass}>
            <span className="min-w-0 flex-1 text-text">Starting team</span>
            {page(card.startingTeam)}
            {sentence('Starting team', facts.startingTeam, (startingTeam) => patch({ startingTeam }))}
            <span className={noteClass}>The first team name is the one that starts.</span>
          </div>
        </>
      )}
    </section>
  );
}
