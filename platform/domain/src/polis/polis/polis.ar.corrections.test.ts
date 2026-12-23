import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);
const T3 = Date.UTC(2027, 3, 1);

const create = (description?: string) => {
  const input = { uuid: testUuid('polis'), name: 'u7-dev', leaderId: LEADER };
  const polis = expectOk(PolisAr.create({ ...input, description }, T0));
  polis.pullEvents();
  return polis;
};

/**
 * Запись каждого вида: 1 регистрация, 2 путь, 3 имя, 4 приём, 5 голос дан,
 * 6 снят, 7 исключение, 8 приём, 9 выход с причиной, 10 приём, 11 выход без,
 * 12 описание.
 */
const eventful = () => {
  const polis = create();
  const vera = { personId: VERA, basis: 'было' };
  expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T1));
  expectOk(polis.rename('u7', LEADER, T1));
  expectOk(polis.accept({ ...vera, voice: false }, LEADER, T1));
  expectOk(polis.grantVoice(vera, LEADER, T1));
  expectOk(polis.revokeVoice(vera, LEADER, T1));
  expectOk(polis.exclude(vera, LEADER, T1));
  expectOk(polis.accept({ ...vera, voice: true }, LEADER, T1));
  expectOk(polis.leave('было', VERA, T1));
  expectOk(polis.accept({ ...vera, voice: true }, LEADER, T1));
  expectOk(polis.leave(undefined, VERA, T1));
  expectOk(polis.describe('Приложения', LEADER, T1));
  polis.pullEvents();
  return polis;
};

describe('PolisAr.rename', () => {
  it('новое имя действует, прежнее — в истории; день регистрации прежний', () => {
    const polis = create();

    expectOk(polis.rename('u7', LEADER, T1));

    expect(polis.summary()).toMatchObject({ name: 'u7', since: T0 });
    expect(polis.history().map((r) => r.text)).toEqual(['u7-dev', 'u7']);
    expect(polis.history().at(-1)).toEqual({
      no: 2,
      kind: 'renamed',
      at: T1,
      by: LEADER,
      text: 'u7',
    });
    expect(polis.pullEvents()).toEqual([]);
  });

  it('имя буква в букву то же — POLIS_NAME_SAME без записи', () => {
    const polis = create();
    expectErr(polis.rename('u7-dev', LEADER, T1), 'POLIS_NAME_SAME');
    expect(polis.history()).toHaveLength(1);
  });

  it('сменить регистр и вернуть своё прежнее имя можно', () => {
    const polis = create();
    for (const name of ['U7-dev', 'u7', 'u7-dev']) {
      expectOk(polis.rename(name, LEADER, T1));
      expect(polis.details().name).toBe(name);
    }
  });

  it('hasHeldName — нынешнее имя и все прежние', () => {
    const polis = create();
    expectOk(polis.rename('u7', LEADER, T1));
    expectOk(polis.rename('мастерская', LEADER, T2));

    const names = ['U7-DEV', ' U7 ', 'Мастерская', 'чужое'];
    expect(names.map((name) => polis.hasHeldName(name))).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });
});

describe('PolisAr.describe', () => {
  it('первое описание — запись с днём и автором, события нет', () => {
    const polis = create();

    // Кто вправе, решает политика: агрегат пишет того, кого назвали.
    expectOk(polis.describe('Приложения', VERA, T1));

    const text = 'Приложения';
    expect(polis.details().description).toEqual({ text, since: T1 });
    expect(polis.history().at(-1)).toEqual({
      no: 2,
      kind: 'described',
      at: T1,
      by: VERA,
      text,
    });
    expect(polis.pullEvents()).toEqual([]);
  });

  it('две замены: действует последнее, все тексты — в истории по порядку', () => {
    const polis = create('Приложения');
    expectOk(polis.describe('Живём как полис', LEADER, T1));
    expectOk(polis.describe('Мастерская', LEADER, T2));

    expect(polis.details().description).toEqual({
      text: 'Мастерская',
      since: T2,
    });
    expect(polis.history().map((r) => [r.no, r.at, r.text])).toEqual([
      [1, T0, 'u7-dev'],
      [2, T0, 'Приложения'],
      [3, T1, 'Живём как полис'],
      [4, T2, 'Мастерская'],
    ]);
  });

  it('описание то же — POLIS_DESCRIPTION_SAME без записи; вернуть прежнее можно', () => {
    const polis = create('Приложения');
    const same = polis.describe('Приложения', LEADER, T1);
    expectErr(same, 'POLIS_DESCRIPTION_SAME');
    expect(polis.history()).toHaveLength(2);

    expectOk(polis.describe('Мастерская', LEADER, T1));
    expectOk(polis.describe('Приложения', LEADER, T2));
    expect(polis.history()).toHaveLength(4);
    expect(polis.details().description?.since).toBe(T2);
  });

  it('сменить один лишь регистр описания можно', () => {
    const polis = create('Приложения');
    expectOk(polis.describe('приложения', LEADER, T1));
    expect(polis.details().description?.text).toBe('приложения');
  });

  it('описание, путь и имя друг друга не трогают, даже с одним текстом', () => {
    const polis = create('Приложения');
    expectOk(polis.setVoicePath('Приложения', LEADER, T1));
    expectOk(polis.rename('u7', LEADER, T2));
    expectOk(polis.describe('Мастерская', LEADER, T3));

    expect(polis.details()).toMatchObject({
      name: 'u7',
      description: { text: 'Мастерская', since: T3 },
      voicePath: { text: 'Приложения', since: T1 },
    });
    expect(polis.hasHeldName('Мастерская')).toBe(false);
  });
});

