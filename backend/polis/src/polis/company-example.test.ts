import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { type CompanyExample, CompanyExamples } from './company-example';

const POLIS = testUuid('polis');
const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const NOW = Date.UTC(2027, 0, 1);
const SINCE = Date.UTC(2026, 5, 1);

const minimal: CompanyExample = {
  polisId: POLIS,
  name: 'Мастерская',
  leader: { personId: ANNA, name: 'Анна' },
};
const read = (...examples: CompanyExample[]) =>
  new CompanyExamples(examples, NOW);

describe('CompanyExamples: пример → компания', () => {
  it('задано всё — компания и её история целиком, день один', () => {
    const { companies } = read({
      ...minimal,
      description: 'Чиним мебель',
      voicePath: 'Сделать дело.\nРешает руководитель.',
      members: [
        { personId: BORIS, name: 'Борис', voice: true },
        { personId: VERA, voice: true, organizer: true },
      ],
      since: SINCE,
    });

    expect(companies.map((polis) => polis.details())).toEqual([
      {
        polisId: POLIS,
        name: 'Мастерская',
        kind: 'company',
        parentId: undefined,
        ownerApp: undefined,
        closed: undefined,
        since: SINCE,
        leaderId: ANNA,
        description: { text: 'Чиним мебель', since: SINCE },
        voicePath: {
          text: 'Сделать дело.\nРешает руководитель.',
          since: SINCE,
        },
        members: [
          {
            personId: ANNA,
            since: SINCE,
            voice: true,
            voiceSince: SINCE,
            organizerSince: SINCE,
          },
          {
            personId: BORIS,
            since: SINCE,
            voice: true,
            voiceSince: SINCE,
            organizerSince: undefined,
          },
          {
            personId: VERA,
            since: SINCE,
            voice: true,
            voiceSince: SINCE,
            organizerSince: SINCE,
          },
        ],
      },
    ]);
    const said = { at: SINCE, by: ANNA };
    const basis = 'Пример';
    expect(companies[0]?.pullEvents()).toMatchObject([
      { name: 'polis.polis.registered', payload: said },
      { name: 'polis.polis.described', payload: said },
      { name: 'polis.polis.voicePath', payload: said },
      { name: 'polis.polis.accepted', payload: { ...said, basis } },
      { name: 'polis.polis.accepted', payload: { ...said, basis } },
      { name: 'polis.polis.organizerAdded', payload: { ...said, basis } },
    ]);
  });

  it('только обязательное — руководитель один, день — сейчас, лишних записей нет', () => {
    const [polis] = read(minimal).companies;

    expect(polis?.summary()).toMatchObject({ since: NOW, withVoice: 1 });
    expect(polis?.pullEvents()).toHaveLength(1);
  });

  it('organizer: false — то же, что не назвать', () => {
    const boris = { personId: BORIS, voice: true };
    const [said, silent] = read(
      { ...minimal, members: [{ ...boris, organizer: false }] },
      {
        ...minimal,
        polisId: testUuid('other'),
        name: 'Пекарня',
        members: [boris],
      },
    ).companies;
    expect(said?.details().members).toEqual(silent?.details().members ?? []);
    expect(said?.isOrganizedBy(BORIS)).toBe(false);
  });

  it('kind и parentId — полис внутри; имя сверяется только с соседями', () => {
    const [shop, bakery] = [testUuid('shop'), testUuid('bakery')];
    const place = (kind: 'project' | 'company', parentId: string) => ({
      ...{ kind, parentId },
    });
    const { companies } = read(
      minimal,
      { ...minimal, polisId: shop, ...place('project', POLIS) },
      { ...minimal, polisId: bakery, ...place('project', shop) },
    );

    expect(
      companies.map((polis) => [polis.uuid, polis.kind, polis.parentId]),
    ).toEqual([
      [POLIS, 'company', undefined],
      [shop, 'project', POLIS],
      [bakery, 'project', shop],
    ]);
    expect(companies[1]?.pullEvents()).toMatchObject([
      {
        payload: {
          polisKind: 'project',
          parent: { polisId: POLIS, name: 'Мастерская' },
        },
      },
    ]);
  });

  it('хозяин — у компании и в её первой записи; у вложенной — свой или никакого', () => {
    const inside = { polisId: testUuid('shop'), parentId: POLIS };
    const { companies } = read(
      { ...minimal, ownerApp: 'open-school' },
      { ...minimal, ...inside, kind: 'project' },
      {
        ...{ ...minimal, name: 'Пекарня', kind: 'project' },
        ...{ polisId: testUuid('bakery'), parentId: POLIS, ownerApp: 'u7-dev' },
      },
    );

    expect(companies.map((polis) => polis.summary().ownerApp)).toEqual([
      'open-school',
      undefined,
      'u7-dev',
    ]);
    expect(companies[0]?.pullEvents()).toMatchObject([
      { name: 'polis.polis.registered', payload: { ownerApp: 'open-school' } },
    ]);
  });

  it('люди: кого назвали хоть раз, известен; по одному разу; без имени — нет', () => {
    const { people } = read(
      {
        ...minimal,
        members: [
          { personId: BORIS, voice: true },
          { personId: VERA, voice: false },
        ],
      },
      {
        polisId: testUuid('other'),
        name: 'Пекарня',
        leader: { personId: BORIS, name: ' Борис ' },
        members: [{ personId: ANNA, name: 'Анна', voice: false }],
      },
    );

    expect(people).toEqual([
      { uuid: ANNA, name: 'Анна' },
      { uuid: BORIS, name: 'Борис' },
    ]);
  });
});

