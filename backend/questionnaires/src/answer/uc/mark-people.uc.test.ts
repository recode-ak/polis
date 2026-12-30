import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  MENTOR,
  marks,
  QuestionnairesStand,
  ROUND,
  SECOND,
  STUDENT,
  T1,
  T2,
  thanks,
  thanksInput,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open(thanksInput));
  stand.ctx.setNow(T1);
});

const LOST = testUuid('lost');
const kept = async () =>
  (await stand.answerRepo.findById(BY_MENTOR))?.picked.thanks;
/** О ком спросили сервис людей, по разам. */
const askedAbout = () =>
  stand.users.received.map(
    ({ input }) => (input as { userIds: string[] }).userIds,
  );

describe('MarkPeopleUc', () => {
  it('отмечает и отвечает ходом; о людях из списка сервис не спрашивает', async () => {
    const res = await stand.mark(marks(SECOND, STUDENT), as(MENTOR));
    const ofThanks = { part: 'thanks', question: 'for', state: 'empty' };
    expect(expectOk(res)).toEqual({
      ...{ state: 'started', lastSavedAt: T1, left: 4 },
      picked: { thanks: [SECOND, STUDENT] },
      steps: [
        { part: 'thanks', state: 'answered' },
        { ...ofThanks, personId: SECOND },
        { ...ofThanks, personId: STUDENT },
        { part: 'week', question: 'case', state: 'empty' },
        { part: 'week', question: 'late', state: 'empty' },
      ],
    } as never);
    expect(askedAbout()).toEqual([]);
    const mine = expectOk(await stand.mine(BY_MENTOR, as(MENTOR)));
    expect(mine.answer).toEqual(expectOk(res));
  });

  it('повтор ничего не пишет; снял — сказанное о нём снято', async () => {
    expectOk(await stand.mark(marks(STUDENT, SECOND), behind(MENTOR)));
    expectOk(await stand.save(thanks(STUDENT, 'За чай'), as(MENTOR)));
    stand.ctx.setNow(T2);
    const again = await stand.mark(marks(STUDENT, SECOND), as(MENTOR));
    expect(expectOk(again)).toMatchObject({ lastSavedAt: T1, left: 3 });
    const less = expectOk(await stand.mark(marks(SECOND), as(MENTOR)));
    expect(less).toMatchObject({ lastSavedAt: T2, left: 3 });
    const answer = await stand.answerRepo.findById(BY_MENTOR);
    expect(answer?.said).toEqual([]);
  });

  it('добавленного спрашивает у сервиса людей, и только раз', async () => {
    expectOk(await stand.mark(marks(STUDENT, ALIEN), as(MENTOR)));
    expect(askedAbout()).toEqual([[ALIEN]]);
    // Уже отмечен: сервис замолчал, а отметить другого можно.
    stand.known = undefined;
    expectOk(await stand.mark(marks(ALIEN, SECOND), as(MENTOR)));
    expect(askedAbout()).toHaveLength(1);
    expect(await kept()).toEqual([ALIEN, SECOND]);
  });

  it('незнакомый сервису — ANSWER_PERSON_UNKNOWN, прежнее цело', async () => {
    expectOk(await stand.mark(marks(STUDENT), as(MENTOR)));
    const res = await stand.mark(marks(ALIEN, LOST, ROUND), as(MENTOR));
    expect(expectErr(res, 'ANSWER_PERSON_UNKNOWN').payload).toEqual({
      personId: LOST,
    });
    expect(await kept()).toEqual([STUDENT]);
  });

  it('сервис молчит или сломан — отказ, ничего не записано', async () => {
    stand.known = undefined;
    const res = await stand.mark(marks(ALIEN), as(MENTOR));
    expect(expectErr(res, 'SERVICE_UNAVAILABLE').payload).toMatchObject({
      service: 'user',
    });
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    const broken = await stand.mark(marks(ALIEN), as(MENTOR));
    expectErr(broken, 'SERVER_INTERNAL');
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('добавлять нельзя — ANSWER_CANNOT_ADD, и сервис не спрошен', async () => {
    stand = new QuestionnairesStand();
    const [mentor, ...others] = thanksInput.sheets;
    const [part, ...parts] = mentor?.parts ?? [];
    if (!mentor || !part) throw new Error('части нет');
    const { canAdd: _, ...closed } = part;
    const sheets = [{ ...mentor, parts: [closed, ...parts] }, ...others];
    expectOk(await stand.open({ ...thanksInput, sheets }));
    const res = await stand.mark(marks(STUDENT, ALIEN), as(MENTOR));
    expect(expectErr(res, 'ANSWER_CANNOT_ADD').payload).toEqual({
      personId: ALIEN,
    });
    expect(askedAbout()).toEqual([]);
  });

  it('не к месту — ANSWER_OFF_PATH; дважды одного — INPUT_VALIDATION', async () => {
    const off = { ...marks(ALIEN), part: 'week' };
    expectErr(await stand.mark(off, as(MENTOR)), 'ANSWER_OFF_PATH');
    const twice = await stand.mark(marks(STUDENT, STUDENT), as(MENTOR));
    expectErr(twice, 'INPUT_VALIDATION');
    expect(askedAbout()).toEqual([]);
  });

  it('чужая строка и незнакомая — ANSWER_NOT_ASKED', async () => {
    const lost = { ...marks(), askedId: ROUND };
    expectErr(await stand.mark(lost, as(MENTOR)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.mark(marks(), as(STUDENT)), 'ANSWER_NOT_ASKED');
  });

  it('отказы — по порядку: строка, приложение, человек, круг, «Готово», место, список, сервис', async () => {
    const [far, stranger] = ['u7-dev', as(STUDENT)];
    const off = { ...marks(LOST), part: 'week' };
    const lost = { ...off, askedId: ROUND };
    expectErr(await stand.mark(lost, stranger, far), 'ANSWER_NOT_ASKED');
    expectErr(await stand.mark(off, stranger, far), 'ACCESS_DENIED');
    expectErr(await stand.mark(off, stranger), 'ANSWER_NOT_ASKED');
    expectErr(await stand.mark(off, as(MENTOR)), 'ANSWER_OFF_PATH');
    expectErr(
      await stand.mark(marks(LOST), as(MENTOR)),
      'ANSWER_PERSON_UNKNOWN',
    );

    expectOk(await stand.mark(marks(), as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectErr(await stand.mark(off, as(MENTOR)), 'ANSWER_FINISHED');
    expectOk(await stand.close());
    expectErr(await stand.mark(off, as(MENTOR)), 'ROUND_CLOSED');
    expectErr(await stand.mark(off, stranger), 'ANSWER_NOT_ASKED');
    expectErr(await stand.mark(off, stranger, far), 'ACCESS_DENIED');
  });

  it('не из приложения круга, без человека, гость — нельзя', async () => {
    for (const app of ['u7-dev', 'cli', null]) {
      const res = await stand.mark(marks(), as(MENTOR), app);
      expectErr(res, 'ACCESS_DENIED');
    }
    expectErr(await stand.mark(marks(), ALONE), 'ACCESS_DENIED');
    expectErr(await stand.mark(marks(), new GuestCaller()), 'UNAUTHORIZED');
    expect(await stand.answerRepo.checkRecords()).toBe(0);
  });

  it('после «Готово» — ANSWER_FINISHED, после конца круга — ROUND_CLOSED', async () => {
    expectOk(await stand.mark(marks(), as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    // Свои отказы — раньше вопроса о добавленном.
    const more = marks(ALIEN);
    expectErr(await stand.mark(more, as(MENTOR)), 'ANSWER_FINISHED');
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    expectErr(await stand.mark(more, as(MENTOR)), 'ROUND_CLOSED');
    expect(askedAbout()).toEqual([]);
  });
});
