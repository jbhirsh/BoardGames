import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BoxArtPicker from '../components/BoxArtPicker';
import { MOVE_STEP, maxZoom, moved, placement, tidy } from '../utils/boxArtPlacement';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The owner's box art picker (#408): the strip of English editions, the
// square to frame the chosen cover in (by the rule in boxArtPlacement.test.ts),
// what it tells the form, and what it says when there is nothing to pick.

afterEach(cleanup);

const cover = (imageId: number, over: object = {}) => ({
  imageId,
  thumbnail: `https://cf.geekdo-images.com/t/pic${imageId}.jpg`,
  name: `Edition ${imageId}`,
  year: 2000 + imageId,
  main: false,
  ...over,
});
const COVERS = [cover(1, { main: true, year: null, name: 'Skull' }), cover(2), cover(3)];

const found =
  (covers: object[] = COVERS) =>
  () => ({ boxArtCovers: { outcome: 'found', covers } });

function show(handler: Parameters<typeof stubGraphql>[0], bggId: number | null = 92415) {
  const spy = stubGraphql(handler);
  const onChange = vi.fn();
  const view = render(
    <BoxArtPicker bggId={bggId ?? undefined} name="Skull" onChange={onChange} open onClose={vi.fn()} />,
  );
  return { spy, onChange, view };
}

/** Says a cover picture has loaded at this size, as the browser does. */
function loaded(img: HTMLElement, width: number, height: number) {
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true });
  fireEvent.load(img);
}

const slider = () => screen.getByRole('slider', { name: 'Frame the box art for Skull' });
const previewImage = () => slider().querySelector('img')!;
const lastPick = (onChange: ReturnType<typeof vi.fn>) => onChange.mock.calls.at(-1)![0] as unknown;

async function pick(name: string, size: [number, number] = [600, 900]) {
  fireEvent.click(await screen.findByRole('radio', { name }));
  await waitFor(() => expect(slider()).toBeInTheDocument());
  loaded(previewImage(), ...size);
}

