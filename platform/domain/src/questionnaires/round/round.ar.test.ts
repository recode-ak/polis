import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import type { OpenRound, RoundAr } from './round.ar';
import {
  BY_MENTOR,
  BY_STUDENT,
  byMentor,
  byStudent,
  MENTOR,
  openedRound,
  POLIS,
  ROUND,
  roundInput,
  SCHOOL,
  STUDENT,
  T0,
  T1,
  T2,
} from './round.fixture';

const yes = { answered: true };
const no = { answered: false };
const statesOf = (round: RoundAr) =>
  round.asked.map(({ taskState }) => taskState);
const closingsOf = (round: RoundAr) =>
  round.tasksToClose().map(({ asked, outcome }) => [asked.askedId, outcome]);
const idsOf = (asked: readonly { readonly askedId: string }[]) =>
  asked.map(({ askedId }) => askedId);

const noticesOf = (round: RoundAr) =>
  round.pullEvents().map(({ name, payload }) => ({ name, payload }) as object);
const NOTICE = {
  name: 'questionnaires.round.closed',
  payload: { app: SCHOOL, roundId: ROUND, polisId: POLIS },
};

describe('RoundAr.create', () => {
  it('хранит договор как назван; задачи ещё не открыты, никто не закончил', () => {
    const round = openedRound();
    expect(round.details(T0)).toEqual({
      ...{ roundId: ROUND, app: SCHOOL, polisId: POLIS, openedAt: T0 },
      ...{ occasion: roundInput.occasion, refs: { group: 'g1' } },
      ...{ expiresAt: undefined, closed: undefined },
    });
    expect(round.sheets).toEqual(roundInput.sheets as never);
    expect(round.asked).toEqual([
      { ...byMentor, taskState: 'waiting' },
      { ...byStudent, taskState: 'waiting' },
    ] as never);
    expect(round.count()).toEqual({ asked: 2, answered: 0 });
    expect(round.pullEvents()).toEqual([]);
  });

  it('повтор — по приложению, полису, виду и ключу повода; подпись повода не в счёт', () => {
    const round = openedRound();
    const same = { app: SCHOOL, polisId: POLIS, occasion: roundInput.occasion };
    const { occasion } = same;
    expect(round.isSame(same)).toBe(true);
    const relabelled = { ...occasion, label: 'Иначе' };
    expect(round.isSame({ ...same, occasion: relabelled })).toBe(true);
    for (const other of [
      { app: 'u7' },
      { polisId: testUuid('other') },
      { occasion: { ...occasion, kind: 'course' } },
      { occasion: { ...occasion, key: 'w2' } },
    ]) {
      expect(round.isSame({ ...same, ...other })).toBe(false);
    }
  });
});

describe('RoundAr.finish', () => {
  it('последнее «Готово» кончает круг и шлёт одну весть; повтор — ничего', () => {
    const round = openedRound();
    expectOk(round.finish(BY_MENTOR, yes, T1));
    expect(round.ended(T1)).toBeUndefined();
    expect(round.pullEvents()).toEqual([]);

    expectOk(round.finish(BY_STUDENT, no, T2));
    expect(round.ended(T2)).toEqual({ by: 'all', at: T2 });
    expect(noticesOf(round)).toEqual([NOTICE]);

    const { version } = round;
    expectOk(round.finish(BY_MENTOR, no, T2));
    expect(round.version).toBe(version);
    expect(round.pullEvents()).toEqual([]);
    expect(round.askedAt(BY_MENTOR)?.asked.finished).toEqual({
      ...{ at: T1, answered: true },
    });
  });

  it('счёт — по авторам: две строки одного — один, «со слов» — другой', () => {
    const own = { ...byMentor, askedId: testUuid('own') };
    const asked = [
      byMentor,
      own,
      { ...own, askedId: testUuid('w1'), wordsOf: { name: 'Гульнара' } },
      { ...own, askedId: testUuid('w2'), wordsOf: { name: 'Гульнара' } },
      {
        ...own,
        askedId: testUuid('w3'),
        wordsOf: { name: 'Марат', personId: MENTOR },
      },
    ] as OpenRound['asked'];
    const round = openedRound({ asked });
    expect(round.count()).toEqual({ asked: 3, answered: 0 });
    expectOk(round.finish(BY_MENTOR, no, T1));
    expect(round.count().answered).toBe(0);
    expectOk(round.finish(own.askedId, yes, T1));
    expectOk(round.finish(testUuid('w3'), yes, T1));
    expectOk(round.finish(testUuid('w1'), yes, T1));
    expect(round.count()).toEqual({ asked: 3, answered: 2 });
  });
});

