import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BoxArtPicker from '../components/BoxArtPicker';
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
});
