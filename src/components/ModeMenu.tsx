// Campaign or Arcade, as one small button on the dungeon picker's title row, which opens the two.
import { useEffect, useRef, useState } from 'react';
import { tapTargetClass } from './sharedClasses';
import type { Mode } from '../utils/campaignPicker';
import { present } from '../../shared/must.ts';

const MODES: ReadonlyArray<{ key: Mode; label: string; says: string }> = [
  { key: 'campaign', label: 'Campaign', says: 'Keeps the floors you’ve won' },
  { key: 'arcade', label: 'Arcade', says: 'A one-off, nothing kept' },
];

export default function ModeMenu({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // A tap anywhere else puts it away.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!present(box.current).contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <div
      ref={box}
      role="presentation"
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        // The menu closes, not the sheet it is on.
        e.stopPropagation();
        setOpen(false);
      }}
    >
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        className={`flex h-7 cursor-pointer items-center gap-1 rounded-full bg-bg2 px-2.5 text-[12px] font-semibold text-text focus-visible:outline-2 focus-visible:outline-blue ${tapTargetClass}`}
        onClick={() => setOpen((was) => !was)}
      >
        {MODES.find((m) => m.key === mode)?.label}
        <svg viewBox="0 0 10 10" fill="none" aria-hidden="true" className="size-2.5">
          <path
            d="M2 3.5l3 3 3-3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div
          role="group"
          aria-label="Mode"
          className="absolute top-full right-0 z-10 mt-1.5 w-57.5 rounded-control border border-border bg-surface p-1 shadow-(--shadow-lg)"
        >
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={mode === m.key}
              className={`block min-h-11 w-full cursor-pointer rounded-control px-2.5 py-1.5 text-left text-[14px] text-text focus-visible:outline-2 focus-visible:outline-blue ${mode === m.key ? 'bg-bg2' : ''}`}
              onClick={() => {
                onChange(m.key);
                setOpen(false);
              }}
            >
              <b className="block font-semibold">{m.label}</b>
              <span className="block text-[12px] text-text2">{m.says}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
