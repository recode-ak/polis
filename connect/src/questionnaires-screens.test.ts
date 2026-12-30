import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_NOW, testUuid } from 'dmg-core/testing';
import {
  ANNA,
  aboutAnna,
  aboutWeek,
  BY_ANNA,
  BY_VERA,
  M,
  ROUND,
  roundIn,
  SCHOOL,
  steps,
  useQuestionnaires,
  VERA,
  words,
} from './questionnaires.fixture';

// Экраны приложения, что спрашивает людей: чем каждый читается. По сети и в
// памяти — одинаково.

const { sources } = useQuestionnaires('open-polis-screens-');

type Items = { items: Record<string, unknown>[]; total: number; next?: number };
const LATER = TEST_NOW + 1000;
const OPEN = testUuid('open-round');
const [OPEN_ANNA, OPEN_VERA] = [testUuid('open-anna'), testUuid('open-vera')];
const mentor = { code: 'mentor', label: 'ментор' };

/**
 * Поток: первая неделя кончилась — Вера сказала об Анне и о неделе, Анна о
 * себе и о Вере-менторе; вторая идёт.
 */
const groupIn = async (open: (typeof sources)[number][1]) => {
  const { polisId, school, setNow } = await open();
  const first = roundIn(polisId);
  const aboutMentor = { code: 'mentor', about: 'people', questions: [words] };
  const [mentors, students] = first.sheets as [object, { parts: object[] }];
  const [byVera, byAnna] = first.asked as [object, object];
  const week = {
    ...first,
    sheets: [mentors, { ...students, parts: [...students.parts, aboutMentor] }],
    asked: [
      byVera,
      { ...byAnna, people: { mentor: [{ personId: VERA, as: mentor }] } },
    ],
  };
  expectOk(await school.alone(M, 'openRound', week));
  const act = async (uc: string, input: object, uuid: string) =>
    expectOk(await school.ask(M, uc, input, uuid));
  for (const said of [aboutAnna, aboutWeek]) {
    await act('saveAnswer', { askedId: BY_VERA, ...said }, VERA);
  }
  const mine = { askedId: BY_ANNA, question: 'case' };
  const self = { ...mine, part: 'me', said: { words: 'Трудно' } };
  await act('saveAnswer', self, ANNA);
  const place = { ...mine, part: 'mentor', personId: VERA };
  await act('saveAnswer', { ...place, said: { words: 'Помогла' } }, ANNA);
  await act('finishAnswer', { askedId: BY_VERA }, VERA);
  await act('finishAnswer', { askedId: BY_ANNA }, ANNA);

  setNow(LATER);
  const second = {
    ...{ ...first, roundId: OPEN },
    occasion: { kind: 'week', key: 'w2', label: 'Вторая неделя' },
    asked: first.asked.map((each) => ({
      ...each,
      askedId: each.askedId === BY_VERA ? OPEN_VERA : OPEN_ANNA,
    })),
  };
  expectOk(await school.alone(M, 'openRound', second));
  await act('finishAnswer', { askedId: OPEN_VERA }, VERA);
  /** Экран читает любой, и гость. */
  const read = async (uc: string, input: object) =>
    expectOk(await school.ask(M, uc, input)) as Items;
  return { polisId, school, act, read };
};

