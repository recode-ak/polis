import { expect } from 'bun:test';
import type { ErrorOf } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import type { ProjectErrors } from './project.errors';
import type { AcceptanceBasis, StageState } from './project.state';

export const ID = testUuid('project');
export const POLIS = testUuid('polis');
/** Свой полис проекта. */
export const TEAM = testUuid('team');
export const LEADER = testUuid('nurbolat');
/** Ведёт проект. */
export const VERA = testUuid('vera');
/** Проекта не ведёт. */
export const OLEG = testUuid('oleg');
export const T0 = Date.UTC(2026, 11, 23);
export const T1 = Date.UTC(2027, 0, 11);
export const T2 = Date.UTC(2027, 0, 12);
export const T3 = Date.UTC(2027, 1, 3);
/** После всего, что записал стенд. */
export const T4 = Date.UTC(2027, 1, 5);

/** Любой отказ проекта. */
export type ProjectError = ErrorOf<
  (typeof ProjectErrors)[keyof typeof ProjectErrors]
>;

/** Счёт проекта, где ещё ничего не случилось. */
export const NO_PROGRESS = {
  accepted: 0,
  total: 0,
  submitted: 0,
  started: 0,
  addedAfterStart: 0,
  removed: 0,
  split: 0,
  dueMoves: 0,
};

export const create = (
  extra: {
    customer?: string;
    due?: string;
    ownPolisId?: string;
    current?: true;
    fromTask?: { taskId: string; text: string };
  } = {},
) =>
  expectOk(
    ProjectAr.create(
      {
        uuid: ID,
        polisId: POLIS,
        name: 'open-polis',
        result: 'Любая компания живёт полисом',
        managerId: VERA,
        ...extra,
      },
      LEADER,
      T0,
    ),
  );

export const stageInput = (name: string) => ({
  name,
  result: `готово: ${name}`,
  check: `открыть: ${name}`,
});

/** Проект со стадиями по порядку, каждая ещё впереди. */
export const withStages = (names: string[], extra = {}) => {
  const project = create(extra);
  for (const name of names) {
    expectOk(project.addStage(stageInput(name), VERA, T0));
  }
  return project;
};

/** Проект с одной стадией, у которой назван срок. */
export const withDue = (due = '2027-02-15') => {
  const project = create();
  expectOk(project.addStage({ ...stageInput('Показ'), due }, VERA, T0));
  return project;
};

export const submission = (stage: number) => ({
  stage,
  ready: 'Список проектов',
  where: 'https://polis.example/projects',
});

/** Проект из двух стадий, где у первой названное состояние. */
export const withFirst = (
  state: StageState,
  extra = {},
  basis: AcceptanceBasis = 'own',
) => {
  const project = withStages(['Замысел', 'Показ'], extra);
  if (state === 'next') return project;
  expectOk(project.startStage(1, VERA, T1));
  if (state === 'started') return project;
  expectOk(project.submitStage(submission(1), VERA, T2));
  if (state === 'submitted') return project;
  const accepted = { stage: 1, words: 'всё понятно', basis };
  expectOk(project.acceptStage(accepted, LEADER, T3));
  return project;
};

/** Проект, где приняты все стадии: их одна. */
export const allAccepted = (extra = {}, basis: AcceptanceBasis = 'own') => {
  const project = withStages(['Замысел'], extra);
  accept(project, 1, { basis });
  return project;
};

/** Стадию начали, сдали и приняли. */
export function accept(
  project: ProjectAr,
  stage: number,
  {
    at = T3,
    basis = 'own',
  }: { readonly at?: number; readonly basis?: AcceptanceBasis } = {},
) {
  expectOk(project.startStage(stage, VERA, at));
  expectOk(project.submitStage(submission(stage), VERA, at));
  expectOk(project.acceptStage({ stage, words: 'да', basis }, LEADER, at));
}

/** Номера и имена стадий в том порядке, в котором их делают. */
export const order = (project: ProjectAr) =>
  project.details().stages.map(({ stage, name }) => [stage, name]);

/** Стадия плана по номеру. */
export const stageOf = (project: ProjectAr, no: number) =>
  project.details().stages.find(({ stage }) => stage === no);

type Recorded = { readonly kind: string; readonly [field: string]: unknown };

/** Что записано с прошлого вопроса: вид записи и её содержание, по порядку. */
export const said = (project: ProjectAr): readonly Recorded[] =>
  project.pullEvents().map(({ name, payload }) => ({
    kind: name.replace('projects.project.', ''),
    ...payload,
  }));

export const lastRecord = (project: ProjectAr) => said(project).at(-1);

/** Отказ ничего не оставил: ни события, ни занятого номера. */
export function expectUntouched(project: ProjectAr, records: number) {
  expect(project.snapshot().lastRecord).toBe(records);
  const events = project.pullEvents();
  expect(
    events.filter(({ payload }) => !('no' in payload) || payload.no > records),
  ).toEqual([]);
}
