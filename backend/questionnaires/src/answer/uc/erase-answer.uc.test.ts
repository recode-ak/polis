import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  GUEST,
  MENTOR,
  mentorSays,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  STUDENT,
  studentSays,
  T1,
  T2,
} from '../../questionnaires.fixture';

const T3 = T2 + 1000;
let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open({ ...openInput, expiresAt: T3 }));
  stand.ctx.setNow(T1);
});

const { askedId: _, said: __, ...steps } = mentorSays;
const always = { options: ['always'] };
const never = { options: ['never'] };
const touched = {
  ...{ roundId: ROUND, polisId: POLIS },
  ...{ about: [STUDENT], authorIds: [MENTOR] },
};
const personIds = [STUDENT];

describe('EraseAnswerUc', () => {
  it('до конца круга метки не видно; после — день, прежнее, запись и счёт', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    const other = { ...mentorSays, said: never };
    expectOk(await stand.revise(other, as(MENTOR)));
    const before = expectOk(await stand.round(GUEST));
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.erase(BY_MENTOR, as(MENTOR)))).toEqual(touched);
    expect(expectOk(await stand.round(GUEST))).toEqual(before);

    stand.ctx.setNow(T3);
    const seen = expectOk(await stand.round(GUEST));
    expect(seen).toMatchObject({ asked: 2, answered: 1 });
    const [answer] = seen.answers ?? [];
    expect(answer).toMatchObject({ answered: true, said: [] });
    expect([answer?.revisedAt, answer?.erasedAt]).toEqual([T1, T2]);
    expect(answer?.previous).toEqual([
      { ...steps, said: always, until: T1 },
      { ...steps, said: never, at: T1, until: T2, erased: true },
    ] as never);
    const page = expectOk(await stand.about({ personIds }));
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      ...{ askedId: BY_MENTOR, personId: STUDENT, author: {} },
      ...{ said: [], erasedAt: T2, finishedAt: T1, answered: 1 },
    });
  });

  it('повтор — то же, день прежний; дальше не правят; сам видит, что стёр', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    // Полис закрыт или пропал — не мешает.
    stand.polisClosed = true;
    stand.polisLost = true;
    expectOk(await stand.erase(BY_MENTOR, as(MENTOR)));
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.erase(BY_MENTOR, as(MENTOR)))).toEqual(touched);
    const res = await stand.revise(mentorSays, as(MENTOR));
    expect(expectErr(res, 'ANSWER_ERASED').payload).toEqual({ erasedAt: T1 });
    const { answer } = expectOk(await stand.mine(BY_MENTOR, as(MENTOR)));
    expect(answer).toMatchObject({ state: 'finished', erasedAt: T1 });
    expect(answer.steps.some(({ said }) => said)).toBe(false);
  });

  it('черновик — только после конца круга, и другим он так и не виден', async () => {
    expectOk(await stand.save(studentSays, as(STUDENT)));
    const early = await stand.erase(BY_STUDENT, as(STUDENT));
    expectErr(early, 'ANSWER_NOT_FINISHED');
    stand.ctx.setNow(T3);
    const before = expectOk(await stand.round(GUEST));
    expect(expectOk(await stand.erase(BY_STUDENT, as(STUDENT)))).toEqual({
      ...{ ...touched, about: [], authorIds: [STUDENT] },
    });
    expect(expectOk(await stand.round(GUEST))).toEqual(before);
    expect(expectOk(await stand.about({ personIds }))).toMatchObject({
      total: 0,
    });
    const { answer } = expectOk(await stand.mine(BY_STUDENT, as(STUDENT)));
    expect(answer.erasedAt).toBe(T3);
  });

  it('не сохранял ничего — стирать нечего, ответа не заводит', async () => {
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expect(expectOk(await stand.erase(BY_MENTOR, as(MENTOR)))).toEqual({
      ...{ ...touched, about: [] },
    });
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('чужая строка, чужое приложение, без человека, гость — нельзя', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectErr(await stand.erase(BY_MENTOR, as(STUDENT)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.erase(ROUND, as(MENTOR)), 'ANSWER_NOT_ASKED');
    for (const app of ['u7-dev', null]) {
      const res = await stand.erase(BY_MENTOR, as(MENTOR), app);
      expectErr(res, 'ACCESS_DENIED');
    }
    expectErr(await stand.erase(BY_MENTOR, ALONE), 'ACCESS_DENIED');
    expectErr(await stand.erase(BY_MENTOR, GUEST), 'UNAUTHORIZED');
    const answer = await stand.answerRepo.findById(BY_MENTOR);
    expect(answer?.said).toHaveLength(1);
  });
});
