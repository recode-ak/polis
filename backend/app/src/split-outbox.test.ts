import { describe, expect, it } from 'bun:test';
import { EventDef, F, ModuleDef } from 'dmg-core';
import type { EventEnvelope, Outbox } from 'dmg-core/app';
import { testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { SplitOutbox } from './split-outbox';

const payload = v.object({ at: F.timestamp('когда') });
const about = {
  label: 'Перемена',
  description: 'Что-то стало другим.',
  payload,
};
const Records = EventDef.define('shop.order', { paid: about });
const Notices = EventDef.define('shop.order', {
  toldPaid: { ...about, exposed: true },
});
const def = {
  ...ModuleDef.define({
    ...{ name: 'shop', label: 'Магазин', description: 'Заказы.' },
    ...{ dependsOn: [], aggregates: [], useCases: [], reactions: [], jobs: [] },
  }),
  aggregates: [{ events: { ...Records, ...Notices } }],
} as unknown as ModuleDef;

const event = (name: string): EventEnvelope => ({
  ...{ name, payload: { at: 0 }, eventId: testUuid(name) },
  ...{ aggregateId: testUuid('order'), occurredAt: 0, correlationId: 'c-1' },
  cause: { kind: 'request', requestId: 'r-1' },
});
const [paid, told] = [event('shop.order.paid'), event('shop.order.toldPaid')];

/** Приёмник: что и в каком порядке ему подали. */
const stand = () => {
  const calls: (readonly [string, readonly string[]])[] = [];
  const sink = (who: string): Outbox => ({
    put: async (envelopes) => {
      calls.push([who, envelopes.map(({ name }) => name)]);
    },
  });
  return { calls, records: sink('записи'), notices: sink('вести') };
};

describe('SplitOutbox', () => {
  it('запись — в прошлое, весть — в приёмник, запись раньше', async () => {
    const { calls, ...sinks } = stand();
    await new SplitOutbox({ modules: [def], ...sinks }).put([told, paid]);
    expect(calls).toEqual([
      ['записи', [paid.name]],
      ['вести', [told.name]],
    ]);
  });

  it('пустого вызова не видит никто', async () => {
    const { calls, ...sinks } = stand();
    const outbox = new SplitOutbox({ modules: [def], ...sinks });
    await outbox.put([paid]);
    await outbox.put([told]);
    await outbox.put([]);
    expect(calls.map(([who]) => who)).toEqual(['записи', 'вести']);
  });

  it('приёмника нет — весть отсеяна; незнакомое событие — запись', async () => {
    const { calls, records } = stand();
    const outbox = new SplitOutbox({ modules: [def], records });
    await outbox.put([told, event('other.thing.happened')]);
    expect(calls).toEqual([['записи', ['other.thing.happened']]]);
  });

  it('прошлое не записалось — вести нет, отказ виден', async () => {
    const { calls, notices } = stand();
    const records: Outbox = { put: () => Promise.reject(new Error('диск')) };
    const outbox = new SplitOutbox({ modules: [def], records, notices });
    await expect(outbox.put([paid, told])).rejects.toThrow('диск');
    expect(calls).toEqual([]);
  });
});
