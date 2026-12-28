import { describe, expect, it } from 'bun:test';
import type { EventEnvelope } from 'dmg-core/app';
import { testUuid, useTempDir } from 'dmg-core/testing';
import { EventFile } from './event-file';
import { EventMemory } from './event-memory';

const dir = useTempDir('event-file-');
const VERA = testUuid('vera');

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

  it('записи объекта — свои, по порядку; вид и чей объект — из имени события', async () => {
    const path = dir().file('events.json');
    const at = Date.UTC(2027, 0, 11);
    const head = (no: number) => ({ no, at: at + no, by: VERA });
    const said = (aggregateId: string, name: string, payload: object) => ({
      name,
      payload,
      eventId: `${aggregateId}-${name}`,
      aggregateId,
    });
    await new EventFile(path).put([
      said('a', 'polis.polis.registered', { ...head(1), name: 'u7' }),
      said('b', 'projects.project.created', { ...head(1), name: 'Сайт' }),
      said('a', 'polis.polis.left', head(2)),
      said('b', 'projects.project.completed', head(2)),
    ]);

    const events = new EventFile(path);

    expect(await events.of('a')).toEqual([
      { object: 'polis', kind: 'registered', ...head(1), name: 'u7' },
      { object: 'polis', kind: 'left', ...head(2) },
    ]);
    expect(await events.of('b')).toEqual([
      { object: 'project', kind: 'created', ...head(1), name: 'Сайт' },
      { object: 'project', kind: 'completed', ...head(2) },
    ]);
  });

  it('записало приложение — читается: app вместо by', async () => {
    const said = { no: 1, at: 0, app: 'open-school', name: 'u7' };
    const events = new EventMemory();
    await events.put([{ ...event('a', 1), payload: said }]);
    expect(await events.of('a')).toStrictEqual([
      { object: 'polis', kind: 'renamed', ...said },
    ]);
  });

  it('опечатка в строке одного объекта закрывает только его', async () => {
    const events = new EventMemory();
    const payload = { no: 1, at: 0, by: VERA };
    await events.put([
      { ...event('a', 1), payload: { ...payload, no: 'один' } },
      { ...event('b', 1), payload },
    ]);
    expect(await events.of('b')).toHaveLength(1);
    await expect(events.of('a')).rejects.toThrow('Expected');
  });

  it('все записи разом — те же, что по одному объекту; опечатка закрывает только свой', async () => {
    const events = new EventMemory();
    const payload = { no: 1, at: 0, by: VERA };
    await events.put([
      { ...event('a', 1), payload },
      { ...event('b', 1), payload: { ...payload, no: 'один' } },
      { ...event('a', 2), payload: { ...payload, no: 2 } },
    ]);

    const all = await events.all();

    expect(await all.of('a')).toHaveLength(2);
    expect(await all.of('a')).toEqual(await events.of('a'));
    await expect(all.of('b')).rejects.toThrow('Expected');
    expect(await all.of('c')).toEqual([]);
  });

  it('строка без объекта ничьих записей не закрывает', async () => {
    const own = { ...row('a', 1), at: 0, by: VERA };
    const rows = [null, 5, { no: 1 }, { ...own, objectId: 7 }, own];
    const events = new EventFile({
      read: async () => rows,
      write: async () => {},
    });
    expect(await events.of('a')).toHaveLength(1);
  });

  it('id незнаком или файла ещё нет — записей нет', async () => {
    const path = dir().file('events.json');
    expect(await new EventFile(path).of('a')).toEqual([]);
    const at = Date.UTC(2027, 0, 11);
    const known = { ...event('a', 1), payload: { no: 1, at, by: VERA } };
    await new EventFile(path).put([known]);
    expect(await new EventFile(path).of('b')).toEqual([]);
  });

  it('в памяти — то же, и у каждой своё', async () => {
    const [events, other] = [new EventMemory(), new EventMemory()];
    const payload = { no: 1, at: Date.UTC(2027, 0, 11), by: VERA };
    await events.put([{ ...event('a', 1), payload }]);
    await events.put([{ ...event('a', 2), payload: { ...payload, no: 2 } }]);

    const record = { object: 'polis', kind: 'renamed', ...payload };
    expect(await events.of('a')).toEqual([record, { ...record, no: 2 }]);
    expect(await other.of('a')).toEqual([]);
  });
});
