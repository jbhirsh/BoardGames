import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import * as Icons from '../components/Icons';

// components/Icons.tsx: each icon's exact markup (its size, paths and strokes), as the app draws it.

const markup = (el: React.ReactElement) => render(el).container.innerHTML;

describe('Icons', () => {
  it('ChevronIcon shut', () => {
    expect(markup(<Icons.ChevronIcon />)).toMatchInlineSnapshot(
      `"<svg class="row-chevron size-4 align-middle [transition:transform_0.22s_cubic-bezier(0.16,1,0.3,1),color_0.15s] text-text3" viewBox="0 0 12 12" fill="none"><path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('ChevronIcon open, turned and blue', () => {
    expect(markup(<Icons.ChevronIcon open />)).toMatchInlineSnapshot(
      `"<svg class="row-chevron size-4 align-middle [transition:transform_0.22s_cubic-bezier(0.16,1,0.3,1),color_0.15s] transform-[rotate(180deg)] text-blue" viewBox="0 0 12 12" fill="none"><path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('YouTubeIcon', () => {
    expect(markup(<Icons.YouTubeIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 24 24"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.75 15.5v-7l6.25 3.5-6.25 3.5z"></path></svg>"`,
    );
  });

  it('SearchIcon', () => {
    expect(markup(<Icons.SearchIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.4"></circle><path d="M10.5 10.5l3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('CheckIcon', () => {
    expect(markup(<Icons.CheckIcon />)).toMatchInlineSnapshot(
      `"<svg viewBox="0 0 9 7" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 3.5l2.5 2.5 4.5-5"></path></svg>"`,
    );
  });

  it('UserIcon', () => {
    expect(markup(<Icons.UserIcon />)).toMatchInlineSnapshot(
      `"<svg width="12" height="12" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="5.5" r="2.5" stroke="currentColor" stroke-width="1.3"></circle><path d="M3 14c0-2.76 2.24-5 5-5s5 2.24 5 5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('GaugeIcon', () => {
    expect(markup(<Icons.GaugeIcon />)).toMatchInlineSnapshot(
      `"<svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="M4.1 11.9a5.5 5.5 0 1 1 7.8 0" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path><path d="M8 8l2.5-2.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('ClockIcon', () => {
    expect(markup(<Icons.ClockIcon />)).toMatchInlineSnapshot(
      `"<svg width="12" height="12" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.3"></circle><path d="M8 5v3.5l2 1.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('GridIcon', () => {
    expect(markup(<Icons.GridIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><rect x="1" y="1" width="6" height="6" rx="1"></rect><rect x="9" y="1" width="6" height="6" rx="1"></rect><rect x="1" y="9" width="6" height="6" rx="1"></rect><rect x="9" y="9" width="6" height="6" rx="1"></rect></svg>"`,
    );
  });

  it('AiRulesIcon at 16px', () => {
    expect(markup(<Icons.AiRulesIcon />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 18 18" fill="currentColor" style="overflow: visible;"><path d="M2 2.5C2 1.6716 2.6716 1 3.5 1H10l4 4v9.5c0 .8284-.6716 1.5-1.5 1.5h-9C2.6716 16 2 15.3284 2 14.5V2.5z"></path><path d="M10 1l4 4h-3c-.5523 0-1-.4477-1-1V1z" fill="currentColor" opacity=".3"></path><rect x="4.5" y="6" width="7" height="1.4" rx=".7" fill="var(--icon-cut, var(--color-surface))"></rect><rect x="4.5" y="8.5" width="7" height="1.4" rx=".7" fill="var(--icon-cut, var(--color-surface))"></rect><rect x="4.5" y="11" width="5" height="1.4" rx=".7" fill="var(--icon-cut, var(--color-surface))"></rect><path d="M12 8l1.5 3.5L17 13l-3.5 1.5L12 18l-1.5-3.5L7 13l3.5-1.5Z" fill="var(--icon-cut, var(--color-surface))" stroke="currentColor" stroke-width="1" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('AiRulesIcon at the size it is given', () => {
    expect(markup(<Icons.AiRulesIcon size={24} />)).toMatchInlineSnapshot(
      `"<svg width="24" height="24" viewBox="0 0 18 18" fill="currentColor" style="overflow: visible;"><path d="M2 2.5C2 1.6716 2.6716 1 3.5 1H10l4 4v9.5c0 .8284-.6716 1.5-1.5 1.5h-9C2.6716 16 2 15.3284 2 14.5V2.5z"></path><path d="M10 1l4 4h-3c-.5523 0-1-.4477-1-1V1z" fill="currentColor" opacity=".3"></path><rect x="4.5" y="6" width="7" height="1.4" rx=".7" fill="var(--icon-cut, var(--color-surface))"></rect><rect x="4.5" y="8.5" width="7" height="1.4" rx=".7" fill="var(--icon-cut, var(--color-surface))"></rect><rect x="4.5" y="11" width="5" height="1.4" rx=".7" fill="var(--icon-cut, var(--color-surface))"></rect><path d="M12 8l1.5 3.5L17 13l-3.5 1.5L12 18l-1.5-3.5L7 13l3.5-1.5Z" fill="var(--icon-cut, var(--color-surface))" stroke="currentColor" stroke-width="1" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('CalculatorIcon', () => {
    expect(markup(<Icons.CalculatorIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="2" y="1" width="12" height="14" rx="1.5" stroke="currentColor" stroke-width="1.3"></rect><rect x="4" y="3" width="8" height="3" rx=".5" fill="currentColor" opacity=".3"></rect><circle cx="5.5" cy="9" r=".9" fill="currentColor"></circle><circle cx="8" cy="9" r=".9" fill="currentColor"></circle><circle cx="10.5" cy="9" r=".9" fill="currentColor"></circle><circle cx="5.5" cy="12" r=".9" fill="currentColor"></circle><circle cx="8" cy="12" r=".9" fill="currentColor"></circle><circle cx="10.5" cy="12" r=".9" fill="currentColor"></circle></svg>"`,
    );
  });

  it('ListIcon', () => {
    expect(markup(<Icons.ListIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M1 4h14M1 8h14M1 12h14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('SetupIcon', () => {
    expect(markup(<Icons.SetupIcon />)).toMatchInlineSnapshot(
      `"<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M3.5 6l1.5 1.5L7 5M3.5 12l1.5 1.5L7 11M3.5 18l1.5 1.5L7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('RosetteIcon', () => {
    expect(markup(<Icons.RosetteIcon />)).toMatchInlineSnapshot(
      `"<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"></circle><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"></path></svg>"`,
    );
  });

  it('CartIcon', () => {
    expect(markup(<Icons.CartIcon />)).toMatchInlineSnapshot(
      `"<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.5 2h2l1.6 8.2a1 1 0 0 0 1 .8h6.4a1 1 0 0 0 1-.8L14.5 5H4.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="6.5" cy="13.5" r="1" fill="currentColor"></circle><circle cx="12" cy="13.5" r="1" fill="currentColor"></circle></svg>"`,
    );
  });

  it('InfoIcon', () => {
    expect(markup(<Icons.InfoIcon />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.3"></circle><path d="M8 7.2v3.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path><circle cx="8" cy="4.9" r=".9" fill="currentColor"></circle></svg>"`,
    );
  });

  it('WarningIcon', () => {
    expect(markup(<Icons.WarningIcon />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M7.1 2.4a1 1 0 0 1 1.8 0l5.6 10.2a1 1 0 0 1-.9 1.4H2.4a1 1 0 0 1-.9-1.4z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"></path><path d="M8 6.2v3.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path><circle cx="8" cy="11.6" r=".9" fill="currentColor"></circle></svg>"`,
    );
  });

  it('ErrorIcon', () => {
    expect(markup(<Icons.ErrorIcon />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.3"></circle><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('SaveOfflineIcon', () => {
    expect(markup(<Icons.SaveOfflineIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.75v8M4.75 6.75L8 10l3.25-3.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"></path><path d="M2 10.5v2.25c0 .83.67 1.5 1.5 1.5h9c.83 0 1.5-.67 1.5-1.5V10.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('SavedIcon', () => {
    expect(markup(<Icons.SavedIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.5l3.25 3.25L13 4.75" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('SavingIcon', () => {
    expect(markup(<Icons.SavingIcon />)).toMatchInlineSnapshot(
      `"<svg class="animate-spin" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.4" opacity=".25"></circle><path d="M8 2a6 6 0 0 1 6 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('PauseIcon', () => {
    expect(markup(<Icons.PauseIcon />)).toMatchInlineSnapshot(
      `"<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1" width="2.4" height="8" rx=".8" fill="currentColor"></rect><rect x="6.1" y="1" width="2.4" height="8" rx=".8" fill="currentColor"></rect></svg>"`,
    );
  });

  it('PlayIcon', () => {
    expect(markup(<Icons.PlayIcon />)).toMatchInlineSnapshot(
      `"<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 1.4v7.2a.6.6 0 0 0 .9.5l5.8-3.6a.6.6 0 0 0 0-1L3.4.9a.6.6 0 0 0-.9.5z" fill="currentColor"></path></svg>"`,
    );
  });

  it('HeartIcon', () => {
    expect(markup(<Icons.HeartIcon />)).toMatchInlineSnapshot(
      `"<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('ShelfIcon', () => {
    expect(markup(<Icons.ShelfIcon />)).toMatchInlineSnapshot(
      `"<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"></rect><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"></rect><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"></rect><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"></rect></svg>"`,
    );
  });

  it('DiceIcon', () => {
    expect(markup(<Icons.DiceIcon />)).toMatchInlineSnapshot(
      `"<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4" stroke="currentColor" stroke-width="2"></rect><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor"></circle><circle cx="12" cy="12" r="1.4" fill="currentColor"></circle><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor"></circle></svg>"`,
    );
  });

  it('PlusIcon', () => {
    expect(markup(<Icons.PlusIcon />)).toMatchInlineSnapshot(
      `"<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" class="flex-none"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('ShareIcon', () => {
    expect(markup(<Icons.ShareIcon />)).toMatchInlineSnapshot(
      `"<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path><path d="M8 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('DoneIcon', () => {
    expect(markup(<Icons.DoneIcon />)).toMatchInlineSnapshot(
      `"<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('GoogleIcon', () => {
    expect(markup(<Icons.GoogleIcon />)).toMatchInlineSnapshot(
      `"<svg class="size-4.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true"><path class="fill-google-red" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path><path class="fill-google-blue" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path><path class="fill-google-yellow" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path><path class="fill-google-green" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path></svg>"`,
    );
  });

  it('KeyIcon', () => {
    expect(markup(<Icons.KeyIcon />)).toMatchInlineSnapshot(
      `"<svg class="size-4 shrink-0" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="11" r="3"></circle><path d="M7.2 8.8 13.5 2.5M11 5l1.75 1.75M12.75 3.25 14 4.5"></path></svg>"`,
    );
  });

  it('PencilIcon', () => {
    expect(markup(<Icons.PencilIcon />)).toMatchInlineSnapshot(
      `"<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10.5 2.5l3 3L5.5 13.5 2 14l.5-3.5 8-8zM9 4l3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('BinIcon', () => {
    expect(markup(<Icons.BinIcon />)).toMatchInlineSnapshot(
      `"<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L12 4M6.75 6.75v4.5M9.25 6.75v4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('GitHubIcon', () => {
    expect(markup(<Icons.GitHubIcon />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.88.87 2.34.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.96 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.08-1.88 3.76-3.66 3.96.29.25.54.74.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0z"></path></svg>"`,
    );
  });

  it('OutArrowIcon', () => {
    expect(markup(<Icons.OutArrowIcon />)).toMatchInlineSnapshot(
      `"<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M4 10l6-6M5 4h5v5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('LaurelIcon', () => {
    expect(markup(<Icons.LaurelIcon />)).toMatchInlineSnapshot(
      `"<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 21c-3-1-5-4-5-8M16 21c3-1 5-4 5-8M8 18c-2-1-3-3-3-5M16 18c2-1 3-3 3-5"></path><path d="M12 6l1.6 3.2 3.4.5-2.5 2.4.6 3.4-3.1-1.6-3.1 1.6.6-3.4L7 9.7l3.4-.5z" fill="currentColor"></path></svg>"`,
    );
    expect(markup(<Icons.LaurelIcon size={18} />)).toMatchInlineSnapshot(
      `"<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 21c-3-1-5-4-5-8M16 21c3-1 5-4 5-8M8 18c-2-1-3-3-3-5M16 18c2-1 3-3 3-5"></path><path d="M12 6l1.6 3.2 3.4.5-2.5 2.4.6 3.4-3.1-1.6-3.1 1.6.6-3.4L7 9.7l3.4-.5z" fill="currentColor"></path></svg>"`,
    );
  });

  it('CalendarIcon', () => {
    expect(markup(<Icons.CalendarIcon />)).toMatchInlineSnapshot(
      `"<svg width="12" height="12" viewBox="0 0 16 16" fill="none"><rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.3"></rect><path d="M2 7h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"></path></svg>"`,
    );
  });

  it('VoteHeartIcon, outlined and filled', () => {
    expect(markup(<Icons.VoteHeartIcon filled={false} />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 14.2S1.8 10.4 1.8 6.1A3.3 3.3 0 0 1 8 4.6a3.3 3.3 0 0 1 6.2 1.5C14.2 10.4 8 14.2 8 14.2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"></path></svg>"`,
    );
    expect(markup(<Icons.VoteHeartIcon filled />)).toMatchInlineSnapshot(
      `"<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 14.2S1.8 10.4 1.8 6.1A3.3 3.3 0 0 1 8 4.6a3.3 3.3 0 0 1 6.2 1.5C14.2 10.4 8 14.2 8 14.2z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"></path></svg>"`,
    );
  });

  it('LockIcon, at its own size and at another', () => {
    expect(markup(<Icons.LockIcon />)).toMatchInlineSnapshot(
      `"<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" class="size-4"><path d="M5 7V5.5a3 3 0 0 1 6 0V7h.5A1.5 1.5 0 0 1 13 8.5v4a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5v-4A1.5 1.5 0 0 1 4.5 7zm1.5 0h3V5.5a1.5 1.5 0 0 0-3 0z"></path></svg>"`,
    );
    expect(markup(<Icons.LockIcon className="size-3.5" />)).toMatchInlineSnapshot(
      `"<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" class="size-3.5"><path d="M5 7V5.5a3 3 0 0 1 6 0V7h.5A1.5 1.5 0 0 1 13 8.5v4a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5v-4A1.5 1.5 0 0 1 4.5 7zm1.5 0h3V5.5a1.5 1.5 0 0 0-3 0z"></path></svg>"`,
    );
  });
});
