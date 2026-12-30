import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { type OpenRound, RoundAr } from './round.ar';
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
const idsOf = (asked: readonly { readonly askedId: string }[]) =>
  asked.map(({ askedId }) => askedId);

describe('RoundAr.create', () => {
  it('хранит договор как назван; задачи ещё не открыты, никто не закончил', () => {
    const round = openedRound();
    expect(round.details()).toEqual({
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
    expect(round.closed).toBeUndefined();
    expect(round.pullEvents()).toEqual([]);

    expectOk(round.finish(BY_STUDENT, no, T2));
    expect(round.closed).toEqual({ by: 'all', at: T2 });
    const events = round.pullEvents();
    expect(events.map(({ name, payload }) => ({ name, payload }))).toEqual([
      {
        name: 'questionnaires.round.closed',
        payload: { app: SCHOOL, roundId: ROUND, polisId: POLIS },
      },
    ]);

    const { version } = round;
    expectOk(round.finish(BY_MENTOR, no, T2));
    expect(round.version).toBe(version);
    expect(round.pullEvents()).toEqual([]);
    expect(round.askedAt(BY_MENTOR)?.asked.finished).toEqual({
      ...{ at: T1, answered: true },
    });
  });

  it('закрыт, а этот не закончил — ROUND_CLOSED: чем и когда', () => {
    const closed = { by: 'expired', at: T1 } as const;
    const round = RoundAr.restore({ ...openedRound().snapshot(), closed });
    const { payload } = expectErr(
      round.finish(BY_MENTOR, yes, T2),
      'ROUND_CLOSED',
    );
    expect(payload).toEqual({ by: 'expired', closedAt: T1 });
    expect(openedRound().ensureOpen().ok).toBe(true);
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

describe('RoundAr: задачи', () => {
  it('открыть — кому не открыта и не закончил; закрыть — кто закончил', () => {
    const round = openedRound();
    expect(idsOf(round.tasksToOpen())).toEqual([BY_MENTOR, BY_STUDENT]);
    expect(round.tasksToClose()).toEqual([]);

    expectOk(round.markTasks([BY_MENTOR], 'open', T1));
    expect(statesOf(round)).toEqual(['open', 'waiting']);
    expect(idsOf(round.tasksToOpen())).toEqual([BY_STUDENT]);

    // Закончил раньше, чем круг узнал о задаче: её могли и открыть.
    expectOk(round.finish(BY_STUDENT, yes, T1));
    expect(round.tasksToOpen()).toEqual([]);
    expect(idsOf(round.tasksToClose())).toEqual([BY_STUDENT]);

    expectOk(round.markTasks([BY_STUDENT], 'closed', T2));
    expect(statesOf(round)).toEqual(['open', 'closed']);
    expect(round.tasksToClose()).toEqual([]);
  });

  it('в закрытом круге задач не открывают; некого отметить — версия прежняя', () => {
    const closed = { by: 'app', at: T1 } as const;
    const round = RoundAr.restore({ ...openedRound().snapshot(), closed });
    expect(round.tasksToOpen()).toEqual([]);
    const { version } = round;
    expectOk(round.markTasks([], 'open', T2));
    expect(round.version).toBe(version);
  });

  it('спрошенный — вместе со своим листом; чужого id нет', () => {
    const round = openedRound();
    const found = round.askedAt(BY_STUDENT);
    expect(found?.asked.personId).toBe(STUDENT);
    expect(found?.sheet.code).toBe('student');
    expect(round.askedAt(ROUND)).toBeUndefined();
  });
});
