import { describe, expect, it } from 'bun:test';
import type { Result } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  type ProjectError,
  stageInput,
  stageOf,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withDue,
  withFirst,
  withStages,
} from './project.ar.fixture';

// Причину правки можно не назвать; перенести или снять срок без неё нельзя.
// Правка с причиной — тесты самих правок рядом.

const JUNE = '2027-06-01';
const JULY = '2027-07-01';
const reason = 'Заказчик попросил';

/** Правки без причины. */
const change = (project: ProjectAr, said: object, at = T1) =>
  project.changeDetails(said, LEADER, at);
const move = (project: ProjectAr, due: string | null, stage = 1) =>
  project.moveStageDue({ stage, due }, VERA, T1);
const rewrite = (project: ProjectAr, said: object, stage = 1) =>
  project.changeStage({ stage, ...said }, VERA, T1);

/** Как это прочтёт клиент: полей, которых нет, в JSON тоже нет. */
const asJson = (value: unknown) => JSON.parse(JSON.stringify(value));

const count = (project: ProjectAr) => project.snapshot().records.length;

/** Отказ «нужна причина», и записей не прибавилось. */
function expectReasonAsked(
  project: ProjectAr,
  act: (project: ProjectAr) => Result<unknown, ProjectError>,
) {
  const records = count(project);
  expectErr(act(project), 'PROJECT_REASON_REQUIRED');
  expectUntouched(project, records);
}

describe('правка без причины: записана, причины в записи и истории нет', () => {
  it.each([
    ['имя', { name: 'polis' }, { name: 'open-polis' }],
    ['результат', { result: 'Р' }, { result: 'Любая компания живёт полисом' }],
    ['заказчик', { customer: 'Клиника' }, { customer: 'Мастерские' }],
    ['заказчик снят', { customer: null }, { customer: 'Мастерские' }],
  ])('проект, %s', (_, said, was) => {
    const project = create({ customer: 'Мастерские', due: JUNE });

    expectOk(change(project, said));

    const record = { kind: 'changed', no: 2, at: T1, by: LEADER, ...said };
    expect(asJson(lastRecord(project))).toEqual(record);
    expect(asJson(project.history(T1))).toEqual([{ ...record, was }]);
  });

  it.each([
    ['имя', { name: 'Суть' }, 'name'],
    ['что будет готово', { result: 'Р' }, 'result'],
    ['как проверить', { check: 'Прочесть' }, 'check'],
  ] as const)('стадия, %s', (_, said, field) => {
    const project = withStages(['Замысел']);

    expectOk(rewrite(project, said));

    const was = { [field]: stageInput('Замысел')[field] };
    const mark = { kind: 'stageChanged', no: 3, at: T1, by: VERA, stage: 1 };
    expect(asJson(lastRecord(project))).toEqual({ ...mark, ...said });
    expect(asJson(project.history(T1))).toEqual([{ ...mark, ...said, was }]);
  });
});

describe('срок назвали впервые — причина не нужна', () => {
  it('у проекта: один и вместе с именем', () => {
    for (const said of [{ due: JUNE }, { due: JUNE, name: 'polis' }]) {
      const project = create();
      expectOk(change(project, said));
      expect(project.details()).toMatchObject({ ...said, firstDue: JUNE });
      expect(asJson(project.history(T1)[0])).not.toHaveProperty('reason');
    }
  });

  it('у стадии: в истории — новый срок и ничего до него', () => {
    const project = withStages(['Показ']);
    expectOk(move(project, JUNE));
    expect(stageOf(project, 1)?.firstDue).toBe(JUNE);
    expect(asJson(project.history(T1))).toEqual([
      {
        kind: 'stageDueMoved',
        no: 3,
        at: T1,
        by: VERA,
        stage: 1,
        due: JUNE,
        was: {},
      },
    ]);
  });

  it('у части стадии, которой срока не называли', () => {
    const project = withStages(['Показ']);
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    expectOk(project.splitStage({ stage: 1, parts, reason }, VERA, T1));
    expectOk(move(project, JUNE, 3));
    expect(stageOf(project, 3)?.due).toBe(JUNE);
  });
});

