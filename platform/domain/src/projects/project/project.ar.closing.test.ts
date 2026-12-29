import { describe, expect, it } from 'bun:test';
import type { Result } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  type ProjectError,
  T2,
  T4,
  VERA,
} from './project.ar.fixture';
import { ProjectErrors } from './project.errors';

const reason = 'Заказчик передумал';
const words = 'Сайт открыт\nи принимает заказы';
describe('ProjectAr.complete', () => {
  it('внутри есть сделанное — выполнен без слов: кто и когда', () => {
    const project = create();

    const res = project.complete(
      ...([LEADER, T4, undefined, undefined, undefined, true] as const),
    );
    expectOk(res);

    const { state, closed } = project.details();
    expect(state).toBe('completed');
    expect(closed).toEqual({ by: LEADER, at: T4 });
    expect(lastRecord(project)).toEqual({
      kind: 'completed',
      no: 2,
      at: T4,
      by: LEADER,
    });
  });

  it('ни слов, ни сделанного внутри — PROJECT_STAGES_NOT_ACCEPTED', () => {
    const project = create();
    const res = project.complete(LEADER, T4);
    const { payload } = expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(payload).toEqual({ accepted: 0, total: 0 });
    expectUntouched(project, 1);
    expect(project.details().state).toBe('open');
  });

  it('выполнен со словами, что приняли: в деле и в записи', () => {
    const project = create();

    expectOk(project.complete(LEADER, T4, words));

    const { state, closed } = project.details();
    expect(state).toBe('completed');
    expect(closed).toEqual({
      by: LEADER,
      at: T4,
      words: { text: words, at: T4 },
    });
    expect(project.summary().closed).toEqual(closed);
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'completed', at: T4, by: LEADER, words },
    });
  });

  it('отказ «выполненным не закрыть» называет выход', () => {
    const { label, description } = ProjectErrors.STAGES_NOT_ACCEPTED;
    expect(label).toContain('не сказано, что приняли');
    for (const way of ['words', 'stopProject', 'cancelProject']) {
      expect(description).toContain(way);
    }
  });
});

describe('ProjectAr.stop', () => {
  it('остановлен с причиной', () => {
    const project = create();

    expectOk(project.stop(reason, LEADER, T4));

    const { state, closed } = project.details();
    expect(state).toBe('stopped');
    expect(closed).toEqual({
      by: LEADER,
      at: T4,
      reason: { text: reason, at: T4 },
    });
    expect(lastRecord(project)).toMatchObject({
      kind: 'stopped',
      at: T4,
      by: LEADER,
      reason,
    });
  });

  it('признаков отмены и перевода нет ни в деле, ни в записи', () => {
    const project = create();
    expectOk(project.stop(reason, LEADER, T4));
    for (const mark of ['cancelled', 'became']) {
      expect(project.snapshot().closed).not.toHaveProperty(mark);
      expect(lastRecord(project)).not.toHaveProperty(mark);
    }
  });
});

describe('ProjectAr.cancel', () => {
  it('отменён: остановлен с признаком и причиной', () => {
    const project = create();

    expectOk(project.cancel(reason, LEADER, T4));

    const { state, closed } = project.details();
    expect(state).toBe('stopped');
    expect(closed).toEqual({
      ...{ by: LEADER, at: T4, cancelled: true },
      reason: { text: reason, at: T4 },
    });
    expect(project.summary().closed).toEqual(closed);
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'stopped', at: T4, by: LEADER, reason, cancelled: true },
    });
  });
});

/** Действие, которое в открытом проекте проходит. */
type Action = (project: ProjectAr) => Result<unknown, ProjectError>;

const ACTIONS: Readonly<Record<string, Action>> = {
  changeProject: (p) => p.changeDetails({ name: 'polis', reason }, LEADER, T4),
  assignManager: (p) =>
    p.assignManager({ managerId: OLEG, reason }, LEADER, T4),
  completeProject: (p) => p.complete(LEADER, T4, words),
  stopProject: (p) => p.stop(reason, LEADER, T4),
  cancelProject: (p) => p.cancel(reason, LEADER, T4),
};

