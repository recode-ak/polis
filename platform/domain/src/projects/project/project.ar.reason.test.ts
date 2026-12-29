import { describe, expect, it } from 'bun:test';
import type { Result } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  type ProjectError,
  T1,
  T2,
  T3,
  T4,
} from './project.ar.fixture';

// Причину правки можно не назвать; перенести или снять срок без неё нельзя.
// Правка с причиной — тесты самих правок рядом.

const JUNE = '2027-06-01';
const JULY = '2027-07-01';
const reason = 'Заказчик попросил';

/** Правки без причины. */
const change = (project: ProjectAr, said: object, at = T1) =>
  project.changeDetails(said, LEADER, at);
const count = (project: ProjectAr) => project.snapshot().lastRecord;

/** Отказ «нужна причина», и записей не прибавилось. */
function expectReasonAsked(
  project: ProjectAr,
  act: (project: ProjectAr) => Result<unknown, ProjectError>,
) {
  const records = count(project);
  expectErr(act(project), 'PROJECT_REASON_REQUIRED');
  expectUntouched(project, records);
}

describe('правка без причины: записана, причины в событии нет', () => {
  it.each([
    ['имя', { name: 'polis' }, { name: 'open-polis' }],
    ['результат', { result: 'Р' }, { result: 'Любая компания живёт полисом' }],
    ['заказчик', { customer: 'Клиника' }, { customer: 'Мастерские' }],
    ['заказчик снят', { customer: null }, { customer: 'Мастерские' }],
  ])('проект, %s', (_, said, was) => {
    const project = create({ customer: 'Мастерские', due: JUNE });

    expectOk(change(project, said));

    const record = { kind: 'changed', no: 2, at: T1, by: LEADER, ...said };
    expect(lastRecord(project)).toEqual({ ...record, was });
  });
});

describe('срок назвали впервые — причина не нужна', () => {
  it('у проекта: один и вместе с именем', () => {
    for (const said of [{ due: JUNE }, { due: JUNE, name: 'polis' }]) {
      const project = create();
      expectOk(change(project, said));
      expect(project.details()).toMatchObject({ ...said, firstDue: JUNE });
      expect(lastRecord(project)?.reason).toBeUndefined();
    }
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
});

it('срок прежний, а имя новое — это не перенос: записано без причины', () => {
  const project = create({ due: JUNE });
  expectOk(change(project, { name: 'polis', due: JUNE }));
  expect(lastRecord(project)).toEqual({
    kind: 'changed',
    no: 2,
    at: T1,
    by: LEADER,
    name: 'polis',
    was: { name: 'open-polis' },
  });
});

describe('прежние отказы идут раньше отказа о причине', () => {
  const closed = () => {
    const project = create({ due: JUNE });
    expectOk(project.complete(LEADER, T4, 'Сдано'));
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
    [
      'PROJECT_NOTHING_CHANGED',
      () => create({ due: JUNE }),
      (p) => change(p, { due: JUNE }),
    ],
  ])('%s', (code, build, act) => {
    const project = build();
    const records = count(project);
    expectErr(act(project), code);
    expectUntouched(project, records);
  });
});
