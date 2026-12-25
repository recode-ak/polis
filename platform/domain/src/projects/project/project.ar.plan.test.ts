import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  expectUntouched,
  LEADER,
  lastRecord,
  order,
  stageInput,
  stageOf,
  submission,
  T0,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withDue,
  withFirst,
  withStages,
} from './project.ar.fixture';

const reason = 'Ждём тексты';

const move = (project: ProjectAr, due: string | null, stage = 1, at = T1) =>
  project.moveStageDue({ stage, due, reason }, VERA, at);

const split = (project: ProjectAr, stage: number, ...names: string[]) =>
  project.splitStage({ stage, parts: names.map(stageInput), reason }, VERA, T1);

const remove = (project: ProjectAr, stage: number, at = T1) =>
  project.removeStage({ stage, reason }, VERA, at);

const dues = (project: ProjectAr, stage: number) => {
  const found = stageOf(project, stage);
  return [found?.firstDue, found?.due];
};

describe('ProjectAr.returnStage', () => {
  it('снова идёт, прежней сдачи на виду нет; это ход, но не приёмка', () => {
    const project = withFirst('submitted');

    expectOk(project.returnStage({ stage: 1, words: 'Нет цен' }, LEADER, T3));

    const { stages, progress, lastMoveAt, lastAcceptedAt } = project.details();
    expect(stages[0]?.state).toBe('started');
    expect(stages[0]?.submission).toBeUndefined();
    expect([progress.submitted, progress.started]).toEqual([0, 1]);
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3, undefined]);
    expect(lastRecord(project)).toEqual({
      kind: 'stageReturned',
      no: 6,
      at: T3,
      by: LEADER,
      stage: 1,
      words: 'Нет цен',
    });
  });

  it('сдали ещё раз — видна новая сдача', () => {
    const project = withFirst('submitted');
    expectOk(project.returnStage({ stage: 1, words: 'Нет цен' }, LEADER, T3));

    const again = { ...submission(1), ready: 'Цены добавлены' };
    expectOk(project.submitStage(again, VERA, T4));

    expect(stageOf(project, 1)?.submission).toMatchObject({
      at: T4,
      ready: { text: 'Цены добавлены', at: T4 },
    });
  });
});

