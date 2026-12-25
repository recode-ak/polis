import { describe, expect, it } from 'bun:test';
import { ProjectStages } from './project-stages';

const NOON = Date.UTC(2027, 0, 11, 12);

/** Ходы — не по порядку: раньше всех начался второй. */
const work = [{ startedAt: NOON + 5 }, { startedAt: NOON }];

type Row = [
  stage: number,
  state: 'next' | 'started' | 'submitted',
  at?: number,
];

const stages = (...rows: Row[]) =>
  new ProjectStages({
    stages: rows.map(([stage, state, at]) => ({
      ...{ stage, state, name: `Стадия ${stage}` },
      ...(at !== undefined && { started: { at } }),
    })),
    dropped: [{ stage: 9, name: 'Убранная' }],
  } as never);

describe('ProjectStages', () => {
  it('работа ложится в единственную идущую, начатую раньше неё', () => {
    const plan = stages(
      [1, 'submitted', NOON - 9],
      [3, 'started', NOON - 1],
      [2, 'next'],
    );
    expect(plan.forWork(work)).toBe(3);
  });

  it('не идёт ни одна, идут две, начата вместе с работой или позже — без стадии', () => {
    for (const plan of [
      stages(),
      stages([1, 'next'], [2, 'submitted', NOON - 9]),
      stages([1, 'started', NOON - 9], [2, 'started', NOON - 1]),
      stages([1, 'started', NOON]),
      stages([1, 'started', NOON + 1]),
    ]) {
      expect(plan.forWork(work)).toBeUndefined();
    }
  });

  it('названная агентом и есть в плане — она, хоть идёт другая', () => {
    const plan = stages([1, 'submitted', NOON - 9], [3, 'started', NOON - 1]);
    expect(plan.forWork(work, 1)).toBe(1);
  });

  it('названной в плане нет или её убрали — как без неё', () => {
    const plan = stages([3, 'started', NOON - 1]);
    for (const named of [7, 9]) expect(plan.forWork(work, named)).toBe(3);
    expect(stages([1, 'next']).forWork(work, 7)).toBeUndefined();
  });

  it('имя — нынешнее, и у ушедшей из плана', () => {
    const plan = stages([1, 'started', 0], [3, 'next']);
    expect(plan.named(3)).toEqual({ stage: 3, name: 'Стадия 3' });
    expect(plan.named(9)).toEqual({ stage: 9, name: 'Убранная' });
    expect(plan.named(undefined)).toBeUndefined();
  });
});