describe('PolisAr.correctBasis', () => {
  it.each([
    [4, 'accepted'],
    [5, 'voiceGranted'],
    [6, 'voiceRevoked'],
    [7, 'excluded'],
    [9, 'left'],
  ] as const)('запись %i, %s: новый текст, прежний — рядом', (no, kind) => {
    const polis = eventful();
    const before = polis.history();
    const { members } = polis.details();

    expectOk(polis.correctBasis({ record: no, basis: 'стало' }, T2));

    const previous = [{ text: 'было', correctedAt: T2 }];
    expect(polis.history()).toEqual(
      before.map((r) => (r.no === no ? { ...r, text: 'стало', previous } : r)),
    );
    expect(polis.history()[no - 1]?.kind).toBe(kind);
    expect(polis.details().members).toEqual(members);
    expect(polis.pullEvents()).toEqual([]);
  });

  it('исправлено дважды — обе прежние редакции, от старой к новой', () => {
    const polis = eventful();
    expectOk(polis.correctBasis({ record: 4, basis: 'второе' }, T2));
    expectOk(polis.correctBasis({ record: 4, basis: 'третье' }, T3));

    expect(polis.history()[3]).toMatchObject({
      text: 'третье',
      previous: [
        { text: 'было', correctedAt: T2 },
        { text: 'второе', correctedAt: T3 },
      ],
    });
  });

  it('правка ответа history() не меняет ни историю, ни состояние', () => {
    const polis = eventful();
    expectOk(polis.correctBasis({ record: 4, basis: 'второе' }, T2));
    const history = structuredClone(polis.history());
    const state = polis.snapshot();

    const previous = polis.history()[3]?.previous ?? [];
    for (const edition of previous) edition.text = 'подчищено';
    previous.push({ text: 'чужое', correctedAt: T3 });

    expect(polis.history()).toEqual(history);
    expect(polis.snapshot()).toEqual(state);
  });

  it('сменить один лишь регистр основания можно', () => {
    const polis = eventful();
    expectOk(polis.correctBasis({ record: 4, basis: 'Было' }, T2));
    expect(polis.history()[3]?.text).toBe('Было');
  });

  it.each([
    [1, 'стало', 'POLIS_BASIS_ABSENT', 'регистрация'],
    [2, 'стало', 'POLIS_BASIS_ABSENT', 'путь к голосу'],
    [3, 'стало', 'POLIS_BASIS_ABSENT', 'имя'],
    [11, 'стало', 'POLIS_BASIS_ABSENT', 'выход без причины'],
    [12, 'стало', 'POLIS_BASIS_ABSENT', 'описание'],
    [4, 'было', 'POLIS_BASIS_SAME', 'тот же текст'],
    [13, 'стало', 'POLIS_RECORD_NOT_FOUND', 'номера ещё нет'],
    [0, 'стало', 'POLIS_RECORD_NOT_FOUND', 'номера не бывает'],
  ] as const)('запись %i, «%s» — %s: %s', (record, basis, code) => {
    const polis = eventful();
    const before = polis.snapshot();

    expectErr(polis.correctBasis({ record, basis }, T2), code);

    expect(polis.snapshot()).toEqual(before);
  });
});

describe('PolisAr: чья запись', () => {
  it('hasRecord — номера от первого до последнего', () => {
    const polis = eventful();
    const known = [0, 1, 12, 13].map((no) => polis.hasRecord(no));
    expect(known).toEqual([false, true, true, false]);
  });
});

describe('PolisAr: прежние редакции в хранилище', () => {
  const { records, ...rest } = eventful().snapshot();
  /** Та же компания, где запись `no` дополнена полями. */
  const restore = (no: number, extra: object) => () =>
    PolisAr.restore({
      ...rest,
      records: records.map((r) => (r.no === no ? { ...r, ...extra } : r)),
    } as Parameters<typeof PolisAr.restore>[0]);

  it('запись без прежних редакций читается, с ними — тоже', () => {
    const edition = { text: 'раньше', correctedAt: T2 };
    expect(restore(4, {})).not.toThrow();
    expect(restore(4, { previousBasis: [edition] })).not.toThrow();
  });

  it('поле новой версии в имени и в прежней редакции — исключение', () => {
    const edition = { text: 'раньше', correctedAt: T2, extra: 1 };
    expect(restore(3, { extra: 1 })).toThrow();
    expect(restore(4, { previousBasis: [edition] })).toThrow();
  });
});
