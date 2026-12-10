import { describe, expect, it, vi } from 'vitest';
import { onBackgroundTap } from '../utils/backgroundTap';

function tree() {
  const root = document.createElement('div');
  root.innerHTML = '<p id="text">text</p><button id="b"><span id="in">x</span></button><a id="a" href="/x">l</a>';
  return root;
}

describe('onBackgroundTap', () => {
  it('opens on text and ignores a control or what is inside one', () => {
    const open = vi.fn();
    const tap = onBackgroundTap(open);
    const root = tree();
    const at = (id: string) => ({ target: root.querySelector(`#${id}`)!, currentTarget: root });
    tap(at('text'));
    expect(open).toHaveBeenCalledTimes(1);
    tap(at('b'));
    tap(at('in'));
    tap(at('a'));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('ignores a tap that began outside the row (a portaled pop-up)', () => {
    const open = vi.fn();
    onBackgroundTap(open)({ target: document.createElement('div'), currentTarget: tree() });
    expect(open).not.toHaveBeenCalled();
  });
});
