import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_NOW, testUuid } from 'dmg-core/testing';
import { consumer } from './consumer.fixture';
import { type CompaniesSource, company } from './index';

// Приложение на компании в памяти. Что пример значит — тесты примеров в
// `backend/polis`, поведение операций — там же.

const POLIS = testUuid('polis');
const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];

const workshop = company({
  polisId: POLIS,
  name: 'Мастерская',
  leader: { personId: ANNA, name: 'Анна' },
  members: [
    { personId: BORIS, name: 'Борис', voice: true },
    { personId: VERA, voice: false, organizer: true },
  ],
});
const bakery = company({
  polisId: testUuid('bakery'),
  name: 'Пекарня',
  leader: { personId: BORIS, name: 'Борис' },
  since: TEST_NOW - 1,
});
const companies = [workshop, bakery];

describe('polis({ companies }) — компания в памяти', () => {
  it('гость читает компанию по uuid и по имени: руководитель, члены, голос, организаторы', async () => {
    const app = consumer({ companies });

    const polis = expectOk(await app.polis({ polisId: POLIS }));

    expect(polis).toStrictEqual({
      polisId: POLIS,
      name: 'Мастерская',
      since: TEST_NOW,
      leader: { personId: ANNA, name: 'Анна' },
      members: [
        {
          person: { personId: ANNA, name: 'Анна' },
          since: TEST_NOW,
          voice: true,
          voiceSince: TEST_NOW,
          organizerSince: TEST_NOW,
        },
        {
          person: { personId: BORIS, name: 'Борис' },
          since: TEST_NOW,
          voice: true,
          voiceSince: TEST_NOW,
        },
        {
          person: { personId: VERA },
          since: TEST_NOW,
          voice: false,
          organizerSince: TEST_NOW,
        },
      ],
    });
    expect(expectOk(await app.polis({ name: 'мастерская' }))).toEqual(polis);
    expect(app.logs).toEqual([]);
    expect(app.operations).toEqual([]);
  });

  it('история и список — тоже: список по дню регистрации', async () => {
    const app = consumer({ companies });

    const { records } = expectOk(await app.history(POLIS));
    const list = expectOk(await app.list());

    expect(records.map(({ no, kind, person }) => [no, kind, person])).toEqual([
      [1, 'registered', { personId: ANNA, name: 'Анна' }],
      [2, 'accepted', { personId: BORIS, name: 'Борис' }],
      [3, 'accepted', { personId: VERA }],
      [4, 'organizerAdded', { personId: VERA }],
    ]);
    expect(list.map(({ name, withVoice }) => [name, withVoice])).toEqual([
      ['Пекарня', 1],
      ['Мастерская', 2],
    ]);
  });

  it('компании нет — POLIS_NOT_FOUND, а не «недоступен»', async () => {
    const res = await consumer({ companies }).polis({ polisId: ANNA });
    expectErr(res, 'POLIS_NOT_FOUND');
  });

  it('down — «недоступен» на каждое чтение; починили — отвечает', async () => {
    const source: CompaniesSource = { companies, down: true };
    const app = consumer(source);

    for (const res of [
      await app.polis({ polisId: POLIS }),
      await app.history(POLIS),
      await app.list(),
    ]) {
      const { payload } = expectErr(res, 'SERVICE_UNAVAILABLE');
      expect(payload).toEqual({ service: 'polis' });
    }

    source.down = false;
    expectOk(await app.list());
  });

  it('production и негодный пример — отказ сборки', () => {
    expect(() => consumer({ companies }, 'production')).toThrow(
      'open-polis: компании в памяти — не для production',
    );
    const twins = { companies: [workshop, workshop] };
    expect(() => consumer(twins)).toThrow('open-polis: негодный пример');
  });
});