describe('RoundAr: конец', () => {
  const dueAt = T1;
  const due = () => openedRound({ expiresAt: dueAt });
  const expired = { by: 'expired', at: dueAt } as const;

  it('срок кончает круг с первой своей миллисекунды, записан конец или нет', () => {
    const round = due();
    expect(round.ended(dueAt - 1)).toBeUndefined();
    expectOk(round.ensureOpen(dueAt - 1));
    expect(round.details(dueAt - 1).closed).toBeUndefined();
    for (const at of [dueAt, T2]) {
      expect(round.ended(at)).toEqual(expired);
      expect(round.details(at).closed).toEqual(expired);
      const res = expectErr(round.ensureOpen(at), 'ROUND_CLOSED');
      expect(res.payload).toEqual({ by: 'expired', closedAt: dueAt });
    }
    expect(openedRound().ended(T2)).toBeUndefined();
  });

  it('последнее «Готово» мигом раньше срока — all, и срок уже ничего не меняет', () => {
    const round = due();
    expectOk(round.finish(BY_STUDENT, yes, dueAt - 1));
    expectOk(round.finish(BY_MENTOR, yes, dueAt - 1));
    expectOk(round.expire(dueAt));
    expect(round.ended(T2)).toEqual({ by: 'all', at: dueAt - 1 });
    expect(noticesOf(round)).toEqual([NOTICE]);
  });

  it.each([
    ['сначала «Готово»', false],
    ['сначала срок', true],
  ])(
    'последнее «Готово» в самый миг срока, %s — один исход и одна весть',
    (_name, isExpiredFirst) => {
      const round = due();
      expectOk(round.finish(BY_STUDENT, yes, T0));
      if (isExpiredFirst) expectOk(round.expire(dueAt));
      const late = round.finish(BY_MENTOR, yes, dueAt);
      expect(expectErr(late, 'ROUND_CLOSED').payload).toEqual({
        ...{ by: 'expired', closedAt: dueAt },
      });
      expectOk(round.expire(dueAt));
      expect(round.snapshot().closed).toEqual(expired);
      expect(noticesOf(round)).toEqual([NOTICE]);
      expect(round.askedAt(BY_MENTOR)?.asked.finished).toBeUndefined();
    },
  );

  it('срок не вышел или его нет — записывать нечего', () => {
    for (const round of [due(), openedRound()]) {
      const { version } = round;
      expectOk(round.expire(dueAt - 1));
      expect(round.version).toBe(version);
      expect(noticesOf(round)).toEqual([]);
    }
  });

  it('записан поздно, а кончился в срок; ещё раз — ничего', () => {
    const round = due();
    expectOk(round.expire(T2));
    expect(round.snapshot().closed).toEqual(expired);
    const { version } = round;
    expectOk(round.expire(T2));
    expect(round.version).toBe(version);
    expect(noticesOf(round)).toEqual([NOTICE]);
  });

  it('закрыло приложение — с причиной и вестью; второй раз — прежний конец', () => {
    const round = due();
    const first = round.close('Вернулся', T0);
    expect(expectOk(first)).toEqual({ closed: true });
    const ended = { by: 'app', at: T0, reason: 'Вернулся' } as const;
    expect(round.ended(T2)).toEqual(ended);
    expect(expectOk(round.close('Иначе', T2))).toEqual({ closed: false });
    expectOk(round.expire(T2));
    expect(round.ended(T2)).toEqual(ended);
    expect(noticesOf(round)).toEqual([NOTICE]);
  });

  it('приложение опоздало к сроку — closed: false, конец остаётся за сроком', () => {
    const round = due();
    expect(expectOk(round.close('Поздно', dueAt))).toEqual({ closed: false });
    expect(noticesOf(round)).toEqual([]);
    expect(round.ended(dueAt)).toEqual(expired);
  });
});

