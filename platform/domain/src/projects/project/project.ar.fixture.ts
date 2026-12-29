import { expect } from 'bun:test';
import type { ErrorOf } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import type { ProjectErrors } from './project.errors';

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
