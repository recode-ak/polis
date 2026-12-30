import { beforeEach, describe, expect, it } from 'bun:test';
import type { ListPersonAnswersUcDef } from '@polis/domain/questionnaires';
import type { OutputOf } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  BY_MENTOR,
  BY_STUDENT,
  GUEST,
  MENTOR,
  marks,
  mentorSays,
  type OpenInput,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SECOND,
  STUDENT,
  studentSays,
  T0,
  T1,
  T2,
  thanks,
  thanksInput,
} from '../../questionnaires.fixture';

type Page = OutputOf<typeof ListPersonAnswersUcDef>;
let stand: QuestionnairesStand;
beforeEach(() => {
  stand = new QuestionnairesStand();
});
type Input = Parameters<QuestionnairesStand['about']>[0];
const listed = async (input: Input) =>
  expectOk(await stand.about(input)) as unknown;
const NONE = { items: [], total: 0 };
const student = { code: 'student', label: 'студент' };
const where = {
  ...{ roundId: ROUND, polisId: POLIS, refs: { group: 'g1' } },
  occasion: openInput.occasion,
};
type PartInput = OpenInput['sheets'][number]['parts'][number];
/** Один лист, один отвечающий — ментор. */
const alone = (
  parts: PartInput[],
  people: Record<string, string[]>,
  more: object = {},
): OpenInput => ({
  ...{ ...openInput, sheets: [{ code: 'mentor', parts }] },
  asked: openInput.asked.slice(0, 1).map((each) => ({
    ...each,
    people: Object.fromEntries(
      Object.entries(people).map(([part, ids]) => [
        part,
        ids.map((personId) => ({ personId, as: { ...student, code: part } })),
      ]),
    ),
    ...more,
  })),
});
const words = (code: string, about: PartInput['about']): PartInput => ({
  ...{ code, about },
  questions: [{ code: 'case', text: 'Расскажи', kind: 'words' }],
});
const say = async (part: string, text: string, personId?: string) =>
  expectOk(
    await stand.save(
      {
        ...{
          askedId: BY_MENTOR,
          part,
          question: 'case',
          said: { words: text },
        },
        ...(personId && { personId }),
      },
      as(MENTOR),
    ),
  );

