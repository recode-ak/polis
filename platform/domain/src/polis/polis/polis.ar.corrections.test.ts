import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);
const T3 = Date.UTC(2027, 3, 1);

const create = (description?: string) => {
  const input = {
    ...{ uuid: testUuid('polis'), name: 'u7-dev', leaderId: LEADER },
    ...{ basis: 'делаем приложения', description },
  };
  const polis = expectOk(PolisAr.create(input, LEADER, T0));
  polis.pullEvents();
  return polis;
};

describe('PolisAr.rename', () => {
  it('новое имя действует, прежнее — в записи; день регистрации прежний', () => {
    const polis = create();

    expectOk(polis.rename('u7', LEADER, T1));

    expect(polis.summary()).toMatchObject({ name: 'u7', since: T0 });
    expect(said(polis)).toEqual([
      {
        ...{ no: 2, kind: 'renamed', at: T1, by: LEADER },
        ...{ name: 'u7', was: { name: 'u7-dev' } },
      },
    ]);
  });

  it('имя буква в букву то же — POLIS_NAME_SAME без записи', () => {
    const polis = create();
    expectErr(polis.rename('u7-dev', LEADER, T1), 'POLIS_NAME_SAME');
    expect(said(polis)).toEqual([]);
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
    expect(polis.snapshot().formerNames).toEqual(['u7-dev', 'u7']);
  });
});

describe('PolisAr.describe', () => {
  it('первое описание — запись с днём и автором', () => {
    const polis = create();

    // Кто вправе, решает политика: агрегат пишет того, кого назвали.
    expectOk(polis.describe('Приложения', VERA, T1));

    const text = 'Приложения';
    expect(polis.details().description).toEqual({ text, since: T1 });
    expect(said(polis)).toEqual([
      {
        ...{ no: 2, kind: 'described', at: T1, by: VERA },
        ...{ description: text, was: { description: null } },
      },
    ]);
  });

  it('две замены: действует последнее, прежние — в записях по порядку', () => {
    const polis = create('Приложения');
    expectOk(polis.describe('Живём как полис', LEADER, T1));
    expectOk(polis.describe('Мастерская', LEADER, T2));

    expect(polis.details().description).toEqual({
      text: 'Мастерская',
      since: T2,
    });
    expect(said(polis)).toMatchObject([
      { no: 3, at: T1, was: { description: 'Приложения' } },
      { no: 4, at: T2, was: { description: 'Живём как полис' } },
    ]);
  });

  it('описание то же — POLIS_DESCRIPTION_SAME без записи; вернуть прежнее можно', () => {
    const polis = create('Приложения');
    const same = polis.describe('Приложения', LEADER, T1);
    expectErr(same, 'POLIS_DESCRIPTION_SAME');
    expect(said(polis)).toEqual([]);

    expectOk(polis.describe('Мастерская', LEADER, T1));
    expectOk(polis.describe('Приложения', LEADER, T2));
    expect(said(polis)).toMatchObject([{ no: 3 }, { no: 4 }]);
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

describe('PolisAr: что было до перемены', () => {
  it('имя, описание, путь к голосу: что было — прежняя редакция, не было — null', () => {
    const polis = create();
    for (const word of ['раз', 'два', 'раз']) {
      expectOk(polis.rename(`имя ${word}`, LEADER, T1));
      expectOk(polis.describe(`описание ${word}`, LEADER, T1));
      expectOk(polis.setVoicePath(`путь ${word}`, LEADER, T1));
    }

    expect(said(polis)).toMatchObject([
      { was: { name: 'u7-dev' } },
      { was: { description: null } },
      { was: { voicePath: null } },
      { was: { name: 'имя раз' } },
      { was: { description: 'описание раз' } },
      { was: { voicePath: 'путь раз' } },
      { was: { name: 'имя два' } },
      { was: { description: 'описание два' } },
      { was: { voicePath: 'путь два' } },
    ]);
  });
});

describe('PolisAr.correctBasis', () => {
  const words = { record: 2, was: 'дизайн', basis: 'ведёт стадию' };

  it('своя запись с новыми и прежними словами; компания сейчас — та же', () => {
    const polis = create('Приложения');
    const details = polis.details();

    expectOk(polis.correctBasis(words, VERA, T1));

    expect(said(polis)).toEqual([
      {
        ...{ no: 3, kind: 'wordsCorrected', at: T1, by: VERA },
        ...{ record: 2, field: 'basis', text: 'ведёт стадию' },
        was: { text: 'дизайн' },
      },
    ]);
    expect(polis.details()).toEqual(details);
  });

  it('сменить один лишь регистр основания можно', () => {
    const polis = create();
    expectOk(polis.correctBasis({ ...words, basis: 'Дизайн' }, VERA, T1));
  });

  it.each([
    [{ was: undefined }, 'POLIS_BASIS_ABSENT'],
    [{ basis: 'дизайн' }, 'POLIS_BASIS_SAME'],
  ] as const)('%o — %s, номер не занят', (wrong, code) => {
    const polis = create();
    const before = polis.snapshot();

    const res = polis.correctBasis({ ...words, ...wrong }, VERA, T1);

    expectErr(res, code);
    expect(polis.snapshot()).toEqual(before);
    expect(said(polis)).toEqual([]);
  });
});