describe('ProjectAr.moveStageDue', () => {
  it('перенесли: виден первый срок и нынешний, перенос посчитан', () => {
    const project = withDue('2027-02-15');

    expectOk(move(project, '2027-03-01'));
    expectOk(move(project, '2027-03-10'));

    expect(dues(project, 1)).toEqual(['2027-02-15', '2027-03-10']);
    expect(project.details().progress.dueMoves).toBe(2);
    expect(lastRecord(project)).toEqual({
      kind: 'stageDueMoved',
      no: 4,
      at: T1,
      by: VERA,
      stage: 1,
      due: '2027-03-10',
      reason,
      was: { due: '2027-03-01' },
    });
  });

  it('назвали впервые — первый срок есть, переноса нет', () => {
    const project = withStages(['Показ']);
    expectOk(move(project, '2027-02-15'));
    expect(dues(project, 1)).toEqual(['2027-02-15', '2027-02-15']);
    expect(project.details().progress.dueMoves).toBe(0);
  });

  it('сняли и назвали снова — два переноса, первый срок прежний', () => {
    const project = withDue('2027-02-15');

    expectOk(move(project, null));
    expect(dues(project, 1)).toEqual(['2027-02-15', undefined]);
    expect(project.details().progress.dueMoves).toBe(1);

    expectOk(move(project, '2027-04-01'));
    expect(dues(project, 1)).toEqual(['2027-02-15', '2027-04-01']);
    expect(project.details().progress.dueMoves).toBe(2);
  });

  it('другой стадии перенос не касается', () => {
    const project = withDue();
    expectOk(project.addStage(stageInput('Цели'), VERA, T0));
    expectOk(move(project, '2027-04-01', 2));
    expect(dues(project, 1)).toEqual(['2027-02-15', '2027-02-15']);
  });

  it('тот же срок или снять неназванный — PROJECT_NOTHING_CHANGED', () => {
    const named = withDue('2027-02-15');
    expectErr(move(named, '2027-02-15'), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(named, 2);
    const unnamed = withStages(['Показ']);
    expectErr(move(unnamed, null), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(unnamed, 2);
  });
});

describe('ProjectAr.changeStage', () => {
  it('новый текст и день правки; в записи — только то, что изменилось', () => {
    const project = withFirst('started');
    expect(stageOf(project, 1)?.changedAt).toBeUndefined();

    const said = { name: 'Замысел', result: 'Текст и цены', check: 'Прочесть' };
    expectOk(project.changeStage({ stage: 1, ...said, reason }, VERA, T2));

    expect(stageOf(project, 1)).toMatchObject({
      ...said,
      state: 'started',
      changedAt: T2,
    });
    expect(lastRecord(project)).toEqual({
      kind: 'stageChanged',
      no: 5,
      at: T2,
      by: VERA,
      stage: 1,
      result: 'Текст и цены',
      check: 'Прочесть',
      reason,
      was: { result: 'готово: Замысел', check: 'открыть: Замысел' },
    });
    expect(stageOf(project, 2)).toMatchObject(stageInput('Показ'));
  });

  it('назвали одно имя — остальное прежнее', () => {
    const project = withStages(['Замысел']);
    const input = { stage: 1, name: 'Суть', reason };
    expectOk(project.changeStage(input, VERA, T1));
    expect(stageOf(project, 1)).toMatchObject({
      ...stageInput('Замысел'),
      name: 'Суть',
    });
  });

  it('всё прежнее или ничего не названо — PROJECT_NOTHING_CHANGED', () => {
    const project = withStages(['Замысел']);
    for (const said of [stageInput('Замысел'), {}]) {
      const res = project.changeStage({ stage: 1, ...said, reason }, VERA, T1);
      expectErr(res, 'PROJECT_NOTHING_CHANGED');
    }
    expectUntouched(project, 2);
  });
});

describe('сданную не меняют, даже если менять нечего', () => {
  it.each([
    [
      'прежний текст',
      (p: ProjectAr) =>
        p.changeStage({ stage: 1, ...stageInput('Замысел'), reason }, VERA, T3),
    ],
    ['снять неназванный срок', (p: ProjectAr) => move(p, null, 1, T3)],
  ] as const)('%s — PROJECT_STAGE_WRONG_STATE', (_, act) => {
    const project = withFirst('submitted');
    expectErr(act(project), 'PROJECT_STAGE_WRONG_STATE');
    expectUntouched(project, 5);
  });
});

describe('день правки', () => {
  it('правили дважды — день второй; у убранной он остаётся', () => {
    const project = withStages(['Замысел']);
    for (const [name, at] of [
      ['Суть', T1],
      ['Смысл', T2],
    ] as const) {
      expectOk(project.changeStage({ stage: 1, name, reason }, VERA, at));
    }
    expect(stageOf(project, 1)?.changedAt).toBe(T2);

    expectOk(remove(project, 1, T3));

    expect(project.details().dropped[0]?.changedAt).toBe(T2);
  });
});

describe('ProjectAr.removeStage', () => {
  it('ушла из плана и видна отдельно: кто, когда, почему и с каким сроком', () => {
    const project = withDue('2027-02-15');
    expectOk(move(project, '2027-03-01'));

    expectOk(remove(project, 1, T2));

    const { stages, dropped, progress } = project.details();
    expect(stages).toEqual([]);
    expect(dropped).toEqual([
      {
        stage: 1,
        ...stageInput('Показ'),
        firstDue: '2027-02-15',
        due: '2027-03-01',
        state: 'removed',
        by: VERA,
        at: T2,
        reason: { text: reason, at: T2 },
      },
    ]);
    expect([progress.total, progress.removed]).toEqual([0, 1]);
    // Перенос у убранной не спрятать.
    expect(progress.dueMoves).toBe(1);
  });

  it('номер убранной не достаётся новой, и встать перед ней нельзя', () => {
    const project = withStages(['Замысел', 'Показ', 'Цели']);
    expectOk(remove(project, 2));

    // Стадий две, а номер 3 в плане есть: место ищется, а не сравнивается.
    const absent = { ...stageInput('Проба'), before: 2 };
    const res = project.addStage(absent, VERA, T2);
    expect(expectErr(res, 'PROJECT_STAGE_NOT_FOUND').payload).toEqual({
      stage: 2,
    });
    const added = { ...stageInput('Проба'), before: 3 };
    expect(expectOk(project.addStage(added, VERA, T2))).toBe(4);

    expect(order(project)).toEqual([
      [1, 'Замысел'],
      [4, 'Проба'],
      [3, 'Цели'],
    ]);
  });

  it('убранной в плане больше нет ни для какого действия', () => {
    const project = withStages(['Замысел']);
    expectOk(remove(project, 1));
    expectErr(remove(project, 1), 'PROJECT_STAGE_NOT_FOUND');
    expectErr(project.startStage(1, VERA, T2), 'PROJECT_STAGE_NOT_FOUND');
    expectUntouched(project, 3);
  });
});

describe('ProjectAr.splitStage', () => {
  it('части встают на место прежней по порядку, каждая не начата', () => {
    const project = withStages(['Замысел', 'Показ', 'Цели']);
    expectOk(project.startStage(2, VERA, T0));

    expect(expectOk(split(project, 2, 'Макет', 'Запуск'))).toEqual([4, 5]);

    expect(order(project)).toEqual([
      [1, 'Замысел'],
      [4, 'Макет'],
      [5, 'Запуск'],
      [3, 'Цели'],
    ]);
    const { stages, dropped, progress } = project.details();
    expect(stages.map(({ state }) => state)).toEqual(Array(4).fill('next'));
    expect(stages.map(({ splitFrom }) => splitFrom)).toEqual([
      undefined,
      2,
      2,
      undefined,
    ]);
    expect(dropped).toMatchObject([
      { stage: 2, name: 'Показ', state: 'split', by: VERA, at: T1 },
    ]);
    expect([progress.accepted, progress.total]).toEqual([0, 4]);
    expect([progress.split, progress.removed]).toEqual([1, 0]);
  });

  it('последняя стадия: части — в конце плана', () => {
    const project = withStages(['Замысел', 'Показ']);
    expectOk(split(project, 2, 'Макет', 'Запуск', 'Отзывы'));
    expect(order(project).map(([no]) => no)).toEqual([1, 3, 4, 5]);
  });

  it('части получают оба срока; сдвинуть у части — перенос', () => {
    const project = withDue('2027-02-15');
    expectOk(move(project, '2027-03-01'));

    expectOk(split(project, 1, 'Макет', 'Запуск'));

    expect(dues(project, 2)).toEqual(['2027-02-15', '2027-03-01']);
    expect(dues(project, 3)).toEqual(['2027-02-15', '2027-03-01']);
    expect(project.details().progress.dueMoves).toBe(1);
    expectOk(move(project, '2027-04-01', 2));
    expect(dues(project, 2)).toEqual(['2027-02-15', '2027-04-01']);
    expect(project.details().progress.dueMoves).toBe(2);
  });

  it('срок сняли до деления — назвать его у части всё равно перенос', () => {
    const project = withDue('2027-02-15');
    expectOk(move(project, null));
    expectOk(split(project, 1, 'Макет', 'Запуск'));
    expect(dues(project, 2)).toEqual(['2027-02-15', undefined]);

    expectOk(move(project, '2027-04-01', 2));

    expect(project.details().progress.dueMoves).toBe(2);
  });

  it('срока не было — нет и у частей', () => {
    const project = withStages(['Показ']);
    expectOk(split(project, 1, 'Макет', 'Запуск'));
    expect(dues(project, 2)).toEqual([undefined, undefined]);
  });

  it('часть делят снова: сроки те же, из какой выделена — видно', () => {
    const project = withDue('2027-02-15');
    expectOk(split(project, 1, 'Макет', 'Запуск'));

    expect(expectOk(split(project, 2, 'Эскиз', 'Чистовик'))).toEqual([4, 5]);

    expect(order(project).map(([no]) => no)).toEqual([4, 5, 3]);
    expect(stageOf(project, 4)).toMatchObject({
      splitFrom: 2,
      firstDue: '2027-02-15',
      due: '2027-02-15',
    });
    expect(project.details().dropped).toMatchObject([
      { stage: 1, state: 'split' },
      { stage: 2, state: 'split', splitFrom: 1 },
    ]);
  });
});

describe('добавлено после начала', () => {
  const added = (project: ProjectAr) =>
    project.details().progress.addedAfterStart;

  it('до начала первой — ноль; после — каждая, и убранная потом', () => {
    const project = withStages(['Замысел', 'Показ']);
    expect(added(project)).toBe(0);
    expectOk(project.startStage(1, VERA, T1));
    expect(added(project)).toBe(0);

    expectOk(project.addStage(stageInput('Мелочь'), VERA, T1));
    expectOk(project.addStage(stageInput('Проба'), VERA, T1));
    expectOk(remove(project, 3));

    expect(added(project)).toBe(2);
  });

  it('начатую убрали — новая всё равно добавлена после начала', () => {
    const project = withStages(['Замысел']);
    expectOk(project.startStage(1, VERA, T1));
    expectOk(remove(project, 1));

    expectOk(project.addStage(stageInput('Проба'), VERA, T2));

    expect(added(project)).toBe(1);
  });

  it('части разделённой — не добавленные', () => {
    const project = withFirst('started');
    expectOk(split(project, 2, 'Макет', 'Запуск'));
    expect(added(project)).toBe(0);
  });
});

describe('перемены плана — не ход', () => {
  it.each([
    [
      'правка',
      (p: ProjectAr) =>
        p.changeStage({ stage: 2, name: 'Суть', reason }, VERA, T4),
    ],
    ['перенос', (p: ProjectAr) => move(p, '2027-04-01', 2, T4)],
    ['деление', (p: ProjectAr) => split(p, 2, 'Макет', 'Запуск')],
    ['удаление', (p: ProjectAr) => remove(p, 2, T4)],
    [
      'исправление слов',
      (p: ProjectAr) => {
        const words = {
          record: 6,
          field: 'words',
          was: 'всё понятно',
        } as const;
        return p.correctWords({ ...words, text: 'да' }, LEADER, T4);
      },
    ],
  ] as const)('%s: дни хода и приёмки прежние', (_, act) => {
    const project = withFirst('accepted');
    expect(act(project).ok).toBe(true);
    const { lastMoveAt, lastAcceptedAt } = project.details();
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3, T3]);
  });
});

describe('ход ушедшей стадии', () => {
  const [first, second] = [stageInput('Макет'), stageInput('Запуск')];
  it.each([
    ['убрали', (p: ProjectAr) => remove(p, 1, T4)],
    [
      'разделили',
      (p: ProjectAr) =>
        p.splitStage({ stage: 1, parts: [first, second], reason }, VERA, T4),
    ],
  ] as const)('начатую %s — последний ход её же', (_, act) => {
    const project = withFirst('started');
    expect(act(project).ok).toBe(true);
    expect(project.details().lastMoveAt).toBe(T1);
  });

  it('возвращённую убрали — последний ход её возврат, приёмки не было', () => {
    const project = withFirst('submitted');
    expectOk(project.returnStage({ stage: 1, words: 'Нет цен' }, LEADER, T3));
    expectOk(remove(project, 1, T4));
    const { lastMoveAt, lastAcceptedAt } = project.summary();
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3, undefined]);
  });
});
