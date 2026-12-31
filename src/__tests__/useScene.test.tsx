import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useScene } from '../hooks/useScene';

const answer = vi.hoisted(() => ({ pictures: [{ name: 's1', image: 'data:x' }] }));
vi.mock('../client/graphql', () => ({
  query: () => Promise.resolve({ ok: true, data: { campaignPictures: answer.pictures } }),
}));

const script = () => document.head.querySelector<HTMLScriptElement>('script[src^="/campaign/"]');

afterEach(() => {
  delete window.gameRoomScenes;
  document.head.replaceChildren();
});

describe('useScene', () => {
  it('goes without a scene whose script fails, then loads it again', async () => {
    const first = renderHook(() => useScene('dcc'));
    await act(() => Promise.resolve(void script()?.dispatchEvent(new Event('error'))));
    expect(script()).toBeNull();
    expect(first.result.current).toBeNull();

    const make = vi.fn(() => ({ make: vi.fn(), carl: undefined, donut: undefined }));
    window.gameRoomScenes = { dcc: make };
    const second = renderHook(() => useScene('dcc'));
    await act(() => Promise.resolve(void script()?.dispatchEvent(new Event('load'))));
    expect(second.result.current).not.toBeNull();
    expect(make).toHaveBeenCalledWith({ 'img/s1.webp': 'data:x' });
    // Asked for once: the styles and the script stay.
    const third = renderHook(() => useScene('dcc'));
    await act(() => Promise.resolve());
    expect(third.result.current).not.toBeNull();
    expect(document.head.querySelectorAll('link[data-scene]')).toHaveLength(1);
  });

  it('goes without a scene with no pictures', async () => {
    answer.pictures = [];
    window.gameRoomScenes = { hogwarts: vi.fn() };
    const hook = renderHook(() => useScene('hogwarts'));
    script()?.dispatchEvent(new Event('load'));
    await Promise.resolve();
    hook.unmount();
    expect(hook.result.current).toBeNull();
  });
});