describe('срок перенесли или сняли без причины — PROJECT_REASON_REQUIRED', () => {
  it.each([
    ['перенести', { due: JULY }],
    ['снять', { due: null }],
    ['перенести вместе с именем', { due: JULY, name: 'polis' }],
    ['снять вместе с заказчиком', { due: null, customer: 'Клиника' }],
  ])('у проекта: %s', (_, said) => {
    // Срок назван при заведении — он уже первый.
    expectReasonAsked(create({ due: JUNE }), (p) => change(p, said));
  });

  it('у проекта: сняли и называют снова, хоть и прежний', () => {
    const project = create();
    expectOk(change(project, { due: JUNE }));
    expectOk(change(project, { due: null, reason }, T2));
    for (const due of [JUNE, JULY]) {
      expectReasonAsked(project, (p) => change(p, { due }));
    }
    expectOk(change(project, { due: JULY, reason }, T3));
  });

  it.each([
    ['перенести', JULY],
    ['снять', null],
  ])('у стадии: %s', (_, due) => {
    expectReasonAsked(withDue(JUNE), (p) => move(p, due));
  });

  it('у стадии: сняли и называют снова', () => {
    const project = withDue(JUNE);
    expectOk(project.moveStageDue({ stage: 1, due: null, reason }, VERA, T1));
    expectReasonAsked(project, (p) => move(p, JUNE));
  });

  it.each([
    ['стоял', false],
    ['был и его сняли', true],
  ])('у части стадии, срок которой %s', (_, isDropped) => {
    const project = withDue(JUNE);
    if (isDropped) {
      const dropped = { stage: 1, due: null, reason };
      expectOk(project.moveStageDue(dropped, VERA, T1));
    }
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    expectOk(project.splitStage({ stage: 1, parts, reason }, VERA, T1));
    expectReasonAsked(project, (p) => move(p, JULY, 3));
  });
});

it('срок прежний, а имя новое — это не перенос: записано без причины', () => {
  const project = create({ due: JUNE });
  expectOk(change(project, { name: 'polis', due: JUNE }));
  expect(asJson(lastRecord(project))).toEqual({
    kind: 'changed',
    no: 2,
    at: T1,
    by: LEADER,
    name: 'polis',
  });
});

describe('прежние отказы идут раньше отказа о причине', () => {
  const closed = () => {
    const project = allAccepted({ due: JUNE });
    expectOk(project.complete(LEADER, T4));
    project.pullEvents();
    return project;
  };

  /** Первой стадии назван срок, и она сдана: переносить его поздно. */
  const submitted = () => {
    const project = withDue(JUNE);
    expectOk(project.startStage(1, VERA, T1));
    const said = { stage: 1, ready: 'Готово', where: 'example.org' };
    expectOk(project.submitStage(said, VERA, T2));
    return project;
  };

  it.each<
    [
      ProjectError['code'],
      () => ProjectAr,
      (p: ProjectAr) => Result<unknown, ProjectError>,
    ]
  >([
    ['PROJECT_CLOSED', closed, (p) => change(p, { due: JULY })],
    ['PROJECT_CLOSED', closed, (p) => move(p, JULY)],
    ['PROJECT_STAGE_NOT_FOUND', () => withDue(JUNE), (p) => move(p, JULY, 2)],
    ['PROJECT_STAGE_WRONG_STATE', submitted, (p) => move(p, JULY)],
    [
      'PROJECT_NOTHING_CHANGED',
      () => create({ due: JUNE }),
      (p) => change(p, { due: JUNE }),
    ],
    ['PROJECT_NOTHING_CHANGED', () => withDue(JUNE), (p) => move(p, JUNE)],
  ])('%s', (code, build, act) => {
    const project = build();
    const records = count(project);
    expectErr(act(project), code);
    expectUntouched(project, records);
  });
});

describe('причину, которую не назвали, позже не добавить', () => {
  const correct = (project: ProjectAr, record: number) =>
    project.correctWords({ record, field: 'reason', text: 'иначе' }, VERA, T4);

  it.each<[string, (p: ProjectAr) => Result<unknown, ProjectError>]>([
    ['правка проекта', (p) => change(p, { name: 'polis' })],
    ['правка стадии', (p) => rewrite(p, { name: 'Суть' })],
    ['первый срок стадии', (p) => move(p, JUNE)],
  ])('%s — PROJECT_WORDS_ABSENT', (_, act) => {
    const project = withFirst('next');
    expectOk(act(project));

    const { payload } = expectErr(correct(project, 4), 'PROJECT_WORDS_ABSENT');

    expect(payload).toEqual({ record: 4, field: 'reason' });
    expectUntouched(project, 4);
  });

  it('у соседней правки причина есть — исправляется только она', () => {
    const project = create();
    expectOk(change(project, { name: 'А' }));
    expectOk(change(project, { name: 'Б', reason }, T2));

    expectOk(correct(project, 3));

    const [bare, said] = project.history(T1);
    expect(asJson(bare)).not.toHaveProperty('reason');
    expect(said).toHaveProperty('reason', {
      text: 'иначе',
      at: T4,
      previous: [{ text: reason, at: T2 }],
    });
  });
});
