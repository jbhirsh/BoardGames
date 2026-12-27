import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { captureMessage } from '../client/sentry';
import { reportArtFailures, reportRulebookFailure } from '../client/loadFailures';

vi.mock('../client/sentry', () => ({ captureMessage: vi.fn() }));

const STORE = 'https://store1.public.blob.vercel-storage.com';

const img = (src: string) => {
  const el = document.createElement('img');
  el.src = src;
  document.body.append(el);
  return el;
};
/** An image's load error: it doesn't bubble, so only a capture listener hears it. */
const fail = (el: Element) => el.dispatchEvent(new Event('error'));

describe('reports of files that stop loading', () => {
  let stop: () => void;
  let online = true;

  beforeEach(() => {
    vi.clearAllMocks();
    online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    stop = reportArtFailures();
  });

  afterEach(() => {
    stop();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('reports box art that fails to load, once for the visit', () => {
    fail(img(`${STORE}/art/azul-aaaaaaaaaaaa.webp`));
    fail(img(`${STORE}/art/catan-bbbbbbbbbbbb.webp`));
    expect(captureMessage).toHaveBeenCalledExactlyOnceWith('Box art failed to load', {
      level: 'warning',
      extra: { path: '/art/azul-aaaaaaaaaaaa.webp' },
      fingerprint: ['box-art'],
    });
  });

  it('ignores other pictures, and failures while offline', () => {
    fail(img('https://cf.geekdo-images.com/thumb.jpg'));
    fail(document.body.appendChild(document.createElement('script')));
    online = false;
    fail(img(`${STORE}/art/azul-aaaaaaaaaaaa.webp`));
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it('reports each rulebook that fails once, saying whether the network answered', () => {
    reportRulebookFailure(`${STORE}/rules/azul.pdf`, true);
    reportRulebookFailure(`${STORE}/rules/azul.pdf`, true);
    expect(captureMessage).toHaveBeenCalledExactlyOnceWith('Rulebook failed to load', {
      level: 'warning',
      tags: { reached: 'true' },
      extra: { path: '/rules/azul.pdf' },
      fingerprint: ['rulebook', '/rules/azul.pdf'],
    });
  });

  it('keeps quiet about a rulebook while offline', () => {
    online = false;
    reportRulebookFailure(`${STORE}/rules/catan.pdf`, false);
    expect(captureMessage).not.toHaveBeenCalled();
  });
});
