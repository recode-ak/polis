import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { goalOf, submit, threeLevels } from './goal-tree.fixture';
import type { ProjectAr } from './project.ar';
import {
  LEADER,
  lastRecord,
  OLEG,
  said,
  T1,
  T2,
  T3,
  VERA,
} from './project.ar.fixture';

// Вложенную закрывают вместе с внешней и прежними действиями, правят и её.

/** Отказ ничего не оставил: ни перемены, ни записи. */
function expectUntouched(goal: ProjectAr, act: () => void) {
  const before = goal.snapshot();
  said(goal);
  act();
  expect(goal.snapshot()).toEqual(before);
  expect(said(goal)).toEqual([]);
}

const APP = { app: 'open-school' };
const past = { day: '2026-06-01', imported: true } as const;

describe('Вложенная цель: остановлена вместе с внешней', () => {
  it('исход, день, автор и причина — внешней; ход виден; весть — ни одной', () => {
    const { top, middle } = threeLevels();
    submit(middle);
    said(middle);
    expectOk(top.cancel('Передумали', LEADER, T2, past, 'u7-dev'));
    expectOk(middle.stopWith(top, LEADER));

    const { closed, state, nested } = middle.snapshot();
    expect(state).toBe('stopped');
    expect(nested?.step).toBe('submitted');
    expect(closed).toEqual({
      ...{ record: 4, at: T2, by: LEADER, cancelled: true, happened: past },
      reason: { text: 'Передумали', at: T2 },
    });
    // Одна запись, и та — своя: вестей о вложенной нет.
    expect(said(middle)).toEqual([
      {
        ...{ kind: 'stopped', no: 4, at: T2, by: LEADER, cancelled: true },
        ...{ happened: past, reason: 'Передумали', stoppedWith: top.uuid },
      },
    ]);
  });

  it('остановило приложение — оно автор и у вложенной', () => {
    const { top, middle } = threeLevels();
    expectOk(top.stop('Ушёл', APP, T2));
    expectOk(middle.stopWith(top, APP));
    const { closed } = middle.snapshot();
    expect(closed).toMatchObject({ app: 'open-school', at: T2 });
    expect(closed).not.toContainAnyKeys(['by', 'cancelled', 'happened']);
    expect(lastRecord(middle)).toMatchObject({ stoppedWith: top.uuid });
  });

  it('уже закрытая — PROJECT_CLOSED, и прежний исход цел', () => {
    const { top, middle } = threeLevels();
    expectOk(middle.stop('Раньше', OLEG, T1));
    expectOk(top.stop('Потом', LEADER, T2));
    expectUntouched(middle, () => {
      expectErr(middle.stopWith(top, LEADER), 'PROJECT_CLOSED');
    });
  });
});

describe('Цель с вложенными: выполнена', () => {
  it('внутри есть сделанное — слова не нужны; нет — нужны, total: 0', () => {
    const { top } = threeLevels();
    const res = top.complete(LEADER, T1, undefined, undefined, undefined);
    const { payload } = expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(payload).toEqual({ accepted: 0, total: 0 });
    expectOk(top.complete(LEADER, T1, undefined, undefined, undefined, true));
    expect(top.snapshot().closed).not.toHaveProperty('words');
  });

  it('вложенную выполнило приложение — прямо из next, без приёмки', () => {
    const { middle } = threeLevels();
    said(middle);
    expectOk(middle.complete(APP, T1, 'Проект сдан', undefined, 'open-school'));
    expect(middle.step).toBe('done');
    expect(middle.snapshot().nested).not.toHaveProperty('acceptance');
    expect(said(middle)[0]).toMatchObject({
      ...{ kind: 'completed', app: 'open-school' },
    });
  });

  it('вестей прежнего вида о вложенной нет: ни закрытия, ни принимающего', () => {
    const { middle } = threeLevels();
    said(middle);
    const named = { acceptorId: OLEG, reason: 'так' };
    expectOk(middle.assignAcceptor(named, LEADER, T1, 'u7-dev'));
    expectOk(middle.stop('так', LEADER, T2, undefined, 'u7-dev'));
    const kinds = said(middle).map(({ kind }) => kind);
    expect(kinds).toEqual(['acceptorAssigned', 'stopped', 'nestedClosed']);
  });
});

describe('Вложенная цель: шаг', () => {
  it('у верхней его нет; принята и сделана — разное; остановленная хранит свой', () => {
    const { top, middle, deep } = threeLevels();
    expect(top.step).toBeUndefined();
    expect(middle.step).toBe('next');
    submit(middle);
    expect(middle.step).toBe('submitted');
    const yes = { words: 'Да', basis: 'own' } as const;
    expectOk(middle.acceptGoal(yes, {}, LEADER, T1));
    expect(middle.step).toBe('accepted');
    submit(deep);
    expectOk(deep.stop('так', LEADER, T1));
    expect(deep.step).toBe('submitted');
  });
});

describe('Вложенная цель: правка', () => {
  const nested = (check?: string) =>
    goalOf('Каталог', goalOf('Сайт'), check ? { check } : {});

  it('В30: «как проверить» назвали впервые — было null; затем сменили и сняли', () => {
    const one = nested();
    said(one);
    expectOk(one.changeDetails({ check: 'Глазами' }, VERA, T1));
    expectOk(one.changeDetails({ check: 'С телефона' }, VERA, T2));
    expect(one.snapshot().nested?.check).toBe('С телефона');
    expectOk(one.changeDetails({ check: null }, VERA, T3));
    expect(one.snapshot().nested?.check).toBeUndefined();
    expect(said(one)).toMatchObject([
      { kind: 'changed', check: 'Глазами', was: { check: null } },
      { kind: 'changed', check: 'С телефона', was: { check: 'Глазами' } },
      { kind: 'changed', check: null, was: { check: 'С телефона' } },
    ]);
  });

  it('прежние поля — вместе с ней; то же самое — PROJECT_NOTHING_CHANGED', () => {
    const one = nested('Глазами');
    const both = { check: 'Рукой', due: '2027-06-01' };
    expectOk(one.changeDetails(both, VERA, T1));
    expect(one.snapshot()).toMatchObject({ due: '2027-06-01' });
    expectUntouched(one, () => {
      const same = one.changeDetails({ ...both, customer: null }, VERA, T2);
      expectErr(same, 'PROJECT_NOTHING_CHANGED');
    });
  });

  it('сдана — сначала вернуть; заказчика не назвать; закрыта — PROJECT_CLOSED', () => {
    const one = nested();
    expectUntouched(one, () => {
      const res = one.changeDetails({ customer: 'Клиника' }, VERA, T1);
      const { payload } = expectErr(res, 'PROJECT_INSIDE_GOAL');
      expect(payload.goalId).toBe(goalOf('Сайт').uuid);
    });
    submit(one);
    expectUntouched(one, () => {
      const res = one.changeDetails({ name: 'Меню' }, VERA, T1);
      const { payload } = expectErr(res, 'PROJECT_GOAL_WRONG_STATE');
      expect(payload).toEqual({ step: 'submitted' });
    });
    expectOk(one.stop('так', LEADER, T1));
    const res = one.changeDetails({ check: 'Глазами' }, VERA, T2);
    expectErr(res, 'PROJECT_CLOSED');
  });

  it('у верхней «как проверить» нет — PROJECT_NOT_NESTED', () => {
    const top = goalOf('Сайт');
    expectUntouched(top, () => {
      const res = top.changeDetails({ check: 'Глазами' }, VERA, T1);
      expectErr(res, 'PROJECT_NOT_NESTED');
    });
  });
});