describe('ListPersonAnswersUc', () => {
  it('до конца круга — ничего ни для кого; после — о нём и им о себе', async () => {
    expectOk(await stand.open());
    stand.ctx.setNow(T1);
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    const week = { part: 'week', question: 'case', said: { words: 'Ровно' } };
    const input = { askedId: BY_MENTOR, ...week };
    expectOk(await stand.save(input, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const personIds = [STUDENT];
    for (const caller of [GUEST, as(MENTOR), as(STUDENT)]) {
      const res = expectOk(await stand.about({ personIds }, caller));
      expect(res).toEqual(NONE as never);
    }
    expectOk(await stand.save(studentSays, as(STUDENT)));
    stand.ctx.setNow(T2);
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));

    const count = { asked: 1, answered: 1, closedAt: T2 };
    const byMentor = {
      ...{ ...where, ...count, askedId: BY_MENTOR, finishedAt: T1 },
      ...{ personId: STUDENT, as: student, author: { personId: MENTOR } },
      // О неделе — не о нём.
      said: [
        {
          ...{ part: 'students', question: 'steps', text: 'Держит слово?' },
          options: [{ code: 'always', label: 'Всегда' }],
        },
      ],
    };
    const bySelf = {
      ...{ ...where, ...count, askedId: BY_STUDENT, finishedAt: T2 },
      ...{ personId: STUDENT, self: true, author: { personId: STUDENT } },
      said: [
        {
          ...{ part: 'me', question: 'case', text: 'Как неделя?' },
          words: 'Трудная неделя',
        },
      ],
    };
    for (const caller of [GUEST, as(ALIEN)]) {
      const res = expectOk(await stand.about({ personIds }, caller));
      expect(res).toEqual({ items: [byMentor, bySelf], total: 2 } as never);
    }
    const asCodes = ['student'];
    expect(await listed({ personIds, asCodes })).toEqual({
      ...{ items: [byMentor], total: 1 },
    });
    expect(await listed({ personIds, asCodes: ['mentor'] })).toEqual(NONE);
    const polisIds = [testUuid('there')];
    expect(await listed({ personIds, polisIds })).toEqual(NONE);
    expect(await listed({ personIds: [MENTOR] })).toEqual(NONE);
  });

  it('варианты — с подписью, ступенью, признаком и уточнением, по порядку листа', async () => {
    const trait = (code: string) => ({
      axis: { code: 'skill', label: 'Навыки' },
      subcategory: { code, label: 'Признак' },
    });
    const part: PartInput = {
      ...{ code: 'students', about: 'people' },
      questions: [
        {
          ...{ code: 'case', text: 'Что замечал?', kind: 'choice', max: 3 },
          trait: trait('whole'),
          options: [
            { code: 'a', label: 'А', value: 1, trait: trait('one') },
            { code: 'b', label: 'Б', clarify: true },
            { code: 'c', label: 'В', clarify: true },
            { code: 'd', label: 'Г' },
          ],
        },
      ],
    };
    expectOk(await stand.open(alone([part], { students: [STUDENT] })));
    const said = { options: ['c', 'b', 'a'], clarify: { b: 'Однажды' } };
    const place = { part: 'students', personId: STUDENT, question: 'case' };
    const input = { askedId: BY_MENTOR, ...place, said };
    expectOk(await stand.save(input, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const page = expectOk(await stand.about({ personIds: [STUDENT] }));
    expect(page.items[0]?.said).toEqual([
      {
        ...{ part: 'students', question: 'case', text: 'Что замечал?' },
        trait: trait('whole'),
        options: [
          { code: 'a', label: 'А', value: 1, trait: trait('one') },
          { code: 'b', label: 'Б', clarify: 'Однажды' },
          { code: 'c', label: 'В' },
        ],
      },
    ]);
  });

  it('черновик, пропуск и молчание записи не дают; отмеченный — с меткой', async () => {
    const expiresAt = T2;
    expectOk(await stand.open({ ...thanksInput, expiresAt }));
    expectOk(await stand.mark(marks(ALIEN, STUDENT), as(MENTOR)));
    for (const [personId, text] of [
      [ALIEN, 'За совет'],
      [STUDENT, 'За помощь'],
    ] as const) {
      expectOk(await stand.save(thanks(personId, text), as(MENTOR)));
    }
    expectOk(await stand.save(studentSays, as(STUDENT)));
    const skip = { ...studentSays, said: { skipped: true } } as const;
    expectOk(await stand.save(skip, as(STUDENT)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const personIds = [SECOND, STUDENT, ALIEN];
    stand.ctx.setNow(T1);
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const page = expectOk(await stand.about({ personIds }));
    expect(
      page.items.map(({ personId, as, said }) => [
        personId,
        as?.code,
        said.map((each) => each.words),
      ]),
    ).toEqual([
      [ALIEN, 'other', ['За совет']],
      [STUDENT, 'student', ['За помощь']],
    ]);
  });

  it('срок вышел раньше «Готово»: черновика нет', async () => {
    expectOk(await stand.open({ ...openInput, expiresAt: T2 }));
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    stand.ctx.setNow(T2);
    expect(await listed({ personIds: [STUDENT] })).toEqual(NONE);
  });

  it('со слов: автор — чьи слова, записавший рядом; о записавшем — не self', async () => {
    const parts = [words('students', 'people'), words('me', 'self')];
    const wordsOf = { name: 'Гульнара', personId: SECOND };
    const people = { students: [MENTOR, STUDENT] };
    expectOk(await stand.open(alone(parts, people, { wordsOf })));
    await say('students', 'Помогал', MENTOR);
    await say('me', 'Было трудно');
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const personIds = [MENTOR, SECOND, STUDENT];
    const { items } = expectOk(await stand.about({ personIds }));
    const common = { author: wordsOf, recordedBy: MENTOR };
    expect(items).toMatchObject([
      { ...common, personId: MENTOR, as: { code: 'students' } },
      { ...common, personId: SECOND, self: true, asked: 0, answered: 0 },
    ]);
    expect(items).toHaveLength(2);
    expect(items[0]).not.toHaveProperty('self');
    expect(items[0]?.said).toMatchObject([{ words: 'Помогал' }]);
    expect(items[1]?.as).toBeUndefined();
    expect(items[1]?.said).toMatchObject([{ words: 'Было трудно' }]);
  });

  it('чьи слова, неизвестно — о себе искать некого, о других видно имя', async () => {
    const parts = [words('students', 'people'), words('me', 'self')];
    const more = { wordsOf: { name: 'Гульнара' } };
    expectOk(await stand.open(alone(parts, { students: [STUDENT] }, more)));
    await say('students', 'Помогал', STUDENT);
    await say('me', 'Было трудно');
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const { items } = expectOk(
      await stand.about({ personIds: [STUDENT, MENTOR] }),
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      ...{ personId: STUDENT, author: { name: 'Гульнара' } },
    });
    expect(items[0]?.said).toHaveLength(1);
  });

  it('в двух частях и о себе в списке — одна запись, метка первой', async () => {
    const parts = [
      words('first', 'people'),
      words('second', 'people'),
      words('me', 'self'),
    ];
    const people = { first: [MENTOR, STUDENT], second: [STUDENT] };
    expectOk(await stand.open(alone(parts, people)));
    await say('first', 'Раз', STUDENT);
    await say('second', 'Два', STUDENT);
    await say('first', 'Я в списке', MENTOR);
    await say('me', 'Я о себе');
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const personIds = [STUDENT, MENTOR];
    const wordsIn = async (asCodes?: string[]) => {
      const res = await stand.about({ personIds, asCodes });
      return expectOk(res).items.map(({ personId, self, said }) => [
        personId,
        self,
        said.map((each) => each.words),
      ]);
    };
    const aboutStudent = [STUDENT, undefined, ['Раз', 'Два']];
    expect(await wordsIn()).toEqual([
      [MENTOR, true, ['Я в списке', 'Я о себе']],
      aboutStudent,
    ]);
    // Названы метки — сказанного в части о себе нет.
    expect(await wordsIn(['first'])).toEqual([
      [MENTOR, true, ['Я в списке']],
      aboutStudent,
    ]);
    // Метка записи — первой части: по второй её не найти.
    expect(await listed({ personIds, asCodes: ['second'] })).toEqual(NONE);
  });

  it('обход по next — всё по одному разу, и посреди круга; о чужих нет', async () => {
    const persons = Array.from({ length: 7 }, (_, at) => testUuid(`p${at}`));
    const names = ['r0', 'r1', 'r2'];
    for (const [at, name] of names.entries()) {
      stand.ctx.setNow(T0 + at);
      const askedId = testUuid(name);
      const people = { students: persons };
      const input = alone([words('students', 'people')], people, { askedId });
      expectOk(await stand.open({ ...input, roundId: testUuid(`${name}-r`) }));
      for (const personId of persons) {
        const place = { part: 'students', personId, question: 'case' };
        const said = { words: `${name} ${personId}` };
        expectOk(await stand.save({ askedId, ...place, said }, as(MENTOR)));
      }
      expectOk(await stand.finish(askedId, as(MENTOR)));
    }
    const personIds = persons.slice(1);
    const expected = names
      .toReversed()
      .flatMap((name) => personIds.map((id) => `${name} ${id}`));
    const seen: (string | undefined)[] = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const res = await stand.about({ personIds, offset, limit: 4 });
      const page: Page = expectOk(res);
      expect(page.total).toBe(18);
      seen.push(...page.items.map(({ said }) => said[0]?.words));
      offset = page.next;
    }
    expect(seen).toEqual(expected);
  });

  it('людей — до ста; никого — пусто', async () => {
    const personIds = Array.from({ length: 101 }, (_, at) => testUuid(at));
    expect(await listed({ personIds: [] })).toEqual(NONE);
    expect(await listed({ personIds: personIds.slice(1) })).toEqual(NONE);
    expectErr(await stand.about({ personIds }), 'INPUT_VALIDATION');
  });
});
