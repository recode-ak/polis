import { describe, expect, it } from 'bun:test';
import type { EventEnvelope } from 'dmg-core/app';
import { useTempDir } from 'dmg-core/testing';
import { EventFile } from './event-file';

const dir = useTempDir('event-file-');

/** Событие объекта `a` или `b` с номером записи. */
const event = (aggregateId: string, no: number): EventEnvelope => ({
  name: 'polis.polis.renamed',
  payload: { no, name: `имя ${no}`, was: { name: null } },
  eventId: `${aggregateId}-${no}`,
  aggregateId,
  occurredAt: 0,
  cause: { kind: 'request', requestId: 'r-1' },
  correlationId: 'c-1',
});

const row = (objectId: string, no: number) => ({
  uuid: `${objectId}-${no}`,
  objectId,
  event: 'polis.polis.renamed',
  no,
  name: `имя ${no}`,
  was: { name: null },
});

describe('EventFile', () => {
  it('два put разом: в файле оба события, новые — после прежних', async () => {
    const path = dir().file('events.json');
    await new EventFile(path).put([event('b', 7)]);
    const events = new EventFile(path);

    await Promise.all([
      events.put([event('a', 1), event('a', 2)]),
      events.put([event('b', 8)]),
    ]);

    expect(await Bun.file(path).json()).toEqual([
      row('b', 7),
      row('a', 1),
      row('a', 2),
      row('b', 8),
    ]);
  });

  it('память вместо файла: строки те же', async () => {
    let rows: unknown;
    const events = new EventFile({
      read: async () => rows,
      write: async (next) => {
        rows = next;
      },
    });

    await events.put([event('a', 1)]);
    await events.put([event('a', 2)]);

    expect(rows).toEqual([row('a', 1), row('a', 2)]);
  });
});
