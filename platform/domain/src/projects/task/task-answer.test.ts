import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { GetTaskUcDef } from './uc/get-task.uc';
import { ListAppTasksUcDef } from './uc/list-app-tasks.uc';
import { ListAuthoredTasksUcDef } from './uc/list-authored-tasks.uc';
import { ListPersonTasksUcDef } from './uc/list-person-tasks.uc';
import { ListTasksUcDef } from './uc/list-tasks.uc';

/** То, чего сегодня нет, а завтра придёт: прежний клиент обязан прочесть. */
const summary = {
  taskId: testUuid('task'),
  polis: { polisId: testUuid('polis'), name: 'u7-dev' },
  text: 'Позвонить в типографию',
  ...{ state: 'postponed', since: 0 },
};
const person = { personId: testUuid('vera') };
const assignee = { person, how: 'drawn', at: 0, left: false };

describe('ответы о задаче: прежний клиент прочтёт и будущую', () => {
  it('getTask: незнакомое состояние, без автора и исполнителя', () => {
    const task = { ...summary, vacant: true };
    expect(v.parse(GetTaskUcDef.output, task)).toEqual(task);
  });

  it('getTask: незнакомо, как стал исполнителем', () => {
    const task = { ...summary, assignee, vacant: false };
    expect(v.parse(GetTaskUcDef.output, task)).toEqual(task);
  });

  it('getTask: стала целью — её id', () => {
    const closed = { at: 0, projectId: testUuid('goal') };
    const task = { ...summary, state: 'became', vacant: false, closed };
    expect(v.parse(GetTaskUcDef.output, task)).toEqual(task);
  });

  it('getTask: перенесённая — дни начала и конца', () => {
    const happened = { day: '2026-05-04', imported: true };
    const closed = { at: 0, happened: { ...happened, day: '2026-05-11' } };
    const task = { ...summary, happened, vacant: false, closed };
    expect(v.parse(GetTaskUcDef.output, task)).toEqual(task);
  });

  it.each([ListTasksUcDef, ListAuthoredTasksUcDef, ListAppTasksUcDef])(
    '$name: то же, что у getTask',
    ({ output }) => {
      const tasks = [
        { ...summary, vacant: true },
        { ...summary, assignee, vacant: false },
      ];
      expect(v.parse(output, tasks)).toEqual(tasks);
    },
  );

  it('listPersonTasks: незнакомое состояние, без автора', () => {
    expect(v.parse(ListPersonTasksUcDef.output, [summary])).toEqual([summary]);
  });

  it('задача приложения: новое поле внутри app прежнему не мешает', () => {
    const app = { name: 'u7-crm', kind: 'callBack', key: 'k1', refs: {} };
    const task = { ...summary, app: { ...app, since: 0 } };
    const said = { ...task, app: { ...task.app, tone: 'soft' } };
    expect(v.parse(ListPersonTasksUcDef.output, [said])).toEqual([task]);
  });
});
