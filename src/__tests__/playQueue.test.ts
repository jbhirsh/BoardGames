// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PLAY_NAME_MAX as API_NAME_MAX } from '../../api/_db/validation';
import {
  enqueue,
  idOf,
  localDay,
  PLAY_NAME_MAX,
  readQueue,
  waitingFor,
  type LoggedPlay,
  type QueueItem,
} from '../utils/playQueue';

// The play log's queue on the phone (#627): how a play's saves, edits and deletes fold together.

const play = (id: string, over: Partial<LoggedPlay> = {}): LoggedPlay => ({
  id,
  gameId: 'azul',
  part: '',
  playedOn: '2026-12-19',
  players: [{ name: 'Jess', score: 61, won: true }],
  ...over,
});
const log = (id: string, over?: Partial<LoggedPlay>): QueueItem => ({ kind: 'log', play: play(id, over) });
const edit = (id: string, over?: Partial<LoggedPlay>): QueueItem => ({ kind: 'edit', play: play(id, over) });
const del = (id: string): QueueItem => ({ kind: 'delete', id });

describe('enqueue', () => {
  it('adds a play to the end, after what is already waiting', () => {
    expect(enqueue([log('a')], log('b'), false)).toEqual([log('a'), log('b')]);
    expect(idOf(del('c'))).toBe('c');
    expect(idOf(edit('d'))).toBe('d');
  });

  it('changes a save not sent yet by an edit, keeping it a save in its place', () => {
    const changed = { playedOn: '2026-12-18' };
    expect(enqueue([log('a'), log('b')], edit('a', changed), false)).toEqual([log('a', changed), log('b')]);
  });

  it('keeps the campaign game and house rules an edit leaves out', () => {
    const tried = { chapter: 'game-4', houseRules: ['Split by cost'] };
    const changed = { playedOn: '2026-12-18' };
    expect(enqueue([log('a', tried)], edit('a', changed), false)).toEqual([log('a', { ...tried, ...changed })]);
    expect(enqueue([edit('a', tried)], edit('a', changed), false)).toEqual([edit('a', { ...tried, ...changed })]);
  });

  it('reads a stored campaign play, and drops one whose campaign fields are of another shape', () => {
    const tried = log('a', { chapter: 'game-4', houseRules: ['Split by cost'] });
    const bad = [
      { chapter: 4 },
      { houseRules: 'Split by cost' },
      { houseRules: [4] },
      { houseRules: ['Stack', 4] },
    ].map((over) => ({
      kind: 'log',
      play: { ...play('b'), ...over },
    }));
    expect(readQueue([tried, ...bad])).toEqual([tried]);
  });

  it('takes away a save not sent yet by a delete, sending nothing', () => {
    expect(enqueue([log('a'), log('b')], del('a'), false)).toEqual([log('b')]);
  });

  it('replaces an edit waiting, moving the play to the end, and a delete replaces an edit', () => {
    expect(enqueue([edit('a'), log('b')], edit('a', { part: 'x' }), false)).toEqual([
      log('b'),
      edit('a', { part: 'x' }),
    ]);
    expect(enqueue([edit('a'), log('b')], del('a'), false)).toEqual([log('b'), del('a')]);
  });

  it('leaves the item on its way as it is, queueing behind it', () => {
    expect(enqueue([log('a')], del('a'), true)).toEqual([log('a'), del('a')]);
    expect(enqueue([log('a'), edit('b')], edit('b', { part: 'x' }), true)).toEqual([
      log('a'),
      edit('b', { part: 'x' }),
    ]);
    expect(enqueue([log('a'), log('b')], del('b'), true)).toEqual([log('a')]);
  });

  it('says whether anything about a play is still waiting', () => {
    expect([waitingFor([log('a')], 'a'), waitingFor([log('a')], 'b')]).toEqual([true, false]);
  });
});

describe('readQueue', () => {
  it('keeps the items this page could have written', () => {
    const items = [log('a'), edit('b', { players: [{ name: 'Sam', score: null, won: true }] }), del('c')];
    expect(readQueue(items)).toEqual(items);
  });

  it('drops an item of no known shape, and reads anything else as none', () => {
    expect(
      readQueue([
        log('a'),
        {
          kind: 'log',
          play: {
            ...play('b'),
            players: [
              { name: 'Jo', score: 3, won: true },
              { name: 'Sam', score: '3', won: true },
            ],
          },
        },
        { kind: 'log', play: { ...play('c'), players: 'Sam' } },
        { kind: 'log', play: { ...play('d'), part: 1 } },
        { kind: 'log', play: { ...play('e'), playedOn: 1 } },
        { kind: 'log', play: { ...play('f'), gameId: 1 } },
        { kind: 'log', play: { ...play('g'), id: 1 } },
        { kind: 'log', play: { ...play('h'), players: [{ name: 1, score: 1, won: true }] } },
        { kind: 'log', play: { ...play('i'), players: [{ name: 'Sam', score: 1, won: 'yes' }] } },
        { kind: 'delete', id: 3 },
        { kind: 'move', id: 'j' },
      ]),
    ).toEqual([log('a')]);
    expect(readQueue({ kind: 'log' })).toEqual([]);
    expect(readQueue(null)).toEqual([]);
    expect(readQueue([log('a'), null])).toEqual([]);
  });
});

describe('localDay', () => {
  it('writes the phone’s own day, never the UTC one', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDay(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
  });
});

describe('the longest name', () => {
  it('is the API’s, written twice as src and api share no module', () => {
    expect(PLAY_NAME_MAX).toBe(API_NAME_MAX);
  });
});
