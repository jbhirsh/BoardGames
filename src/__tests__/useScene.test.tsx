import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHeroFaces, useScene } from '../hooks/useScene';

const answer = vi.hoisted(() => ({ pictures: [{ name: 's1', image: 'data:x' }], asked: [] as string[] }));
vi.mock('../client/graphql', () => ({
  query: (_: unknown, { scene }: { scene: string }) => {
    answer.asked.push(scene);
    return Promise.resolve({ ok: true, data: { campaignPictures: answer.pictures } });
  },
}));

const script = () => document.head.querySelector<HTMLScriptElement>('script[src^="/campaign/"]');

afterEach(() => {
  delete window.gameRoomScenes;
  delete window.gameRoomHeroes;
  document.head.replaceChildren();
});

describe('useScene', () => {
  it('goes without a scene whose script fails, then loads it again', async () => {
    const first = renderHook(() => useScene('dcc'));
    await act(() => Promise.resolve(void script()?.dispatchEvent(new Event('error'))));
    expect(script()).toBeNull();
    expect(first.result.current).toBeNull();

    const make = vi.fn(() => ({ make: vi.fn(), faces: { carl: {}, donut: {} } }));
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
    // And the pictures, once.
    // The dungeon's pictures are the new drawing's.
    expect(answer.asked).toEqual(['delve']);
  });

  it('goes without a scene with no pictures', async () => {
    answer.pictures = [];
    window.gameRoomScenes = { hogwarts: vi.fn() };
    answer.asked = [];
    const hook = renderHook(() => useScene('hogwarts'));
    script()?.dispatchEvent(new Event('load'));
    await Promise.resolve();
    hook.unmount();
    expect(hook.result.current).toBeNull();
    // The castle's pictures are the new cast's.
    expect(answer.asked).toEqual(['cast']);
  });
});

describe('useHeroFaces', () => {
  it('gives the faces once their script has run', async () => {
    const hook = renderHook(() => useHeroFaces());
    expect(hook.result.current).toBeNull();
    const faces = { harry: 'a', ron: 'b', hermione: 'c', neville: 'd' };
    window.gameRoomHeroes = faces;
    await act(() => Promise.resolve(void script()?.dispatchEvent(new Event('load'))));
    expect(script()?.getAttribute('src')).toBe('/campaign/heroes.js');
    expect(hook.result.current).toBe(faces);
    // Already there for the next picker.
    expect(renderHook(() => useHeroFaces()).result.current).toBe(faces);
  });
});