describe.each(sources)('%s: экраны', (_name, open) => {
  it('человек отвечает: каждый отказ — своим кодом', async () => {
    const { polisId, school } = await open();
    const base = roundIn(polisId);
    const part = {
      ...{ code: 'people', about: 'people' },
      questions: [
        { ...steps, required: true },
        { ...words, showIf: [{ question: 'steps', options: ['never'] }] },
      ],
    };
    const round = {
      ...{ ...base, sheets: [{ code: 'mentor', parts: [part] }] },
      asked: base.asked.slice(0, 1),
    };
    expectOk(await school.alone(M, 'openRound', round));
    const askedId = BY_VERA;
    const place = { askedId, part: 'people', personId: ANNA };
    const send = (uc: string, input: object, uuid = VERA) =>
      school.ask(M, uc, input, uuid);
    const save = (question: string, said: object) =>
      send('saveAnswer', { ...place, question, said });

    expectErr(await send('getMyAnswer', { askedId }, ANNA), 'ANSWER_NOT_ASKED');
    const none = await save('steps', { options: ['sometimes'] });
    expectErr(none, 'ANSWER_NO_SUCH_OPTION');
    expectErr(await save('case', { words: 'Да' }), 'ANSWER_OFF_PATH');
    expectErr(await save('steps', { skipped: true }), 'ANSWER_REQUIRED');
    expectErr(await send('finishAnswer', { askedId }), 'ANSWER_NOT_WHOLE');
    expectOk(await save('steps', { options: ['always'] }));
    expectOk(await send('finishAnswer', { askedId }));
    const late = await save('steps', { options: ['never'] });
    expectErr(late, 'ROUND_CLOSED');
  });

  it('профиль и карточка студента: сказанное о нём и им о себе', async () => {
    const { polisId, read } = await groupIn(open);
    const about = { personIds: [ANNA], polisIds: [polisId] };
    const where = {
      ...{ roundId: ROUND, polisId, refs: { group: 'g1' } },
      occasion: roundIn(polisId).occasion,
      ...{ personId: ANNA, asked: 1, answered: 1 },
      ...{ finishedAt: TEST_NOW, closedAt: TEST_NOW },
    };
    const byVera = {
      ...{ ...where, askedId: BY_VERA, author: { personId: VERA } },
      as: { code: 'student', label: 'студент' },
      said: [
        {
          ...{ part: 'people', question: 'steps', text: 'Держит слово?' },
          options: [{ code: 'always', label: 'Всегда' }],
        },
      ],
    };
    const bySelf = {
      ...{ ...where, askedId: BY_ANNA, author: { personId: ANNA } },
      self: true,
      said: [
        {
          ...{ part: 'me', question: 'case', text: 'Как неделя?' },
          words: 'Трудно',
        },
      ],
    };
    expect(await read('listPersonAnswers', about)).toEqual({
      ...{ items: [byVera, bySelf], total: 2 },
    });
    const asCodes = ['student'];
    expect(await read('listPersonAnswers', { ...about, asCodes })).toEqual({
      ...{ items: [byVera], total: 1 },
    });
  });

  it('прочёл о себе: слово рядом, автор поправил и стёр — прежнее видно с днём', async () => {
    const { polisId, school, act, read } = await groupIn(open);
    const send = (uc: string, input: object, uuid: string) =>
      school.ask(M, uc, input, uuid);
    // Правка ответа в идущем круге не видна: ни новое, ни прежнее.
    const inOpen = { askedId: OPEN_VERA, ...aboutAnna };
    const running = await read('getRound', { roundId: OPEN });
    await act('reviseAnswer', inOpen, VERA);
    await act('eraseAnswer', { askedId: OPEN_VERA }, VERA);
    expect(await read('getRound', { roundId: OPEN })).toEqual(running);

    const round = { roundId: ROUND };
    const touched = { ...round, polisId, about: [ANNA], authorIds: [VERA] };
    const none = await send('eraseOwnWord', round, ANNA);
    expectErr(none, 'ROUND_NO_OWN_WORD');
    const early = await send('sayOwnWord', { roundId: OPEN, text: 'Я' }, ANNA);
    expectErr(early, 'ROUND_STILL_OPEN');
    const said = { ...round, text: 'Держу' };
    for (const changed of [true, false]) {
      expect(await act('sayOwnWord', said, ANNA)).toEqual({
        ...{ ...touched, changed },
      });
    }
    const never = { options: ['never'] };
    const revised = { askedId: BY_VERA, ...aboutAnna, said: never };
    for (const changed of [true, false]) {
      expect(await act('reviseAnswer', revised, VERA)).toEqual({
        ...{ ...touched, changed },
      });
    }
    const about = { personIds: [ANNA], asCodes: ['student'] };
    const word = { text: 'Держу', at: LATER };
    expect(await read('listPersonAnswers', about)).toMatchObject({
      items: [
        {
          ...{ revisedAt: LATER, ownWord: word },
          said: [
            {
              ...{ options: [{ code: 'never' }], at: LATER },
              previous: [{ options: [{ code: 'always' }], until: LATER }],
            },
          ],
        },
      ],
    });

    expect(await act('eraseAnswer', { askedId: BY_VERA }, VERA)).toEqual(
      touched,
    );
    expect(await act('eraseOwnWord', round, ANNA)).toEqual(touched);
    const late = await send('reviseAnswer', revised, VERA);
    expectErr(late, 'ANSWER_ERASED');
    const erased = { until: LATER, erased: true };
    const { said: always, ...place } = aboutAnna;
    const seen = await read('getRound', round);
    expect(seen).toMatchObject({
      answers: [
        {
          ...{ said: [], revisedAt: LATER, erasedAt: LATER },
          previous: [
            { ...place, said: always, until: LATER },
            { ...place, said: never, at: LATER, ...erased },
            { ...aboutWeek, ...erased },
          ],
        },
        {},
      ],
    });
    expect(seen).toHaveProperty('ownWords', [
      {
        ...{ personId: ANNA, at: LATER, erasedAt: LATER },
        previous: [{ text: 'Держу', at: LATER, ...erased }],
      },
    ]);
    expect(await read('listPersonAnswers', about)).toMatchObject({
      ...{ items: [{ said: [], erasedAt: LATER }], total: 1 },
    });
  });

  it('отзывы о школе: обо всех менторах сразу', async () => {
    const { read } = await groupIn(open);
    const input = { personIds: [VERA, ANNA], asCodes: ['mentor'] };
    expect(await read('listPersonAnswers', input)).toMatchObject({
      items: [
        {
          ...{ personId: VERA, as: mentor, author: { personId: ANNA } },
          said: [{ words: 'Помогла' }],
        },
      ],
      total: 1,
    });
  });

  it('карточка потока: сколько ответили, а о каждом — когда круг закрыт', async () => {
    const { polisId, read } = await groupIn(open);
    const page = await read('listRounds', { polisIds: [polisId] });
    expect(page).toMatchObject({
      items: [
        { roundId: OPEN, asked: 2, answered: 0 },
        {
          ...{ roundId: ROUND, asked: 2, answered: 2, closed: { by: 'all' } },
          about: [
            { personId: ANNA, asked: 1, answered: 1 },
            { personId: VERA, asked: 1, answered: 1 },
          ],
        },
      ],
      total: 2,
    });
    const input = { polisIds: [polisId], limit: 1 };
    const start = await read('listRounds', input);
    expect(start).toEqual({ items: page.items.slice(0, 1), total: 2, next: 1 });
    const rest = await read('listRounds', { ...input, offset: start.next });
    expect(rest).toEqual({ items: page.items.slice(1), total: 2 });
    expect(page.items[0]).not.toHaveProperty('about');
    expect(page.items[0]).not.toHaveProperty('closed');
  });

  it('«Моя учёба», «Мои потоки», курс: что открыто мне и закончил ли я', async () => {
    const { read } = await groupIn(open);
    const mine = async (askedPersonId: string) => {
      const input = { app: SCHOOL, askedPersonId, open: true };
      return (await read('listRounds', input)).items.map((each) => each.mine);
    };
    expect(await mine(VERA)).toEqual([
      [{ askedId: OPEN_VERA, finishedAt: LATER }],
    ]);
    expect(await mine(ANNA)).toEqual([[{ askedId: OPEN_ANNA }]]);
  });

  it('заявка: круг — по человеку и поводу, дальше — целиком', async () => {
    const { read } = await groupIn(open);
    const about = { askedPersonId: ANNA, kind: 'week', keys: ['w1'] };
    const { items, total } = await read('listRounds', about);
    expect(total).toBe(1);
    const roundId = items[0]?.roundId;
    expect(roundId).toBe(ROUND);
    expect(await read('getRound', { roundId: ROUND })).toMatchObject({
      answers: [{ askedId: BY_VERA }, { askedId: BY_ANNA }],
    });
  });

  it('напоминания: кто не закончил — одним вызовом', async () => {
    const { school } = await groupIn(open);
    const res = await school.alone(M, 'listRoundProgress', {});
    expect(expectOk(res)).toMatchObject({
      items: [
        {
          roundId: OPEN,
          asked: [
            { askedId: OPEN_VERA, state: 'finished' },
            { askedId: OPEN_ANNA, state: 'new' },
          ],
        },
      ],
    });
  });

  it('круг закрыт, а весть не пришла: закрытые позже прошлого раза', async () => {
    const { read, act } = await groupIn(open);
    const since = { app: SCHOOL, closedAfter: TEST_NOW };
    expect(await read('listRounds', since)).toEqual({ items: [], total: 0 });
    await act('finishAnswer', { askedId: OPEN_ANNA }, ANNA);
    expect(await read('listRounds', since)).toMatchObject({
      ...{ items: [{ roundId: OPEN, closed: { at: LATER } }], total: 1 },
    });
  });
});
