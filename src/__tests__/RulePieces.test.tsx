import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import LineText from '../components/LineText';
import RulePieces from '../components/RulePieces';
import { stubGraphql } from './helpers/graphqlFetch';

const ART = 'data:image/webp;base64,UklGRAAAAABXRUJQ';
const DARK = `${ART}AA`;
const answer = (missing?: string) => ({
  RulePictures: ({ names }: Record<string, unknown>) => ({
    rulePictures: (names as string[]).filter((n) => n !== missing).map((name) => ({ name, image: ART, dark: DARK })),
  }),
});
const show = (slug: string, text: string, props: { part?: string; shown?: boolean } = {}) =>
  render(
    <RulePieces slug={slug} part={props.part} shown={props.shown}>
      <p>
        <LineText text={text} />
      </p>
    </RulePieces>,
  );
const words = () => screen.queryAllByRole('button').map((b) => b.textContent);

// A game's pictures are kept for the visit once they load. So a test of ones that don't has a game of its own.
describe("a game's pieces in its rules", () => {
  it('are only words when the pictures cannot be loaded', async () => {
    const asked = stubGraphql({});
    const { container } = show('uno', 'Play a Reverse.');
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    await new Promise((done) => setTimeout(done));
    expect(words()).toEqual([]);
    expect(container).toHaveTextContent('Play a Reverse.');
  });

  it('are only words, and ask for nothing, in a game that has none', () => {
    const asked = stubGraphql(answer());
    show('chess', 'Move the robber.');
    expect(words()).toEqual([]);
    expect(asked).not.toHaveBeenCalled();
  });

  it("stay the owner's words where text only looks like a mark", async () => {
    const { container } = render(<LineText text="A {piece 1: robber}." />);
    expect(container).toHaveTextContent('A robber.');
    stubGraphql(answer());
    show('exploding-kittens', 'A {piece 99: robber} and a Nope.');
    await waitFor(() => expect(words()).toEqual(['Nope']));
  });

  it('open their picture on a tap, named by the rule, and close on the next', async () => {
    stubGraphql(answer());
    const { container } = show('catan', 'Move the robber to any hex but the desert.');
    const robber = await screen.findByRole('button', { name: 'robber, show its picture' });
    expect(container).toHaveTextContent('Move the robber to any hex but the desert.');
    expect(words()).toEqual(['robber', 'desert']);
    expect(robber).toHaveClass('underline', 'decoration-dotted');
    fireEvent.click(robber);
    const panel = screen.getByRole('dialog', { name: 'robber' });
    expect(within(panel).getByText('Robber')).toHaveClass('text-[14px]', 'font-semibold');
    // The panel's name says it already.
    expect(within(panel).getByText('Robber').parentElement).toHaveAttribute('aria-hidden', 'true');
    const picture = panel.querySelector('img')!;
    expect(picture).toHaveClass('block');
    expect(picture).toHaveAttribute('src', ART);
    expect(Number(picture.getAttribute('height'))).toBeGreaterThan(80);
    expect(panel.querySelector('source')).toHaveAttribute('srcset', DARK);
    fireEvent.click(panel.previousElementSibling!);
    expect(screen.queryByRole('dialog', { name: 'robber' })).not.toBeInTheDocument();
  });

  it('are kept for the visit, and marked in each cell of a list once', async () => {
    stubGraphql(answer());
    const list = 'Build:\n- Road: 1 brick\n- City: beside a road';
    const { unmount } = show('catan', list);
    await waitFor(() => expect(words()).toEqual(['Road', 'brick', 'City']));
    unmount();
    const asked = stubGraphql(answer());
    show('catan', list);
    expect(words()).toEqual(['Road', 'brick', 'City']);
    expect(asked).not.toHaveBeenCalled();
  });

  it("say the rule's own word under one picture", async () => {
    stubGraphql(answer());
    show('catan', 'Place 2 settlements.');
    fireEvent.click(await screen.findByRole('button', { name: /^settlements/ }));
    expect(screen.getByText('Settlements')).toBeInTheDocument();
  });

  it('show all of a set, each with its name', async () => {
    stubGraphql(answer());
    show('catan', 'Sort the resource cards by type.');
    fireEvent.click(await screen.findByRole('button', { name: /^resource cards/ }));
    const panel = screen.getByRole('dialog', { name: 'resource cards' });
    expect(['Wood', 'Brick', 'Wool', 'Wheat', 'Ore'].map((n) => within(panel).getByText(n).className)).toEqual(
      Array(5).fill(expect.stringContaining('text-[12px]')),
    );
    expect(within(panel).getByText('Ore').parentElement).not.toHaveAttribute('aria-hidden');
    // A set too long for the panel goes on in a second row.
    expect(within(panel).getByText('Ore').parentElement).toHaveClass('flex-wrap');
    const pictures = [...panel.querySelectorAll('img')];
    expect(pictures).toHaveLength(5);
    expect(pictures.every((p) => Number(p.getAttribute('height')) < 45)).toBe(true);
  });

  it('stand in the words for the owner checking a card, with nothing to tap', async () => {
    stubGraphql(answer());
    const { container } = show('catan', 'Move the robber.', { shown: true });
    await waitFor(() => expect(container.querySelector('img')).not.toBeNull());
    expect(words()).toEqual([]);
    expect(container).toHaveTextContent('Move the robber.');
    const picture = container.querySelector('img')!;
    expect(picture.closest('picture')!.nextSibling).toHaveTextContent('robber');
    expect(Number(picture.getAttribute('height'))).toBeLessThan(25);
  });

  it("use a part's own words, or its game's where it has none", async () => {
    stubGraphql(answer());
    const { unmount } = show('catan', 'Move the barbarian ship and a road.', { part: 'cities-and-knights' });
    await waitFor(() => expect(words()).toEqual(['barbarian ship', 'road']));
    unmount();
    show('catan', 'Move the barbarian ship and a road.', { part: 'another' });
    await waitFor(() => expect(words()).toEqual(['road']));
  });

  it('stay words where one picture is missing, and are read as nothing else', async () => {
    stubGraphql(answer('7-wonders/ore'));
    show('7-wonders', 'Pay the raw materials. Take a coin.');
    await waitFor(() => expect(words()).toEqual(['coin']));
  });

  it('change with the game', async () => {
    stubGraphql(answer());
    const rules = (slug: string) => (
      <RulePieces slug={slug} part={undefined}>
        <LineText text="Move the robber or a pawn." />
      </RulePieces>
    );
    const { rerender } = render(rules('catan'));
    await waitFor(() => expect(words()).toEqual(['robber']));
    rerender(rules('pandemic'));
    await waitFor(() => expect(words()).toEqual(['pawn']));
  });

  it("name a set's colors without the piece's own word", async () => {
    stubGraphql(answer());
    show('azul', 'Put the 100 tiles in the bag.');
    fireEvent.click(await screen.findByRole('button', { name: /^tiles/ }));
    expect(within(screen.getByRole('dialog', { name: 'tiles' })).getByText('Turquoise')).toBeInTheDocument();
  });
});
