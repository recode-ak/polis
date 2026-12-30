import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  GUEST,
  MENTOR,
  marks,
  mentorSays,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SECOND,
  STUDENT,
  studentSays,
  T1,
  T2,
  thanks,
  thanksInput,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const { askedId: _, said: __, ...steps } = mentorSays;
const T3 = T2 + 60_000;
const always = { options: ['always'] };
const never = { options: ['never'] };
const other = { ...mentorSays, said: never };
const skipped = { skipped: true } as const;
const touched = {
  ...{ roundId: ROUND, polisId: POLIS },
  ...{ about: [STUDENT], authorIds: [MENTOR] },
};
const personIds = [STUDENT];
const done = async (askedId: string, who: string) =>
  expectOk(await stand.finish(askedId, as(who)));
const answersIn = async () => expectOk(await stand.round(GUEST)).answers;
const listed = async () => expectOk(await stand.about({ personIds }));

describe('ReviseAnswerUc', () => {
  it('до конца круга не видно ничего, после — нынешнее, прежнее и дни', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    await done(BY_MENTOR, MENTOR);
    const before = expectOk(await stand.round(GUEST));
    stand.ctx.setNow(T2);
    const res = expectOk(await stand.revise(other, behind(MENTOR)));
    expect(res).toEqual({ ...touched, changed: true });
    expect(expectOk(await stand.round(GUEST))).toEqual(before);
    expect(await listed()).toMatchObject({ items: [], total: 0 });

    await done(BY_STUDENT, STUDENT);
    expect((await answersIn())?.[0]).toMatchObject({
      ...{ finishedAt: T1, answered: true, revisedAt: T2 },
      said: [{ ...steps, said: never, at: T2 }],
      previous: [{ ...steps, said: always, until: T2 }],
    });
    expect((await answersIn())?.[0]?.previous?.[0]).not.toHaveProperty('at');
    const { items } = await listed();
    expect(items).toMatchObject([
      {
        revisedAt: T2,
        said: [
          {
            ...{ options: [{ code: 'never', label: 'Никогда' }], at: T2 },
            previous: [
              { options: [{ code: 'always', label: 'Всегда' }], until: T2 },
            ],
          },
        ],
      },
    ]);
    expect(items[0]?.said[0]?.previous?.[0]).not.toHaveProperty('at');

    // Вторая правка: прежнее уходит со своим днём.
    stand.ctx.setNow(T3);
    expectOk(await stand.revise(mentorSays, as(MENTOR)));
    expect((await answersIn())?.[0]?.previous?.[1]).toEqual({
      ...{ ...steps, said: never, at: T2, until: T3 },
    } as never);
    const [told] = (await listed()).items[0]?.said ?? [];
    expect(told).toMatchObject({
      ...{ at: T3, previous: [{ until: T2 }, { at: T2, until: T3 }] },
    });
  });

  it('повтор — changed: false, о ком и кто те же, записи нет', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    await done(BY_MENTOR, MENTOR);
    const versions = async () => [
      (await stand.roundRepo.findById(ROUND))?.version,
      (await stand.answerRepo.findById(BY_MENTOR))?.version,
    ];
    const before = await versions();
    const res = expectOk(await stand.revise(mentorSays, as(MENTOR)));
    expect(res).toEqual({ ...touched, changed: false });
    expect(await versions()).toEqual(before);
  });

  it('пропустил, а правкой сказал — запись есть, счёт прежний', async () => {
    expectOk(await stand.save({ ...mentorSays, said: skipped }, as(MENTOR)));
    await done(BY_MENTOR, MENTOR);
    // Студент не сохранял ничего: записи ответа ещё нет.
    await done(BY_STUDENT, STUDENT);
    const counts = async () => {
      const { asked, answered } = expectOk(await stand.round(GUEST));
      const { items } = expectOk(await stand.rounds());
      return { asked, answered, items };
    };
    const before = await counts();
    expect(before.answered).toBe(0);
    expect(await listed()).toMatchObject({ total: 0 });

    stand.ctx.setNow(T2);
    expectOk(await stand.revise(mentorSays, as(MENTOR)));
    const own = expectOk(await stand.revise(studentSays, as(STUDENT)));
    expect(own).toMatchObject({ about: [STUDENT], authorIds: [STUDENT] });
    expect(await counts()).toEqual(before);
    const page = await listed();
    expect(page.total).toBe(2);
    expect(page.items).toMatchObject([
      { askedId: BY_MENTOR, asked: 1, answered: 0, revisedAt: T2 },
      { askedId: BY_STUDENT, self: true, revisedAt: T2 },
    ]);
    // Впервые сказал правкой: с какого дня — видно.
    expect(page.items[0]?.said).toMatchObject([{ at: T2 }]);
    expect(page.items[0]?.said[0]).not.toHaveProperty('previous');
    expect((await answersIn())?.[0]).toMatchObject({ answered: false });
  });

  it('снял — в списке вопрос с одним прежним; сказал снова — оба дня', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    await done(BY_MENTOR, MENTOR);
    await done(BY_STUDENT, STUDENT);
    const off = { ...mentorSays, said: null };
    expect(expectOk(await stand.revise(off, as(MENTOR)))).toEqual({
      ...{ ...touched, changed: true },
    });
    const { items, total } = await listed();
    expect(total).toBe(1);
    const [told] = items[0]?.said ?? [];
    expect(told).toMatchObject({ question: 'steps', previous: [{}] });
    expect(told).not.toHaveProperty('options');
    expect(told).not.toHaveProperty('at');
    expect((await answersIn())?.[0]?.said).toEqual([]);
  });

  it('полис закрыт или пропал — правке не мешает', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    await done(BY_MENTOR, MENTOR);
    await done(BY_STUDENT, STUDENT);
    stand.polisClosed = true;
    expectOk(await stand.revise(other, as(MENTOR)));
    stand.polisLost = true;
    expectOk(await stand.revise(mentorSays, as(MENTOR)));
  });

  it('не закончил — ANSWER_NOT_FINISHED, и когда срок вышел', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectErr(await stand.revise(other, as(MENTOR)), 'ANSWER_NOT_FINISHED');
    expectOk(await stand.close());
    expectErr(await stand.revise(other, as(MENTOR)), 'ANSWER_NOT_FINISHED');
  });

  it('чужая строка, чужое приложение, без человека, гость — нельзя', async () => {
    await done(BY_MENTOR, MENTOR);
    expectErr(await stand.revise(other, as(STUDENT)), 'ANSWER_NOT_ASKED');
    const lost = { ...other, askedId: ROUND };
    expectErr(await stand.revise(lost, as(MENTOR)), 'ANSWER_NOT_ASKED');
    for (const app of ['u7-dev', null]) {
      const res = await stand.revise(other, as(MENTOR), app);
      expectErr(res, 'ACCESS_DENIED');
    }
    expectErr(await stand.revise(other, ALONE), 'ACCESS_DENIED');
    expectErr(await stand.revise(other, GUEST), 'UNAUTHORIZED');
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('обязательный не снять, человека не добавить; отказ ничего не пишет', async () => {
    stand = new QuestionnairesStand();
    expectOk(await stand.open(thanksInput));
    expectOk(await stand.mark(marks(STUDENT), as(MENTOR)));
    const said = thanks(STUDENT, 'За чай');
    expectOk(await stand.save(said, as(MENTOR)));
    await done(BY_MENTOR, MENTOR);
    const off = { ...said, said: null };
    expectErr(await stand.revise(off, as(MENTOR)), 'ANSWER_REQUIRED');
    const alien = thanks(SECOND, 'И тебе');
    expectErr(await stand.revise(alien, as(MENTOR)), 'ANSWER_OFF_PATH');
    const answer = await stand.answerRepo.findById(BY_MENTOR);
    expect(answer?.previous).toEqual([]);
  });

  it('слова записал ведущий: правит он, автор — чьи слова', async () => {
    const [mentor] = openInput.asked;
    if (!mentor) throw new Error('строки нет');
    const wordsOf = { name: 'Гульнара', personId: SECOND };
    stand = new QuestionnairesStand();
    const asked = [{ ...mentor, wordsOf }];
    expectOk(await stand.open({ ...openInput, asked }));
    await done(BY_MENTOR, MENTOR);
    const res = expectOk(await stand.revise(other, as(MENTOR)));
    expect(res.authorIds).toEqual([SECOND]);
    expectErr(await stand.revise(other, as(SECOND)), 'ANSWER_NOT_ASKED');
  });
});
