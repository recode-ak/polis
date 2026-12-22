import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';

const ID = testUuid('polis');
const LEADER = testUuid('nurbolat');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);

const create = () =>
  expectOk(
    PolisAr.create(
      { uuid: ID, name: 'u7-dev', description: 'Приложения', leaderId: LEADER },
      T0,
    ),
  );

const REGISTERED = { no: 1, kind: 'registered', at: T0, by: LEADER } as const;

describe('PolisAr.create', () => {
  it('кто зарегистрировал — руководитель и член с голосом; запись 1 и событие', () => {
    const polis = create();

    expect(polis.details()).toEqual({
      polisId: ID,
      name: 'u7-dev',
      description: 'Приложения',
      since: T0,
      leaderId: LEADER,
      voicePath: undefined,
      members: [{ personId: LEADER, since: T0, voice: true }],
    });
    expect(polis.history()).toEqual([{ ...REGISTERED, text: 'u7-dev' }]);
    expect(polis.pullEvents()).toEqual([
      {
        name: 'polis.polis.registered',
        payload: { polisId: ID, leaderId: LEADER },
      },
    ]);
  });
});

describe('PolisAr.setVoicePath', () => {
  it('первый путь — запись 2 с днём и автором', () => {
    const polis = create();

    expectOk(polis.setVoicePath('Полгода в компании.', LEADER, T1));

    expect(polis.details().voicePath).toEqual({
      text: 'Полгода в компании.',
      since: T1,
    });
    expect(polis.history().at(-1)).toEqual({
      no: 2,
      kind: 'voicePath',
      at: T1,
      by: LEADER,
      text: 'Полгода в компании.',
    });
  });

  it('новая редакция действует со своего дня, прежняя остаётся в истории', () => {
    const polis = create();
    expectOk(polis.setVoicePath('Полгода в компании.', LEADER, T1));

    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T2));

    expect(polis.details().voicePath).toEqual({
      text: 'Сдать стадию.',
      since: T2,
    });
    expect(polis.history().map((r) => [r.no, r.at, r.text])).toEqual([
      [1, T0, 'u7-dev'],
      [2, T1, 'Полгода в компании.'],
      [3, T2, 'Сдать стадию.'],
    ]);
  });

  it('тот же текст, что действует, — отказ без записи; вернуть прежний можно', () => {
    const polis = create();
    expectOk(polis.setVoicePath('Полгода.', LEADER, T1));

    expectErr(
      polis.setVoicePath('Полгода.', LEADER, T2),
      'POLIS_VOICE_PATH_SAME',
    );
    expect(polis.history()).toHaveLength(2);

    expectOk(polis.setVoicePath('Стадия.', LEADER, T2));
    expectOk(polis.setVoicePath('Полгода.', LEADER, T2));
    expect(polis.history()).toHaveLength(4);
  });
});

describe('PolisAr: чужая запись в хранилище', () => {
  const stored = create().snapshot();
  const restore = (row: object) => () =>
    PolisAr.restore({ ...stored, ...row } as typeof stored);

  it('поле новой версии — исключение: молча стёрлось бы при записи', () => {
    expect(restore({ parentId: ID })).toThrow();
  });

  it('незнакомый вид записи и история без регистрации — исключение', () => {
    const [first] = stored.records;
    const unknown = { ...REGISTERED, no: 2, kind: 'merged' };
    const path = { ...REGISTERED, kind: 'voicePath', text: 'Полгода.' };

    expect(restore({ records: [first, unknown] })).toThrow();
    expect(restore({ records: [] })).toThrow();
    expect(restore({ records: [path] })).toThrow();
  });
});