describe('BoxArtPicker', () => {
  it('reports no pick until the picture has loaded, so a save never sends a frame the owner could not see', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition 2 (2002)' }));
    await waitFor(() => expect(slider()).toBeInTheDocument());
    expect(lastPick(onChange)).toBeNull();
    loaded(previewImage(), 600, 900);
    expect(lastPick(onChange)).toEqual({ imageId: 2, zoom: 0.5, x: 0.5, y: 0.2 });
  });

  it('renders nothing for a game with no BoardGameGeek entry', () => {
    const { spy, view } = show({}, null);
    expect(view.container).toBeEmptyDOMElement();
    expect(spy).not.toHaveBeenCalled();
  });

  it("lists the game's English editions, the main image labelled, picking none yet", async () => {
    const { spy, onChange } = show({ BoxArtCovers: found() });
    expect(screen.getByRole('status')).toHaveTextContent('Looking up the covers…');
    const group = await screen.findByRole('radiogroup', { name: 'Box art for Skull' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual([
      'Skull, the main image',
      'Edition 2 (2002)',
      'Edition 3 (2003)',
    ]);
    expect(radios.some((r) => (r as HTMLInputElement).checked)).toBe(false);
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(operations(spy)[0]).toMatchObject({ operationName: 'BoxArtCovers', variables: { bggId: 92415 } });
    expect(lastPick(onChange)).toBeNull();
  });

  it('starts a picked cover filling the square, its top kept on a tall one, and tells the form', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    expect(screen.getByRole('radio', { name: 'Edition 2 (2002)' })).toBeChecked();
    expect(lastPick(onChange)).toEqual({ imageId: 2, zoom: 0.5, x: 0.5, y: 0.2 });
    expect(slider()).toHaveAttribute('aria-valuetext', 'Zoom 100% of filling the square; arrow keys move the cover');
    // Filling a 2:3 cover's width: 150% tall, its top 20% of the overflow in.
    expect(previewImage()).toHaveStyle({ width: '100%', height: '150%', top: '-10%' });
  });

  it('zooms with − and +, to a whole cover and to twice fill, and with the keys', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' });
    fireEvent.click(zoomIn);
    expect(lastPick(onChange)).toMatchObject({ zoom: 0.6 });
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    expect(lastPick(onChange)).toMatchObject({ zoom: 0.4 });
    for (let i = 0; i < 4; i++) fireEvent.click(zoomOut);
    expect(lastPick(onChange)).toMatchObject({ zoom: 0 });
    expect(zoomOut).toBeDisabled();
    // The whole cover: nothing to move, so the slider says nothing of arrow keys.
    expect(slider().getAttribute('aria-valuetext')).not.toMatch(/arrow keys/);
    fireEvent.keyDown(slider(), { key: '+' });
    expect(lastPick(onChange)).toMatchObject({ zoom: 0.1 });
    fireEvent.keyDown(slider(), { key: '-' });
    fireEvent.keyDown(slider(), { key: '-' });
    expect(lastPick(onChange)).toMatchObject({ zoom: 0 });
    for (let i = 0; i < 12; i++) fireEvent.keyDown(slider(), { key: '=' });
    expect(lastPick(onChange)).toMatchObject({ zoom: 1 });
    expect(zoomIn).toBeDisabled();
  });

  it('stops a nearly square cover at filling the square', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [800, 810]);
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    fireEvent.keyDown(slider(), { key: '+' });
    expect(lastPick(onChange)).toMatchObject({ zoom: 0.5 });
  });

  it('moves the cover with the arrow keys along the side it overflows, within bounds', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    fireEvent.keyDown(slider(), { key: 'ArrowDown' });
    const down = lastPick(onChange) as { x: number; y: number };
    // Down moves the cover down: more of its top shows, so y falls.
    expect(down.y).toBeLessThan(0.2);
    expect(down.x).toBe(0.5);
    for (let i = 0; i < 20; i++) fireEvent.keyDown(slider(), { key: 'ArrowUp' });
    expect(lastPick(onChange)).toMatchObject({ y: 1 });
    // The width is filled already: left and right do nothing.
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(lastPick(onChange)).toMatchObject({ x: 0.5, y: 1 });
  });

  it('moves the cover with a drag', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    const box = slider();
    box.getBoundingClientRect = () => ({
      width: 100,
      height: 100,
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const send = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientX: number, clientY: number) => {
      const event = createEvent[type](box, { pointerId: 1 });
      Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: clientY } });
      fireEvent(box, event);
    };
    send('pointerDown', 50, 50);
    send('pointerMove', 50, 20);
    // Dragged up 30% of the square: the cover moves up, showing more of its bottom.
    const up = lastPick(onChange) as { y: number };
    expect(up.y).toBeGreaterThan(0.2);
    send('pointerUp', 50, 20);
    send('pointerMove', 50, 90);
    expect(lastPick(onChange)).toEqual(up);
  });

  it('clears the pick, so the form sends none', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 3 (2003)');
    expect(lastPick(onChange)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear pick' }));
    expect(lastPick(onChange)).toBeNull();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('says there is nothing to pick from, and leaves the game its main image', async () => {
    const { onChange } = show({ BoxArtCovers: () => ({ boxArtCovers: { outcome: 'none', covers: [] } }) });
    expect(
      await screen.findByText(/No English covers on BoardGameGeek, so Skull keeps its main image/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(lastPick(onChange)).toBeNull();
  });

  it.each([
    ['BoardGameGeek not answering', { BoxArtCovers: () => ({ boxArtCovers: { outcome: 'unavailable', covers: [] } }) }],
    ['a refused request', { BoxArtCovers: () => gqlError('owner sign-in required', 'FORBIDDEN', 403) }],
  ])('says so and tries again on request after %s', async (_what, failing) => {
    const spy = stubGraphql(failing);
    render(<BoxArtPicker bggId={92415} name="Skull" onChange={vi.fn()} open onClose={vi.fn()} />);
    expect(await screen.findByText(/^BoardGameGeek didn’t answer\.$/)).toBeInTheDocument();
    stubGraphql({ BoxArtCovers: found() });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('radio', { name: 'Edition 2 (2002)' })).toBeInTheDocument();
    expect(spy).toBeDefined();
  });

  it("starts over for another game's entry: new covers, no pick", async () => {
    const spy = stubGraphql({
      BoxArtCovers: ({ bggId }) => found(bggId === 1 ? COVERS : [cover(9, { name: 'Other' })])(),
    });
    const onChange = vi.fn();
    const { rerender } = render(<BoxArtPicker bggId={1} name="Skull" onChange={onChange} open onClose={vi.fn()} />);
    await pick('Edition 2 (2002)');
    expect(lastPick(onChange)).not.toBeNull();
    rerender(<BoxArtPicker bggId={2} name="Other" onChange={onChange} open onClose={vi.fn()} />);
    expect(await screen.findByRole('radio', { name: 'Other (2009)' })).not.toBeChecked();
    expect(lastPick(onChange)).toBeNull();
    expect(operations(spy).map((o) => o.variables)).toEqual([{ bggId: 1 }, { bggId: 2 }]);
  });

  const rect = (box: HTMLElement) => {
    box.getBoundingClientRect = () => ({
      width: 100,
      height: 100,
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  };
  const send = (
    box: HTMLElement,
    type: 'pointerDown' | 'pointerMove' | 'pointerUp',
    clientX: number,
    clientY: number,
  ) => {
    const event = createEvent[type](box, { pointerId: 1 });
    Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: clientY } });
    fireEvent(box, event);
  };

  it('keeps the top of a cover more than 15% taller than wide, and centres any other', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [20, 23]);
    expect(lastPick(onChange)).toMatchObject({ y: 0.5 });
    await pick('Edition 3 (2003)', [800, 810]);
    expect(lastPick(onChange)).toMatchObject({ y: 0.5 });
    await pick('Edition 2 (2002)', [20, 24]);
    expect(lastPick(onChange)).toMatchObject({ y: 0.2 });
  });

  it('before the picture has loaded shows the fill zoom, hides the frame and offers no arrow keys', async () => {
    show({ BoxArtCovers: found() });
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition 2 (2002)' }));
    await waitFor(() => expect(slider()).toBeInTheDocument());
    expect(slider()).toHaveAttribute('aria-valuenow', '50');
    expect(slider()).toHaveAttribute('aria-valuemin', '0');
    expect(slider()).toHaveAttribute('aria-valuemax', '100');
    expect(slider()).toHaveAttribute('aria-valuetext', 'Zoom 100% of filling the square');
    expect(previewImage()).toHaveStyle({ visibility: 'hidden' });
    expect(previewImage()).toHaveAttribute('draggable', 'false');
    loaded(previewImage(), 600, 900);
    expect(previewImage()).not.toHaveStyle({ visibility: 'hidden' });
    expect(slider()).toHaveAttribute('aria-valuemax', String(Math.round(maxZoom(600, 900) * 100)));
  });

  it('says the zoom as a share of filling the square, and caps a nearly square cover at fill', async () => {
    show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(slider()).toHaveAttribute('aria-valuetext', 'Zoom 120% of filling the square; arrow keys move the cover');
    expect(slider()).toHaveAttribute('aria-valuenow', '60');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(slider()).toHaveAttribute('aria-valuetext', 'Zoom 93% of filling the square; arrow keys move the cover');
    cleanup();
    show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [800, 810]);
    expect(slider()).toHaveAttribute('aria-valuemax', '50');
  });

  it('says the zoom of a wide cover as a share of filling the square', async () => {
    show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [900, 600]);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(slider()).toHaveAttribute('aria-valuetext', 'Zoom 120% of filling the square; arrow keys move the cover');
  });

  it('sizes the preview from where the framing puts the cover, on every side', async () => {
    show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [900, 600]);
    const frame = placement(900, 600, { zoom: 0.5, x: 0.5, y: 0.5 }, 1);
    expect(previewImage()).toHaveStyle({
      width: `${frame.width * 100}%`,
      height: `${frame.height * 100}%`,
      left: `${frame.left * 100}%`,
      top: `${frame.top * 100}%`,
    });
    expect(frame.left).not.toBe(0);
  });

  it('moves a wide cover sideways with the arrows, each key its own way', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [900, 600]);
    const start = { zoom: 0.5, x: 0.5, y: 0.5 };
    fireEvent.keyDown(slider(), { key: 'ArrowLeft' });
    expect(lastPick(onChange)).toEqual({ imageId: 2, ...tidy(moved(900, 600, start, -MOVE_STEP, 0)) });
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    expect(lastPick(onChange)).toEqual({ imageId: 2, ...tidy(moved(900, 600, start, MOVE_STEP, 0)) });
  });

  it('answers only the zoom and move keys, and takes those from the page', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    const before = lastPick(onChange);
    const press = (key: string) => {
      const event = createEvent.keyDown(slider(), { key });
      fireEvent(slider(), event);
      return event.defaultPrevented;
    };
    expect(press('a')).toBe(false);
    expect(press('Enter')).toBe(false);
    expect(lastPick(onChange)).toEqual(before);
    for (const key of ['+', '=', '-', '_', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(press(key)).toBe(true);
    }
    expect(press('_')).toBe(true);
    expect(lastPick(onChange)).toMatchObject({ zoom: 0.4 });
  });

  it('drags a tall cover by the distance dragged as a share of the square', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    rect(slider());
    send(slider(), 'pointerDown', 50, 50);
    send(slider(), 'pointerMove', 50, 20);
    expect(lastPick(onChange)).toEqual({
      imageId: 2,
      ...tidy(moved(600, 900, { zoom: 0.5, x: 0.5, y: 0.2 }, 0, -0.3)),
    });
  });

  it('drags a wide cover sideways by the distance dragged', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)', [900, 600]);
    rect(slider());
    send(slider(), 'pointerDown', 50, 50);
    send(slider(), 'pointerMove', 30, 50);
    expect(lastPick(onChange)).toEqual({
      imageId: 2,
      ...tidy(moved(900, 600, { zoom: 0.5, x: 0.5, y: 0.5 }, -0.2, 0)),
    });
  });

  it('ignores a press before the picture has loaded, and a drag in a box with no width', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition 2 (2002)' }));
    await waitFor(() => expect(slider()).toBeInTheDocument());
    rect(slider());
    send(slider(), 'pointerDown', 50, 50);
    loaded(previewImage(), 600, 900);
    const start = lastPick(onChange);
    send(slider(), 'pointerMove', 50, 20);
    expect(lastPick(onChange)).toEqual(start);
    slider().getBoundingClientRect = () => ({ width: 0 }) as DOMRect;
    send(slider(), 'pointerDown', 50, 50);
    send(slider(), 'pointerMove', 50, 20);
    expect(lastPick(onChange)).toEqual(start);
  });

  it('ignores a picture that loads with no size', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition 2 (2002)' }));
    await waitFor(() => expect(slider()).toBeInTheDocument());
    loaded(previewImage(), 0, 900);
    expect(lastPick(onChange)).toBeNull();
    loaded(previewImage(), 600, 0);
    expect(lastPick(onChange)).toBeNull();
    expect(previewImage()).toHaveStyle({ visibility: 'hidden' });
  });

  it('keeps the framing when the sheet is closed and opened again', async () => {
    const stub = stubGraphql({ BoxArtCovers: found() });
    const onChange = vi.fn();
    const props = { bggId: 92415, name: 'Skull', onChange, onClose: vi.fn() };
    const { rerender } = render(<BoxArtPicker {...props} open />);
    await pick('Edition 2 (2002)');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    rerender(<BoxArtPicker {...props} open={false} />);
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    rerender(<BoxArtPicker {...props} open />);
    loaded(previewImage(), 600, 900);
    expect(lastPick(onChange)).toMatchObject({ imageId: 2, zoom: 0.6 });
    expect(stub).toBeDefined();
  });

  it('reports no pick for a new cover until its own picture has loaded', async () => {
    const { onChange } = show({ BoxArtCovers: found() });
    await pick('Edition 2 (2002)');
    expect(lastPick(onChange)).not.toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Edition 3 (2003)' }));
    await waitFor(() => expect(previewImage()).toHaveAttribute('src', expect.stringContaining('pic3')));
    expect(lastPick(onChange)).toBeNull();
    loaded(previewImage(), 600, 900);
    expect(lastPick(onChange)).toMatchObject({ imageId: 3 });
  });

  it('tells the form the picked cover to show, and none once cleared, to whichever handlers it has now', async () => {
    stubGraphql({ BoxArtCovers: found() });
    const first = vi.fn();
    const second = vi.fn();
    const base = { bggId: 92415, name: 'Skull', onChange: vi.fn(), open: true, onClose: vi.fn() };
    const { rerender } = render(<BoxArtPicker {...base} onCover={first} />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Edition 2 (2002)' }));
    expect(first).toHaveBeenLastCalledWith('https://cf.geekdo-images.com/t/pic2.jpg');
    const newer = vi.fn();
    rerender(<BoxArtPicker {...base} onChange={newer} onCover={second} />);
    await waitFor(() => expect(slider()).toBeInTheDocument());
    loaded(previewImage(), 600, 900);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(newer).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 0.6 }));
    expect(base.onChange).not.toHaveBeenCalledWith(expect.objectContaining({ zoom: 0.6 }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear pick' }));
    expect(second).toHaveBeenLastCalledWith(null);
    expect(first).toHaveBeenCalledTimes(2);
  });

  it('shows the loading strip alone while it looks, the covers alone once found, and drops its request on leaving', async () => {
    let signal: AbortSignal | undefined;
    stubGraphql({
      BoxArtCovers: (_v, init) => {
        signal = init?.signal ?? undefined;
        return found()();
      },
    });
    const { unmount, container } = render(
      <BoxArtPicker bggId={92415} name="Skull" onChange={vi.fn()} open onClose={vi.fn()} />,
    );
    expect(container.ownerDocument.querySelectorAll('.animate-pulse')).toHaveLength(6);
    await screen.findByRole('radiogroup');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(container.ownerDocument.querySelectorAll('.animate-pulse')).toHaveLength(0);
    expect(screen.queryByText(/No English covers/)).not.toBeInTheDocument();
    expect(screen.queryByText(/didn’t answer/)).not.toBeInTheDocument();
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it('marks only the main image, and draws each mark', async () => {
    show({ BoxArtCovers: found() });
    await screen.findByRole('radiogroup');
    const marks = screen.getAllByTitle("The game's main image");
    expect(marks).toHaveLength(1);
    expect(marks[0].querySelector('svg')).not.toBeNull();
    expect(marks[0].closest('label')).toContainElement(screen.getByRole('radio', { name: 'Skull, the main image' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Edition 2 (2002)' }));
    await waitFor(() => expect(slider()).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Clear pick' }).querySelector('svg')).not.toBeNull();
    expect(slider().parentElement!.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
  });

  it('leaves the live regions to the form for a missing or unanswered cover list', async () => {
    show({ BoxArtCovers: () => ({ boxArtCovers: { outcome: 'none', covers: [] } }) });
    await screen.findByText(/No English covers/);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    cleanup();
    show({ BoxArtCovers: () => ({ boxArtCovers: { outcome: 'unavailable', covers: [] } }) });
    await screen.findByText(/didn’t answer/);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the strip again while it tries once more, however often it is asked', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    stubGraphql({
      BoxArtCovers: async () => {
        calls += 1;
        if (calls < 3) return { boxArtCovers: { outcome: 'unavailable', covers: [] } };
        await gate;
        return found()();
      },
    });
    render(<BoxArtPicker bggId={92415} name="Skull" onChange={vi.fn()} open onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status')).toHaveTextContent('Looking up the covers…');
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls).toBe(3));
    expect(screen.getByRole('status')).toHaveTextContent('Looking up the covers…');
    expect(screen.queryByText(/didn’t answer/)).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole('radio', { name: 'Edition 2 (2002)' })).toBeInTheDocument();
  });
});
