import { describe, expect, it } from 'bun:test';
import type { DealState } from './deeds.state';
import { stepsOfRows, sumOfSteps } from './steps';

const state = (step: DealState['step'], more: Partial<DealState> = {}) => ({
  ...{ step, at: 1 },
  ...more,
});

describe('sumOfSteps', () => {
  it('складывает по состояниям; нулей нет, а считать нечего — нет и суммы', () => {
    expect(
      sumOfSteps([{ started: 2, next: 0 }, undefined, { started: 1, done: 1 }]),
    ).toEqual({ started: 3, done: 1 });
    expect(sumOfSteps([undefined, {}])).toBeUndefined();
  });
});

describe('stepsOfRows: счёт компании по её строкам', () => {
  it('с целями внутри — ими, а не собой; без них цель — сама', () => {
    expect(
      stepsOfRows([
        { goalsTotal: 2, steps: { next: 1, submitted: 1 } },
        { goalsTotal: 1, steps: { next: 1 }, state: state('started') },
        { goalsTotal: 0, state: state('accepted') },
      ]),
    ).toEqual({ submitted: 1, next: 2, accepted: 1 });
  });

  it('о цели рассказало приложение — она сама; о проекте — ничего', () => {
    expect(stepsOfRows([{ state: state('started') }, {}])).toEqual({
      started: 1,
    });
  });

  it('цели внутри стоят, а двигаться было нечему, закрытая раньше — не в счёте', () => {
    expect(
      stepsOfRows([
        { goalsTotal: 3, state: state('started') },
        { goalsTotal: 0, state: state('accepted', { earlier: true }) },
      ]),
    ).toBeUndefined();
  });
});
