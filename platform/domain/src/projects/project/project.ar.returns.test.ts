import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  LEADER,
  OLEG,
  stageInput,
  stageOf,
  submission,
  T1,
  T3,
  T4,
  VERA,
  withFirst,
} from './project.ar.fixture';

const reason = 'Не нужна';

/** Дни после всего, что записал стенд; у каждого шага свой. */
const day = (no: number) => T4 + no;

const giveBack = (project: ProjectAr, words: string, by: string, at: number) =>
  expectOk(project.returnStage({ stage: 1, words }, by, at));

const submit = (project: ProjectAr, at: number, stage = 1) =>
  expectOk(project.submitStage(submission(stage), VERA, at));

/** Стадию 1 вернули трижды: третий раз — словами первого. */
const thrice = () => {
  const project = withFirst('submitted');
  giveBack(project, 'Нет цен', LEADER, day(1));
  submit(project, day(2));
  giveBack(project, 'Нет сроков', VERA, day(3));
  submit(project, day(4));
  giveBack(project, 'Нет цен', OLEG, day(5));
  return project;
};

const STARTED = { by: VERA, at: T1 };
const THIRD = {
  times: 3,
  by: OLEG,
  at: day(5),
  words: { text: 'Нет цен', at: day(5) },
};

/** Начало и возврат стадии 1, где бы она ни была. */
const path = (project: ProjectAr) => {
  const { stages, dropped } = project.details();
  const found = [...stages, ...dropped].find(({ stage }) => stage === 1);
  return [found?.started, found?.returned];
};

describe('кто начал и что вернули', () => {
  it('не начата — ни того, ни другого; начата — кто и когда', () => {
    expect(path(withFirst('next'))).toEqual([undefined, undefined]);
    expect(path(withFirst('started'))).toEqual([STARTED, undefined]);
    expect(path(withFirst('accepted'))).toEqual([STARTED, undefined]);
  });

  it('вернули — кто, когда и что доделать; день начала прежний, сдачи нет', () => {
    const project = withFirst('submitted');

    giveBack(project, 'Нет цен', LEADER, T3);

    const words = { text: 'Нет цен', at: T3 };
    const returned = { times: 1, by: LEADER, at: T3, words };
    expect(path(project)).toEqual([STARTED, returned]);
    expect(stageOf(project, 1)?.submission).toBeUndefined();
  });

  it('вернули трижды — число и последний, хоть слова и как в первый раз', () => {
    expect(path(thrice())).toEqual([STARTED, THIRD]);
  });

  it('сдали снова и приняли — возврат остаётся на виду', () => {
    const project = thrice();
    submit(project, day(6));
    expect(path(project)).toEqual([STARTED, THIRD]);

    const accepted = { stage: 1, words: 'да', basis: 'own' } as const;
    expectOk(project.acceptStage(accepted, LEADER, day(7)));

    expect(path(project)).toEqual([STARTED, THIRD]);
    expect(stageOf(project, 1)?.submission?.at).toBe(day(6));
  });

  it.each([
    [
      'обещанное переписали',
      (p: ProjectAr, at: number) =>
        p.changeStage({ stage: 1, result: 'Меньше', reason }, LEADER, at),
    ],
    [
      'срок назвали',
      (p: ProjectAr, at: number) =>
        p.moveStageDue({ stage: 1, due: '2027-03-01', reason }, LEADER, at),
    ],
  ] as const)('после возврата %s — начало и возврат прежние', (_, act) => {
    const started = withFirst('started');
    expectOk(act(started, day(6)));
    expect(path(started)).toEqual([STARTED, undefined]);

    const returned = thrice();
    expectOk(act(returned, day(6)));
    expect(path(returned)).toEqual([STARTED, THIRD]);
  });

  it('возвращённую разделили — возврат у неё, у частей его нет', () => {
    const project = thrice();
    const parts = [stageInput('Раз'), stageInput('Два')];
    expectOk(project.splitStage({ stage: 1, parts, reason }, LEADER, day(6)));

    expect(path(project)).toEqual([STARTED, THIRD]);
    for (const part of [3, 4]) {
      expect(stageOf(project, part)?.started).toBeUndefined();
      expect(stageOf(project, part)?.returned).toBeUndefined();
    }
  });

  it('возвращённую убрали — возврат остаётся рядом с причиной', () => {
    const project = thrice();
    expectOk(project.removeStage({ stage: 1, reason }, LEADER, day(6)));

    expect(path(project)).toEqual([STARTED, THIRD]);
    expect(project.details().dropped).toMatchObject([
      { stage: 1, by: LEADER, at: day(6), reason: { text: reason } },
    ]);
  });

  it('проект остановили — начало и возврат видны', () => {
    const project = thrice();
    expectOk(project.stop(reason, LEADER, day(6)));
    expect(path(project)).toEqual([STARTED, THIRD]);
  });

  it('слова возврата исправили дважды — обе прежние редакции рядом', () => {
    const project = withFirst('submitted');
    giveBack(project, 'Нет цен', LEADER, T3);
    const correct = (was: string, text: string, at: number) => {
      const words = { record: 6, field: 'words', was, text } as const;
      expectOk(project.correctWords(words, LEADER, at));
    };
    correct('Нет цен', 'Нет сроков', day(1));
    correct('Нет сроков', 'Нет цен', day(2));

    expect(stageOf(project, 1)?.returned).toEqual({
      times: 1,
      by: LEADER,
      at: T3,
      words: {
        text: 'Нет цен',
        at: day(2),
        previous: [
          { text: 'Нет цен', at: T3 },
          { text: 'Нет сроков', at: day(1) },
        ],
      },
    });
  });

  it('исправили слова прежнего возврата — последний не меняется', () => {
    const project = thrice();
    const first = { record: 6, field: 'words', was: 'Нет цен' } as const;
    expectOk(project.correctWords({ ...first, text: 'Мало' }, LEADER, day(6)));
    expect(stageOf(project, 1)?.returned).toEqual(THIRD);
  });

  it('у каждой стадии свои начало, возврат и их число', () => {
    const project = thrice();
    expect(stageOf(project, 2)?.started).toBeUndefined();
    expect(stageOf(project, 2)?.returned).toBeUndefined();

    expectOk(project.startStage(2, OLEG, day(6)));
    submit(project, day(7), 2);
    const words = 'Не то';
    expectOk(project.returnStage({ stage: 2, words }, LEADER, day(8)));

    expect(stageOf(project, 2)?.started).toEqual({ by: OLEG, at: day(6) });
    expect(stageOf(project, 2)?.returned).toEqual({
      times: 1,
      by: LEADER,
      at: day(8),
      words: { text: words, at: day(8) },
    });
    expect(path(project)).toEqual([STARTED, THIRD]);
  });
});
