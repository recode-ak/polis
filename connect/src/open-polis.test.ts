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
    { personId: VERA, voice: true, organizer: true },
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
      kind: 'company',
      departments: [],
      companies: [],
      inside: [],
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
          voice: true,
          voiceSince: TEST_NOW,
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

    const history = expectOk(await app.history(POLIS));
    const list = expectOk(await app.list());

    const at = TEST_NOW;
    const anna = { personId: ANNA, name: 'Анна' };
    const boris = { personId: BORIS, name: 'Борис' };
    expect(history).toMatchObject({
      object: 'polis',
      records: [
        { no: 1, kind: 'registered', at, by: anna, person: anna },
        { no: 2, kind: 'accepted', at, by: anna, person: boris },
        { no: 3, kind: 'accepted', person: { personId: VERA } },
        { no: 4, kind: 'organizerAdded', person: { personId: VERA } },
      ],
    });
    // Записи примеров — тоже события, и в шину приложения они не идут.
    expect(app.published).toEqual([]);
    expect(list.map(({ name, withVoice }) => [name, withVoice])).toEqual([
      ['Пекарня', 1],
      ['Мастерская', 3],
    ]);
  });

  it('полис внутри: у него — вид и родитель, у компании — он с людьми; по имени не находится', async () => {
    const polisId = testUuid('school');
    const school = company({
      ...{ polisId, name: 'Школа', kind: 'project', parentId: POLIS },
      leader: { personId: VERA },
    });
    const app = consumer({ companies: [workshop, school] });

    expect(expectOk(await app.polis({ polisId }))).toMatchObject({
      kind: 'project',
      parent: { polisId: POLIS, name: 'Мастерская' },
    });
    const { inside } = expectOk(await app.polis({ polisId: POLIS }));
    expect(inside).toMatchObject([
      {
        ...{ polisId, name: 'Школа', kind: 'project', parentId: POLIS },
        members: [{ person: { personId: VERA } }],
      },
    ]);
    expect(expectOk(await app.list())).toMatchObject([
      { kind: 'company' },
      { kind: 'project', parentId: POLIS },
    ]);
    expectErr(await app.polis({ name: 'Школа' }), 'POLIS_NOT_FOUND');
  });

  it('компании нет — POLIS_NOT_FOUND, истории — HISTORY_NOT_FOUND, а не «недоступен»', async () => {
    const app = consumer({ companies });
    expectErr(await app.polis({ polisId: ANNA }), 'POLIS_NOT_FOUND');
    expectErr(await app.history(ANNA), 'HISTORY_NOT_FOUND');
  });

  it('список приложений — гостю: имя и подпись', async () => {
    const app = consumer({ companies: [] });

    const { apps } = expectOk(await app.apps());

    expect(apps.map(({ name }) => name)).toEqual([
      'polis',
      'open-users',
      'open-school',
      'u7-dev',
    ]);
    expect(apps[2]).toStrictEqual({
      name: 'open-school',
      label: 'Open School',
    });
  });

  it('down — «недоступен» на каждое чтение; починили — отвечает', async () => {
    const source: CompaniesSource = { companies, down: true };
    const app = consumer(source);

    for (const res of [await app.polis({ polisId: POLIS }), await app.list()]) {
      const { payload } = expectErr(res, 'SERVICE_UNAVAILABLE');
      expect(payload).toEqual({ service: 'polis' });
    }
    const history = expectErr(await app.history(POLIS), 'SERVICE_UNAVAILABLE');
    expect(history.payload).toEqual({ service: 'history' });
    expectErr(await app.apps(), 'SERVICE_UNAVAILABLE');

    source.down = false;
    expectOk(await app.list());
  });

  it('production и негодный пример — отказ сборки', () => {
    expect(() => consumer({ companies }, 'production')).toThrow(
      'open-polis: компании в памяти — не для production',
    );
    const twins = { companies: [workshop, workshop] };
    expect(() => consumer(twins)).toThrow('open-polis: негодный пример');
    const members = [{ personId: VERA, voice: false, organizer: true }];
    const mute = company({ ...workshop, members });
    expect(() => consumer({ companies: [mute] })).toThrow(
      'members.0.organizer — POLIS_ORGANIZER_NEEDS_VOICE: Организатору нужен голос',
    );
  });
});