describe('RoundAr: задачи', () => {
  it('открыть — кому не открыта и не закончил; закрыть — кто закончил', () => {
    const round = openedRound();
    expect(idsOf(round.tasksToOpen(T1))).toEqual([BY_MENTOR, BY_STUDENT]);
    expect(round.tasksToClose()).toEqual([]);

    expectOk(round.markTasks([BY_MENTOR], 'open', T1));
    expect(statesOf(round)).toEqual(['open', 'waiting']);
    expect(idsOf(round.tasksToOpen(T1))).toEqual([BY_STUDENT]);

    // Закончил раньше, чем круг узнал о задаче: её могли и открыть.
    expectOk(round.finish(BY_STUDENT, yes, T1));
    expect(round.tasksToOpen(T1)).toEqual([]);
    expect(closingsOf(round)).toEqual([[BY_STUDENT, 'done']]);

    expectOk(round.markTasks([BY_STUDENT], 'closed', T2));
    expect(statesOf(round)).toEqual(['open', 'closed']);
    expect(round.tasksToClose()).toEqual([]);
  });

  it('срок вышел — задач не открывают; закрывают их, когда конец записан', () => {
    const round = openedRound({ expiresAt: T1 });
    expect(round.tasksToOpen(T1 - 1)).toHaveLength(2);
    expect(round.tasksToOpen(T1)).toEqual([]);
    expect(round.tasksToClose()).toEqual([]);
    expectOk(round.finish(BY_MENTOR, no, T0));
    expectOk(round.expire(T1));
    expect(closingsOf(round)).toEqual([
      [BY_MENTOR, 'done'],
      [BY_STUDENT, 'expired'],
    ]);
  });

  it('закрыло приложение — не закончившим cancelled; некого отметить — версия прежняя', () => {
    const round = openedRound();
    expectOk(round.finish(BY_STUDENT, no, T1));
    expectOk(round.close('Вернулся', T1));
    expect(round.tasksToOpen(T1)).toEqual([]);
    expect(closingsOf(round)).toEqual([
      [BY_MENTOR, 'cancelled'],
      [BY_STUDENT, 'done'],
    ]);
    const { version } = round;
    expectOk(round.markTasks([], 'open', T2));
    expect(round.version).toBe(version);
  });

  it('отстали — пока хоть одну не открыли или не закрыли', () => {
    const round = openedRound();
    expect(round.isLagging).toBe(true);
    expectOk(round.markTasks([BY_MENTOR, BY_STUDENT], 'open', T1));
    expect(round.isLagging).toBe(false);
    expectOk(round.finish(BY_STUDENT, no, T1));
    expect(round.isLagging).toBe(true);
    expectOk(round.markTasks([BY_STUDENT], 'closed', T1));
    expect(round.isLagging).toBe(false);
    expectOk(round.close('Вернулся', T1));
    expect(round.isLagging).toBe(true);
    expectOk(round.markTasks([BY_MENTOR], 'closed', T1));
    expect(round.isLagging).toBe(false);
  });

  it('спрошенный — вместе со своим листом; чужого id нет', () => {
    const round = openedRound();
    const found = round.askedAt(BY_STUDENT);
    expect(found?.asked.personId).toBe(STUDENT);
    expect(found?.sheet.code).toBe('student');
    expect(round.askedAt(ROUND)).toBeUndefined();
  });
});
