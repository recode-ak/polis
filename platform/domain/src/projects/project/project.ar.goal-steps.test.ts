import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { goalOf, submit } from './goal-tree.fixture';
import type { ProjectAr } from './project.ar';
import {
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  said,
  T0,
  T1,
  T2,
  T3,
  T4,
  VERA,
} from './project.ar.fixture';

// Ход вложенной цели: впереди → в работе → сдана → принята или снова в работе.

const outer = goalOf('Сайт', undefined, { customer: 'Клиника' });
const goal = { projectId: outer.uuid, name: 'Сайт' };
const nested = () => goalOf('Каталог', outer, { check: 'Глазами', order: 2 });
const sent = { ready: 'Макет', where: 'figma' };
const yes = { words: 'Да', basis: 'own' } as const;
const no = (words: string) => ({ words, basis: 'own' }) as const;
const relayed = { words: 'Да', basis: 'customer' } as const;
const customer = { customer: 'Клиника' };
const words = (text: string, at: number) => ({ text, at });

const STEPS = {
  startGoal: (one: ProjectAr) => one.startGoal(VERA, T4),
  submitGoal: (one: ProjectAr) => one.submitGoal(sent, VERA, T4),
  acceptGoal: (one: ProjectAr) => one.acceptGoal(yes, {}, LEADER, T4),
  returnGoal: (one: ProjectAr) => one.returnGoal(no('Нет'), {}, LEADER, T4),
};
type Step = keyof typeof STEPS;
const ALL = ['startGoal', 'submitGoal', 'acceptGoal', 'returnGoal'] as const;

describe('Вложенная цель: заведение', () => {
  it('стоит в цели, впереди; запись называет внешнюю и как проверить', () => {
    const one = nested();
    expect(one.goalId).toBe(outer.uuid);
    expect(one.snapshot().nested).toEqual({
      ...{ goalId: outer.uuid, order: 2, check: 'Глазами', step: 'next' },
    });
    expect(said(one)).toMatchObject([
      { kind: 'created', no: 1, by: LEADER, goal, check: 'Глазами' },
    ]);
  });

  it('верхняя: ни поля в состоянии, ни полей в записи', () => {
    const top = goalOf('Сайт');
    expect('nested' in top.snapshot()).toBe(false);
    const stored = JSON.stringify(lastRecord(top));
    expect(JSON.parse(stored)).not.toContainAnyKeys([
      ...['goal', 'check', 'before', 'inside'],
    ]);
  });
});

