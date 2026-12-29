import { describe, expect, it } from 'bun:test';
import { ProjectNoticeEvents } from '@polis/domain/projects/contract';
import { GetHistoryUcDef } from './history';
import { LaborModuleDef } from './labor';
import {
  GetCurrentUcDef,
  ListProjectsUcDef,
  ProjectsModuleDef,
} from './projects';

/** Записи о стадиях прошлого: их читают и после того, как стадий не стало. */
const PAST = [
  ...['stageAdded', 'stageChanged', 'stageDueMoved', 'stageSplit'],
  ...['stageRemoved', 'stageStarted', 'stageSubmitted', 'stageAccepted'],
  'stageReturned',
];

describe('стадий больше нет', () => {
  it('в договоре «Проектов» и «Труда» — ни операций, ни вестей, ни полей', () => {
    const names = [ProjectsModuleDef, LaborModuleDef].flatMap(({ useCases }) =>
      useCases.map(({ name }) => String(name)),
    );
    expect(names.filter((name) => /stage/i.test(name))).toEqual([]);
    expect(
      Object.keys(ProjectNoticeEvents).filter((name) => /^stage/.test(name)),
    ).toEqual([]);

    const goal = GetCurrentUcDef.output.entries.goals.pipe[0].item;
    const listed = ListProjectsUcDef.output.item;
    for (const { entries } of [goal, listed]) {
      const stagesOnly = [
        'progress',
        'nextDue',
        'lastMoveAt',
        'lastAcceptedAt',
      ];
      for (const field of stagesOnly) expect(entries).not.toHaveProperty(field);
    }
  });

  it('getHistory знает все девять видов записей о них', () => {
    const project = GetHistoryUcDef.output.options.find(
      ({ entries }) => entries.object.pipe[0].literal === 'project',
    );
    const kinds = project?.entries.records.pipe[0].item.options.map(
      ({ entries }) => String(entries.kind.literal),
    );
    expect(kinds).toEqual(expect.arrayContaining(PAST));
  });
});
