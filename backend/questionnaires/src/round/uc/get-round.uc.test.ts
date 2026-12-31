import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  BY_MENTOR,
  BY_STUDENT,
  MENTOR,
  marks,
  mentorSays,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  STUDENT,
  studentSays,
  T0,
  T1,
  T2,
  thanks,
  thanksInput,
} from '../../questionnaires.fixture';

const GUEST = new GuestCaller();
let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const always = {
  ...{ roundId: ROUND, app: SCHOOL, polisId: POLIS, openedAt: T0 },
  ...{ occasion: openInput.occasion, refs: { group: 'g1' } },
  sheets: openInput.sheets,
};
const mentorRow = {
  ...{ askedId: BY_MENTOR, personId: MENTOR, sheet: 'mentor' },
  people: openInput.asked[0]?.people,
};
const { askedId: _, ...mentorSaid } = mentorSays;

describe('GetRoundUc', () => {
  it('открыт: только счёт — ни слов, ни кого спросили, ни кто закончил', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    // Черновик — ещё не ответ.
    const draft = expectOk(await stand.round(GUEST));
    expect(draft).toEqual({ ...always, asked: 2, answered: 0 } as never);
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    for (const caller of [GUEST, as(STUDENT), as(MENTOR)]) {
      expect(expectOk(await stand.round(caller))).toEqual({
        ...{ ...always, asked: 2, answered: 1 },
      } as never);
    }
  });

  it('закрыт: каждый спрошенный и его слова — всем одинаково', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    for (const caller of [GUEST, as(MENTOR)]) {
      expect(expectOk(await stand.round(caller))).toEqual({
        ...{ ...always, asked: 2, answered: 1 },
        closed: { by: 'all', at: T1 },
        answers: [
          { ...mentorRow, finishedAt: T1, answered: true, said: [mentorSaid] },
          {
            ...{ askedId: BY_STUDENT, personId: STUDENT, sheet: 'student' },
            ...{ finishedAt: T1, answered: false, said: [] },
          },
        ],
        ownWords: [],
      } as never);
    }
  });

  it('закрыт: видно сказанное об отмеченных, и добавленных тоже; пропусков нет', async () => {
    stand = new QuestionnairesStand();
    expectOk(await stand.open(thanksInput));
    expectOk(await stand.mark(marks(ALIEN, STUDENT), as(MENTOR)));
    const week = { askedId: BY_MENTOR, part: 'week' };
    const late = {
      ...{ ...week, question: 'late' },
      said: { options: ['yes'], clarify: { yes: 'Дважды' } },
    };
    const skipped = { skipped: true } as const;
    for (const each of [
      thanks(STUDENT, 'За чай'),
      thanks(ALIEN, 'За ключи'),
      { ...week, question: 'case', said: skipped },
      late,
    ]) {
      expectOk(await stand.save(each, as(MENTOR)));
    }
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const { answers } = expectOk(await stand.round(GUEST));
    expect(answers?.[0]?.said).toEqual(
      [thanks(ALIEN, 'За ключи'), thanks(STUDENT, 'За чай'), late].map(
        ({ askedId: _, ...said }) => said,
      ) as never,
    );
    expect(JSON.stringify(answers)).not.toContain('skipped');
  });

  it.each([
    ['до прогона', false],
    ['после прогона', true],
  ])(
    'срок вышел, %s: закрыт мигом срока, черновик не раскрыт',
    async (_name, isSettled) => {
      stand = new QuestionnairesStand();
      expectOk(await stand.open({ ...openInput, expiresAt: T1 }));
      expectOk(await stand.save(studentSays, as(STUDENT)));
      expectOk(await stand.save(mentorSays, as(MENTOR)));
      expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
      stand.ctx.setNow(T1 - 1);
      const open = { ...always, expiresAt: T1, asked: 2, answered: 1 };
      expect(expectOk(await stand.round(GUEST))).toEqual(open as never);

      stand.ctx.setNow(T2);
      if (isSettled) await stand.settle();
      const seen = expectOk(await stand.round(GUEST));
      expect(seen).toEqual({
        ...{ ...open, closed: { by: 'expired', at: T1 }, ownWords: [] },
        answers: [
          { ...mentorRow, finishedAt: T0, answered: true, said: [mentorSaid] },
          {
            ...{ askedId: BY_STUDENT, personId: STUDENT, sheet: 'student' },
            ...{ answered: false, said: [] },
          },
        ],
      } as never);
      const mine = expectOk(await stand.mine(BY_STUDENT, as(STUDENT)));
      expect(mine.round.closed).toEqual({ by: 'expired', at: T1 });
    },
  );

  it('ведущая записала слова двоих: виден автор; счёт — по тому, чьи слова', async () => {
    const [mentor, student] = openInput.asked;
    if (!mentor || !student) throw new Error('строк нет');
    const byHand = (name: string, personId?: string) => ({
      ...{ ...student, askedId: testUuid(name), personId: MENTOR },
      wordsOf: { name, ...(personId && { personId }) },
    });
    const told = [byHand('Гульнара'), byHand('Асель', STUDENT)];
    stand = new QuestionnairesStand();
    expectOk(await stand.open({ ...openInput, asked: [...told, student] }));
    const { askedId: _, ...said } = studentSays;
    for (const { askedId } of told) {
      expectOk(await stand.save({ ...said, askedId }, as(MENTOR)));
      const mine = expectOk(await stand.mine(askedId, as(MENTOR)));
      const by = told.find((each) => each.askedId === askedId);
      expect(mine.wordsOf).toEqual(by?.wordsOf);
      expectOk(await stand.finish(askedId, as(MENTOR)));
    }
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const seen = expectOk(await stand.round(GUEST));
    // Асель — она же студент: человек один, хотя строк две.
    expect(seen).toMatchObject({ asked: 2, answered: 2 });
    expect(seen.answers?.map(({ wordsOf }) => wordsOf)).toEqual([
      ...told.map(({ wordsOf }) => wordsOf),
      undefined,
    ]);
  });

  it('персональный: метка во всех чтениях, слова — как у любого круга', async () => {
    const roundId = testUuid('personal');
    const [askedId, other] = [testUuid('personal-m'), testUuid('personal-s')];
    const input = {
      ...{ ...openInput, roundId, personal: true as const },
      occasion: { ...openInput.occasion, key: 'personal' },
      asked: openInput.asked.map((each, at) => ({
        ...{ ...each, askedId: at === 0 ? askedId : other },
      })),
    };
    expectOk(await stand.open(input));
    const mark = { personal: true };
    const { items: going } = expectOk(await stand.progress());
    expect(going.find((each) => each.roundId === roundId)).toMatchObject(mark);
    const mine = expectOk(await stand.mine(askedId, as(MENTOR)));
    expect(mine.round).toMatchObject(mark);

    expectOk(await stand.save({ ...mentorSays, askedId }, as(MENTOR)));
    expectOk(await stand.finish(askedId, as(MENTOR)));
    expectOk(await stand.finish(other, as(STUDENT)));
    expect(expectOk(await stand.round(GUEST, roundId))).toMatchObject({
      ...{ ...mark, answers: [{ said: [mentorSaid] }, { said: [] }] },
    });
    const listed = expectOk(await stand.rounds({ open: false }));
    expect(listed.items).toMatchObject([{ roundId, ...mark }]);
    const about = expectOk(await stand.about({ personIds: [STUDENT] }));
    expect(about.items).toMatchObject([{ roundId, ...mark }]);
  });

  it('персональный: метка цела после правки, своего слова и стирания', async () => {
    stand = new QuestionnairesStand();
    expectOk(await stand.open({ ...openInput, personal: true }));
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const marked = async () =>
      expect(expectOk(await stand.round(GUEST)).personal).toBe(true);
    expectOk(
      await stand.revise(
        { ...mentorSays, said: { options: ['never'] } },
        as(MENTOR),
      ),
    );
    await marked();
    expectOk(await stand.sayOwn('Согласна', as(STUDENT)));
    await marked();
    expectOk(await stand.erase(BY_MENTOR, as(MENTOR)));
    await marked();
  });

  it('обычный: ключа personal нет ни в одном чтении', async () => {
    const going = expectOk(await stand.progress());
    const mine = expectOk(await stand.mine(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const listed = expectOk(await stand.rounds({ open: false }));
    const about = expectOk(await stand.about({ personIds: [STUDENT] }));
    const all = [...going.items, mine.round, ...listed.items, ...about.items];
    expect(all).toHaveLength(4);
    for (const each of all) expect(each).not.toHaveProperty('personal');
  });

  it('круга нет — ROUND_NOT_FOUND', async () => {
    const res = await stand.round(GUEST, POLIS);
    expect(expectErr(res, 'ROUND_NOT_FOUND').payload).toEqual({
      roundId: POLIS,
    });
  });
});