describe('ProjectAr.become', () => {
  it('остановлен с новым видом полиса и причиной', () => {
    const project = create();

    expectOk(project.become('department', reason, LEADER, T4));

    const { state, closed } = project.details();
    expect(state).toBe('stopped');
    expect(closed).toEqual({
      ...{ by: LEADER, at: T4, became: 'department' },
      reason: { text: reason, at: T4 },
    });
    expect(project.summary().closed).toEqual(closed);
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'stopped', at: T4, by: LEADER, reason },
      became: 'department',
    });
    expect(lastRecord(project)).not.toHaveProperty('cancelled');
  });

  it('слова исправляют, как причину остановки; новый вид прежний', () => {
    const project = create();
    expectOk(project.become('company', reason, LEADER, T2));
    const why = { record: 2, field: 'reason', was: reason } as const;
    expectOk(project.correctWords({ ...why, text: 'Растём' }, LEADER, T4));
    expect(project.details().closed).toMatchObject({
      became: 'company',
      reason: { text: 'Растём', previous: [{ text: reason, at: T2 }] },
    });
  });
});

describe('закрытый проект больше не меняется', () => {
  it.each(Object.entries(ACTIONS))(
    '%s: в открытом проходит, в закрытом — PROJECT_CLOSED',
    (_, act) => {
      expect(act(create()).ok).toBe(true);

      const stopped = create();
      expectOk(stopped.stop(reason, LEADER, T4));
      const completed = create();
      expectOk(completed.complete(LEADER, T4, words));
      const cancelled = create();
      expectOk(cancelled.cancel(reason, LEADER, T4));
      const became = create();
      expectOk(became.become('department', reason, LEADER, T4));

      for (const [project, said] of [
        [stopped, { state: 'stopped' }],
        [completed, { state: 'completed' }],
        [cancelled, { state: 'stopped', cancelled: true }],
        [became, { state: 'stopped', became: 'department' }],
      ] as const) {
        const { lastRecord } = project.snapshot();
        const { payload } = expectErr(act(project), 'PROJECT_CLOSED');
        expect(payload).toStrictEqual(said);
        expectUntouched(project, lastRecord);
      }
    },
  );

  it('закрыт — раньше, чем «ничего не меняется» и «не сказано, что приняли»', () => {
    const project = create();
    expectOk(project.stop(reason, LEADER, T4));
    const late: Result<unknown, ProjectError>[] = [
      project.changeDetails({ name: 'open-polis', reason }, LEADER, T4),
      project.assignManager({ managerId: VERA, reason }, LEADER, T4),
      project.complete(LEADER, T4),
    ];
    for (const res of late) expectErr(res, 'PROJECT_CLOSED');
  });

  it('слова закрытия и причину отмены исправляют в деле и записью; признак прежний', () => {
    const completed = create();
    expectOk(completed.complete(LEADER, T2, words));
    const fix = { record: 2, field: 'words', was: words } as const;
    const better = 'Сайт открыт';
    expectOk(completed.correctWords({ ...fix, text: better }, LEADER, T4));
    expect(completed.details().closed?.words).toEqual({
      ...{ text: better, at: T4 },
      previous: [{ text: words, at: T2 }],
    });
    expect(lastRecord(completed)).toMatchObject({
      ...{ kind: 'wordsCorrected', record: 2, field: 'words', text: better },
    });

    const cancelled = create();
    expectOk(cancelled.cancel(reason, LEADER, T2));
    const why = { record: 2, field: 'reason', was: reason } as const;
    expectOk(cancelled.correctWords({ ...why, text: 'Дубль' }, LEADER, T4));
    expect(cancelled.details().closed).toEqual({
      ...{ by: LEADER, at: T2, cancelled: true },
      reason: {
        ...{ text: 'Дубль', at: T4 },
        previous: [{ text: reason, at: T2 }],
      },
    });
  });

  it('имя остаётся за ним', () => {
    const completed = create();
    const stopped = create();
    const cancelled = create();
    expectOk(completed.complete(LEADER, T4, words));
    expectOk(stopped.stop(reason, LEADER, T4));
    expectOk(cancelled.cancel(reason, LEADER, T4));
    for (const project of [completed, stopped, cancelled]) {
      expect(project.hasHeldName('open-polis')).toBe(true);
    }
  });
});
