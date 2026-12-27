import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { Acceptors, Company } from './company';
import { ProjectAr } from './project.ar';
import {
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  POLIS,
  said,
  T1,
  T2,
  T3,
  T4,
  TEAM,
  VERA,
  withFirst,
} from './project.ar.fixture';

// Место цели: «Дела» или «Текущие» полиса, где она стоит.

const reason = 'так';
const GULNARA = testUuid('gulnara');
const nobody = new Acceptors(new Company({ members: [] }), []);
const inCurrent = (extra = {}) => create({ current: true, ...extra });

describe('ProjectAr.create: место', () => {
  it('в «Текущих» — признак и в состоянии, и в записи, и в ответах', () => {
    const goal = inCurrent();
    expect(goal.snapshot().current).toBe(true);
    expect(goal.isCurrent).toBe(true);
    expect([goal.summary().current, goal.details().current]).toEqual([
      true,
      true,
    ]);
    expect(said(goal)).toMatchObject([{ kind: 'created', current: true }]);
  });

  it('в «Делах» признака нет нигде, а не «нет»', () => {
    const goal = create();
    expect(goal.isCurrent).toBe(false);
    const all = [goal.snapshot(), goal.details(), said(goal)];
    expect(JSON.stringify(all)).not.toContain('current');
  });

  it('из какой задачи — только в записи: в состоянии цели поля нет', () => {
    const fromTask = { taskId: testUuid('task'), text: 'Позвонить' };
    const goal = inCurrent({ fromTask });
    expect(said(goal)).toMatchObject([{ fromTask }]);
    expect(goal.snapshot()).not.toHaveProperty('fromTask');
  });

  it('прежняя запись, без места, читается: это «Дела»', () => {
    const row = JSON.parse(JSON.stringify(create().snapshot()));
    expect(ProjectAr.restore(row).isCurrent).toBe(false);
  });

  it('у проекта со своим полисом места нет; «нет» словом не хранят', () => {
    const { managerId: _, ...row } = inCurrent().snapshot();
    expect(() => ProjectAr.restore({ ...row, ownPolisId: TEAM })).toThrow(
      'current',
    );
    const wrong = { ...create().snapshot(), current: false };
    expect(() => ProjectAr.restore(wrong as never)).toThrow();
  });
});

describe('ProjectAr.move', () => {
  it('туда и обратно: в каждой записи — где теперь и где была', () => {
    const goal = create();
    said(goal);
    for (const [current, no] of [
      [true, 2],
      [false, 3],
    ] as const) {
      expectOk(goal.move(current, OLEG, T1));
      expect(goal.isCurrent).toBe(current);
      expect(lastRecord(goal)).toEqual({
        ...{ kind: 'changed', no, at: T1, by: OLEG, current },
        was: { current: !current },
      });
    }
    expect(goal.snapshot().current).toBeUndefined();
  });

  it('остальное то же: id, полис, имя, люди, срок, план', () => {
    const goal = withFirst('accepted', { due: '2027-06-01' });
    expectOk(goal.assignAcceptor({ acceptorId: GULNARA, reason }, LEADER, T3));
    const before = goal.snapshot();

    expectOk(goal.move(true, LEADER, T4));

    expect(goal.snapshot()).toEqual({
      ...{ ...before, current: true, updatedAt: T4 },
      ...{ lastRecord: before.lastRecord + 1, version: expect.any(Number) },
    });
  });

  it('уже там — PROJECT_NOTHING_CHANGED, записи нет', () => {
    for (const [goal, current] of [
      [create(), false],
      [inCurrent(), true],
    ] as const) {
      expectErr(goal.move(current, LEADER, T1), 'PROJECT_NOTHING_CHANGED');
      expect(goal.isCurrent).toBe(current);
      expectUntouched(goal, 1);
    }
  });

  it('закрыта — PROJECT_CLOSED, и туда, где она стоит; место остаётся', () => {
    const completed = allAccepted({ current: true });
    expectOk(completed.complete(LEADER, T4));
    const cancelled = inCurrent();
    expectOk(cancelled.cancel(reason, LEADER, T2));
    for (const goal of [completed, cancelled]) {
      const { lastRecord: records } = goal.snapshot();
      for (const current of [false, true]) {
        expectErr(goal.move(current, LEADER, T4), 'PROJECT_CLOSED');
      }
      expect(goal.summary().current).toBe(true);
      expectUntouched(goal, records);
    }
  });
});

describe('место и соседние действия', () => {
  const give = (goal: ProjectAr) =>
    goal.giveOwnPolis(
      {
        ownPolis: { polisId: TEAM, name: 'Команда' },
        ...{ managerId: OLEG, reason, acceptors: nobody },
      },
      LEADER,
      T4,
    );

  it('свой полис снимает с «Текущих» той же записью', () => {
    const goal = inCurrent();
    expectOk(give(goal));
    expect(goal.isCurrent).toBe(false);
    expect(lastRecord(goal)).toMatchObject({
      ...{ kind: 'ownPolisGiven', no: 2, current: false },
      was: { managerId: VERA, current: true },
    });
    expect(ProjectAr.restore(goal.snapshot()).ownPolisId).toBe(TEAM);
  });

  it('и вместе с принимающим: в записи — и то и другое', () => {
    const goal = inCurrent();
    expectOk(goal.assignAcceptor({ acceptorId: GULNARA, reason }, LEADER, T1));
    expectOk(give(goal));
    const record = lastRecord(goal);
    expect(record).toMatchObject({ current: false, acceptorId: null });
    expect(record?.was).toEqual({
      ...{ managerId: VERA, acceptorId: GULNARA, current: true },
    });
  });

  it('стояла в «Делах» — о месте запись молчит', () => {
    const goal = create();
    said(goal);
    expectOk(give(goal));
    expect(JSON.stringify(said(goal))).not.toContain('current');
  });

  it('передача место сохраняет, и запись о нём молчит', () => {
    const polis = { polisId: testUuid('gis'), name: 'gis-expert' };
    const to = { polis, fromName: 'u7-dev', reason, acceptors: nobody };
    const goal = inCurrent();
    said(goal);
    expectOk(goal.transfer(to, LEADER, T1));
    expect([goal.polisId, goal.isCurrent]).toEqual([polis.polisId, true]);
    expect(JSON.stringify(said(goal))).not.toContain('current');
    expect(goal.polisId).not.toBe(POLIS);
  });
});