describe('Вложенная цель: ход', () => {
  it('начали, сдали, вернули, сдали, приняли со слов заказчика', () => {
    const one = nested();
    said(one);
    expectOk(one.startGoal(VERA, T0));
    expect(one.isSubmitted).toBe(false);
    expectOk(one.submitGoal(sent, OLEG, T1));
    expect(one.isSubmitted).toBe(true);

    const whose = { ...customer, saidBy: 'Анна' };
    const back = { ...relayed, words: 'Нет цен', saidBy: 'Анна' };
    expectOk(one.returnGoal(back, customer, OLEG, T2));
    expect(one.isSubmitted).toBe(false);
    // Прежняя сдача видна, пока не сдали снова.
    expect(one.snapshot().nested).toMatchObject({
      ...{ step: 'started', submission: { record: 3, at: T1 } },
      returned: {
        ...{ record: 4, by: OLEG, at: T2, times: 1, ...whose },
        words: words('Нет цен', T2),
      },
    });

    expectOk(one.submitGoal({ ...sent, ready: 'С ценами' }, VERA, T3));
    const taken = { ...relayed, saidBy: 'Анна' };
    expectOk(one.acceptGoal(taken, customer, LEADER, T4));
    const now = one.snapshot();
    expect(now.state).toBe('completed');
    expect(now.nested).toMatchObject({
      ...{ step: 'submitted', started: { by: VERA, at: T0 } },
      submission: { ready: words('С ценами', T3) },
      returned: { times: 1 },
    });
    const acceptance = { basis: 'customer' as const, ...whose };
    expect(now.nested?.acceptance).toEqual(acceptance);
    const over = { record: 6, by: LEADER, at: T4, words: words('Да', T4) };
    expect(now.closed).toEqual(over);
    expect(one.isSubmitted).toBe(false);

    const records = said(one);
    expect(records.map(({ kind }) => kind)).toEqual([
      ...['goalStarted', 'goalSubmitted', 'goalReturned', 'goalSubmitted'],
      'completed',
    ]);
    expect(records[1]).toMatchObject({ no: 3, by: OLEG, ...sent });
    expect(records[2]).toMatchObject({ words: 'Нет цен', ...whose });
    expect(records[4]).toMatchObject({ no: 6, words: 'Да', acceptance });
  });

  it('начатой перенесло приложение: день — в записи, в состоянии автора нет', () => {
    const one = nested();
    const happened = { day: '2026-05-10', imported: true };
    expectOk(one.startGoal({ app: 'school' }, T1, happened));
    // Состояние — прежнего вида: его читает и сервис, который дня не знает.
    expect(one.snapshot().nested).toEqual({
      ...{ goalId: outer.uuid, order: 2, check: 'Глазами', step: 'started' },
    });
    const record = JSON.parse(JSON.stringify(lastRecord(one)));
    expect(record).toMatchObject({ no: 2, at: T1, app: 'school', happened });
    expect(record).not.toHaveProperty('by');
    expect(one.peopleIds()).not.toContain(undefined);
    expect(
      expectErr(one.startGoal(VERA, T2), 'PROJECT_GOAL_WRONG_STATE').payload,
    ).toEqual({ step: 'started' });
    expectOk(one.submitGoal(sent, VERA, T2));
    expectOk(one.acceptGoal(yes, {}, LEADER, T3));
    expect(one.step).toBe('accepted');
  });

  it('вернули второй раз — счёт растёт, видно последнее замечание', () => {
    const one = submit(nested());
    expectOk(one.returnGoal(no('Раз'), {}, LEADER, T1));
    expectOk(one.submitGoal(sent, VERA, T2));
    expectOk(one.returnGoal(no('Два'), {}, LEADER, T3));
    expect(one.snapshot().nested?.returned).toMatchObject({
      ...{ times: 2, words: words('Два', T3) },
    });
  });

  it('назван принимающий — он говорит сам, и это видно', () => {
    const named = { acceptorId: OLEG, ...customer };
    const one = submit(nested());
    for (const res of [
      one.acceptGoal(relayed, named, OLEG, T1),
      one.returnGoal(relayed, named, OLEG, T1),
    ]) {
      expectErr(res, 'PROJECT_ACCEPTOR_DECIDES');
    }
    expectOk(one.acceptGoal(yes, named, OLEG, T1));
    const acceptance = { basis: 'own' as const, byAcceptor: true as const };
    expect(one.snapshot().nested?.acceptance).toEqual(acceptance);
    expect(lastRecord(one)).toMatchObject({ kind: 'completed', acceptance });
  });

  it('заказчика у верхней нет — со слов заказчика не принять и не вернуть', () => {
    const one = submit(nested());
    for (const res of [
      one.acceptGoal(relayed, {}, LEADER, T1),
      one.returnGoal(relayed, {}, LEADER, T1),
    ]) {
      expectErr(res, 'PROJECT_CUSTOMER_ABSENT');
    }
    expectUntouched(one, 3);
  });

  it.each<readonly ['next' | 'started' | 'submitted', number, readonly Step[]]>(
    [
      ['next', 1, ['submitGoal', 'acceptGoal', 'returnGoal']],
      ['started', 2, ['startGoal', 'acceptGoal', 'returnGoal']],
      ['submitted', 3, ['startGoal', 'submitGoal']],
    ],
  )('из %s не по порядку — PROJECT_GOAL_WRONG_STATE', (step, last, wrong) => {
    const one = nested();
    if (step !== 'next') expectOk(one.startGoal(VERA, T0));
    if (step === 'submitted') expectOk(one.submitGoal(sent, VERA, T0));
    for (const move of wrong) {
      const { payload } = expectErr(
        STEPS[move](one),
        'PROJECT_GOAL_WRONG_STATE',
      );
      expect(payload).toEqual({ step });
    }
    expectUntouched(one, last);
  });

  it('закрытая — PROJECT_CLOSED с исходом, хоть её сдавали', () => {
    const accepted = submit(nested());
    expectOk(accepted.acceptGoal(yes, {}, LEADER, T1));
    const cancelled = submit(nested());
    expectOk(cancelled.cancel('так', LEADER, T1));
    expect(cancelled.isSubmitted).toBe(false);
    expect(cancelled.snapshot().nested?.step).toBe('submitted');
    for (const move of ALL) {
      const done = expectErr(STEPS[move](accepted), 'PROJECT_CLOSED');
      expect(done.payload).toEqual({ state: 'completed' });
      const over = expectErr(STEPS[move](cancelled), 'PROJECT_CLOSED');
      expect(over.payload).toEqual({ state: 'stopped', cancelled: true });
    }
  });

  it('верхняя — PROJECT_NOT_NESTED, и закрытая', () => {
    const [open, shut] = [goalOf('Сайт'), goalOf('Касса')];
    expectOk(shut.stop('так', LEADER, T1));
    for (const move of ALL) {
      expectErr(STEPS[move](open), 'PROJECT_NOT_NESTED');
      expectErr(STEPS[move](shut), 'PROJECT_NOT_NESTED');
    }
  });

  it('слова сдачи, возврата и приёмки исправляют', () => {
    const one = submit(nested());
    expectOk(one.returnGoal(no('Нет цен'), {}, LEADER, T1));
    expectOk(one.submitGoal(sent, VERA, T2));
    expectOk(one.acceptGoal(yes, {}, LEADER, T3));
    const fix = (record: number, field: 'ready' | 'words', was: string) =>
      expectOk(
        one.correctWords({ record, field, was, text: 'Точнее' }, VERA, T4),
      );
    fix(4, 'words', 'Нет цен');
    fix(5, 'ready', 'Макет');
    fix(6, 'words', 'Да');
    const now = one.snapshot();
    for (const said of [
      now.nested?.returned?.words,
      now.nested?.submission?.ready,
      now.closed?.words,
    ]) {
      expect(said).toMatchObject({ text: 'Точнее' });
    }
  });
});
