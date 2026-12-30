import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALIEN,
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  MENTOR,
  marks,
  mentorSays,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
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
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
});

const closed = {
  name: 'questionnaires.round.closed',
  payload: { app: SCHOOL, roundId: ROUND, polisId: POLIS },
};

describe('FinishAnswerUc', () => {
  it('«Готово» закрывает свою задачу исходом done; последнее — круг, весть одна', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expect(expectOk(await stand.finish(BY_MENTOR, as(MENTOR)))).toEqual({
      ...{ roundClosed: false, answered: true },
    });
    expect([...stand.tasks.keys()]).toEqual([BY_STUDENT]);
    expect(await stand.taskStates()).toEqual(['closed', 'open']);
    expect(await stand.notices()).toEqual([]);

    stand.ctx.setNow(T2);
    // Ничего не сказал — тоже закончил, но в «ответили» не входит.
    const last = await stand.finish(BY_STUDENT, behind(STUDENT));
    expect(expectOk(last)).toEqual({ roundClosed: true, answered: false });
    expect(stand.tasks.size).toBe(0);
    expect(stand.outcomes).toEqual(['done', 'done']);
    expect(await stand.notices()).toEqual([closed]);
  });

  it('повтор отвечает то же и в закрытом круге; ни записи, ни вести', async () => {
    expectOk(await stand.save(mentorSays, as(MENTOR)));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    const before = await stand.roundRepo.findById(ROUND);
    const { length } = stand.projects.received;
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.finish(BY_MENTOR, as(MENTOR)))).toEqual({
      ...{ roundClosed: true, answered: true },
    });
    expect(expectOk(await stand.finish(BY_STUDENT, as(STUDENT)))).toEqual({
      ...{ roundClosed: true, answered: false },
    });
    const after = await stand.roundRepo.findById(ROUND);
    expect(after?.version).toBe(before?.version as number);
    expect(stand.projects.received).toHaveLength(length);
    expect(await stand.notices()).toEqual([closed]);
  });

  it('строки нет или она чужая — ANSWER_NOT_ASKED', async () => {
    expectErr(await stand.finish(ROUND, as(MENTOR)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.finish(BY_MENTOR, as(STUDENT)), 'ANSWER_NOT_ASKED');
    expectErr(await stand.finish(BY_MENTOR, as(ALIEN)), 'ANSWER_NOT_ASKED');
  });

  it.each(['u7-dev', 'cli', null])(
    'не из приложения круга (%p) — ACCESS_DENIED',
    async (app) => {
      const res = await stand.finish(BY_MENTOR, as(MENTOR), app);
      expectErr(res, 'ACCESS_DENIED');
      expect(stand.tasks.size).toBe(2);
    },
  );

  it('приложение без человека за него не заканчивает', async () => {
    expectErr(await stand.finish(BY_MENTOR, ALONE), 'ACCESS_DENIED');
  });

  it('круг закрыт, а этот не закончил — ROUND_CLOSED', async () => {
    expectOk(await stand.close());
    const res = await stand.finish(BY_MENTOR, as(MENTOR));
    expect(expectErr(res, 'ROUND_CLOSED').payload).toEqual({
      ...{ by: 'app', closedAt: T1 },
    });
  });
});

describe('FinishAnswerUc: полнота', () => {
  beforeEach(async () => {
    stand = new QuestionnairesStand();
    expectOk(await stand.open(thanksInput));
    stand.ctx.setNow(T1);
  });
  const lack = async () => {
    const res = await stand.finish(BY_MENTOR, as(MENTOR));
    return expectErr(res, 'ANSWER_NOT_WHOLE').payload as unknown;
  };

  it('не решил, о ком, или не сказал обязательное — назван первый', async () => {
    expect(await lack()).toEqual({ part: 'thanks' });
    expectOk(await stand.mark(marks(STUDENT, SECOND), as(MENTOR)));
    expectOk(await stand.save(thanks(STUDENT, 'За чай'), as(MENTOR)));
    expect(await lack()).toEqual({
      ...{ part: 'thanks', personId: SECOND, question: 'for' },
    });
    // Ничего не записано: задачи и круг на месте.
    expect(stand.tasks.size).toBe(2);
    expectOk(await stand.save(thanks(SECOND, 'За шутки'), as(MENTOR)));
    expect(expectOk(await stand.finish(BY_MENTOR, as(MENTOR)))).toEqual({
      ...{ roundClosed: false, answered: true },
    });
  });

  it('«никого» — можно, и ответом это не считается', async () => {
    expectOk(await stand.mark(marks(), as(MENTOR)));
    expect(expectOk(await stand.finish(BY_MENTOR, as(MENTOR)))).toEqual({
      ...{ roundClosed: false, answered: false },
    });
  });

  it('круг закрыт — ROUND_CLOSED, а не «не полон»', async () => {
    expectOk(await stand.close());
    expectErr(await stand.finish(BY_MENTOR, as(MENTOR)), 'ROUND_CLOSED');
  });
});