describe('CompanyExamples: негодный пример — исключение с компанией и полем', () => {
  const boris = { personId: BORIS, voice: true };

  it.each([
    ['uuid', { polisId: 'x' }, 'polisId — '],
    ['пустой текст', { description: ' ' }, 'description — Нужен текст'],
    [
      'текст длиннее предела',
      { description: 'я'.repeat(4001) },
      'description — Слишком длинно: можно до 4000 знаков',
    ],
    [
      'имя в две строки',
      { leader: { personId: ANNA, name: 'Анна\nБорис' } },
      'leader.name — Текст в одну строку',
    ],
    [
      'нет обязательного',
      { members: [{ personId: BORIS }] },
      'members.0.voice — поля нет либо оно лишнее',
    ],
    [
      'хозяина нет в списке',
      { ownerApp: 'openschool' },
      'ownerApp — Invalid type: Expected ("polis" | "open-users" | "open-school" | "u7-dev")',
    ],
    ['лишнее поле', { tgId: 1 }, 'tgId — поля нет либо оно лишнее'],
    [
      'лишнее поле у человека',
      { leader: { personId: ANNA, voice: true } },
      'leader.voice — поля нет либо оно лишнее',
    ],
    [
      'человек дважды',
      { members: [boris, boris] },
      'members.1.personId — POLIS_ALREADY_MEMBER',
    ],
    [
      'организатор без голоса',
      { members: [{ ...boris, voice: false, organizer: true }] },
      'members.0.organizer — POLIS_ORGANIZER_NEEDS_VOICE: Организатору нужен голос',
    ],
    [
      'руководитель среди членов',
      { members: [{ personId: ANNA, voice: true }] },
      'members.0.personId — POLIS_ALREADY_MEMBER',
    ],
  ])('%s', (_title, wrong, reason) => {
    const example = { ...minimal, ...wrong } as CompanyExample;
    expect(() => read(example)).toThrow(
      `open-polis: негодный пример «Мастерская»: ${reason}`,
    );
  });

  it('названы все причины сразу', () => {
    const example = { ...minimal, polisId: 'x', description: '' };
    expect(() => read(example)).toThrow(/polisId — .*; description — /);
  });

  const other = { ...minimal, polisId: testUuid('other'), name: 'Пекарня' };

  it.each([
    ['тот же uuid', { polisId: POLIS }, '«Пекарня»: polisId — '],
    ['имя занято', { name: 'мастерская' }, 'name — POLIS_NAME_TAKEN'],
    [
      'человек назван по-разному',
      { leader: { personId: ANNA, name: 'Аня' } },
      `«Пекарня»: человек ${ANNA} назван и «Анна», и «Аня»`,
    ],
    [
      'назван один kind',
      { kind: 'department' },
      '«Пекарня»: kind и parentId — только вместе',
    ],
    [
      'назван один parentId',
      { parentId: POLIS },
      '«Пекарня»: kind и parentId — только вместе',
    ],
    ['незнакомый вид', { kind: 'club', parentId: POLIS }, '«Пекарня»: kind — '],
    [
      'родителя выше нет',
      { kind: 'project', parentId: testUuid('missing') },
      '«Пекарня»: parentId — такой компании выше нет',
    ],
  ] as [string, Partial<CompanyExample>, string][])(
    'две компании: %s',
    (_title, wrong, reason) => {
      expect(() => read(minimal, { ...other, ...wrong })).toThrow(reason);
    },
  );

  it('внутри: компания в проекте и имя соседа — отказ', () => {
    const shop: CompanyExample = {
      ...{ ...other, name: 'Цех' },
      ...{ kind: 'project', parentId: POLIS },
    };
    const next = { ...minimal, polisId: testUuid('next') };
    const inShop: CompanyExample = {
      ...{ ...next, kind: 'company', parentId: shop.polisId },
    };
    expect(() => read(minimal, shop, inShop)).toThrow(
      '«Мастерская»: kind — POLIS_PLACE_FORBIDDEN',
    );
    const twin: CompanyExample = {
      ...{ ...next, name: 'цех', kind: 'department', parentId: POLIS },
    };
    expect(() => read(minimal, shop, twin)).toThrow(
      '«цех»: name — POLIS_NAME_TAKEN',
    );
  });
});