describe('FinishAnswerUc: срок', () => {
  const due = async () => {
    stand = new QuestionnairesStand();
    expectOk(await stand.open({ ...openInput, expiresAt: T1 }));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
  };
  const expired = { by: 'expired', closedAt: T1 } as const;

  it.each([
    ['до прогона', false],
    ['после прогона', true],
  ])(
    'последнее «Готово» в самый миг срока, %s — ROUND_CLOSED; весть одна',
    async (_name, isSettled) => {
      await due();
      stand.ctx.setNow(T1);
      if (isSettled) await stand.settle();
      const late = await stand.finish(BY_STUDENT, as(STUDENT));
      expect(expectErr(late, 'ROUND_CLOSED').payload).toEqual(expired);
      await stand.settle();
      expect(await stand.notices()).toEqual([closed]);
      expect(stand.outcomes).toEqual(['done', 'expired']);
      const { closed: end, answered } = expectOk(await stand.round(ALONE));
      expect(end).toEqual({ by: 'expired', at: T1 });
      expect(answered).toBe(0);
    },
  );

  it('мигом раньше — засчитано, круг закончили все; срок ничего не добавляет', async () => {
    await due();
    stand.ctx.setNow(T1 - 1);
    const last = await stand.finish(BY_STUDENT, as(STUDENT));
    expect(expectOk(last).roundClosed).toBe(true);
    stand.ctx.setNow(T1);
    expect(await stand.settle()).toEqual({ processed: 0, failed: 0 });
    const { closed: end } = expectOk(await stand.round(ALONE));
    expect(end).toEqual({ by: 'all', at: T1 - 1 });
    expect(await stand.notices()).toEqual([closed]);
  });

  it('повтор своего «Готово» после срока — то же, круг закрыт и до прогона', async () => {
    await due();
    stand.ctx.setNow(T1);
    const again = await stand.finish(BY_MENTOR, as(MENTOR));
    expect(expectOk(again)).toEqual({ roundClosed: true, answered: false });
  });
});

describe('FinishAnswerUc: обрыв', () => {
  it.each(['before', 'after'] as const)(
    'на задаче, %s — успех, «Готово» и весть записаны; причина в журнале, доводит прогон',
    async (when) => {
      expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
      stand.breaks = { left: 1, when };
      const answer = { roundClosed: true, answered: false };
      const last = await stand.finish(BY_STUDENT, as(STUDENT));
      expect(expectOk(last)).toEqual(answer);
      expect(await stand.notices()).toEqual([closed]);
      expect(await stand.taskStates()).toEqual(['closed', 'open']);
      expect(stand.lags()).toEqual([
        `Задачи круга ${ROUND} отстали: SERVER_INTERNAL`,
      ]);

      expect(await stand.settle()).toEqual({ processed: 1, failed: 0 });
      expect(stand.tasks.size).toBe(0);
      expect(stand.outcomes).toEqual(['done', 'done']);
      expect(await stand.taskStates()).toEqual(['closed', 'closed']);
      expect(await stand.notices()).toEqual([closed]);
      const again = await stand.finish(BY_STUDENT, as(STUDENT));
      expect(expectOk(again)).toEqual(answer);
    },
  );

  it('повтор «Готово» доводит и сам', async () => {
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expect(await stand.taskStates()).toEqual(['open', 'open']);
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expect(await stand.taskStates()).toEqual(['closed', 'open']);
  });

  it('чужую отставшую доводит, а неоткрытых не открывает', async () => {
    stand = new QuestionnairesStand();
    stand.breaks = { left: 2, when: 'before' };
    expectOk(await stand.open());
    expect(await stand.taskStates()).toEqual(['open', 'waiting']);
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expect(await stand.taskStates()).toEqual(['open', 'waiting']);
    // Круг задачи не дождался, а человек ответил: её уже не заводят.
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    expect(await stand.taskStates()).toEqual(['closed', 'closed']);
    expect(expectOk(await stand.open(openInput))).toEqual({ opened: false });
    expect(stand.tasks.size).toBe(0);
  });

  it('запись не удалась — задачи целы, вести нет', async () => {
    const { roundRepo } = stand;
    const stale = await roundRepo.findById(ROUND);
    if (!stale) throw new Error('круга нет');
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    // Круг тем временем изменил другой процесс.
    roundRepo.findByAsked = async () => stale;
    const res = await stand.finish(BY_STUDENT, as(STUDENT));
    expectErr(res, 'VERSION_CONFLICT');
    expect([...stand.tasks.keys()]).toEqual([BY_STUDENT]);
    expect(await stand.notices()).toEqual([]);
  });
});
