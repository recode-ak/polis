import { expect, it } from 'bun:test';
import { ProjectAr, TaskAr } from '@polis/domain/projects';
import { expectOk, testUuid } from 'dmg-core/testing';
import { ProjectJsonRepo } from '../infra/project.json-repo';
import { goalsOf } from './task-view';

const [POLIS, VERA] = [testUuid('polis'), testUuid('vera')];

const goal = (no: number) => {
  const content = { polisId: POLIS, name: `Цель ${no}`, result: 'Готово' };
  const input = { uuid: testUuid(`goal-${no}`), ...content, managerId: VERA };
  return expectOk(ProjectAr.create(input, VERA, 0));
};

const taskIn = (goal: ProjectAr | undefined, no: number) =>
  expectOk(
    TaskAr.create(
      {
        ...{ uuid: testUuid(`task-${no}`), polisId: POLIS },
        ...(goal && { goal: { projectId: goal.uuid, name: goal.name } }),
        ...{ text: 'Позвонить', assigneeId: VERA },
      },
      VERA,
      0,
    ),
  );

/** Дела в памяти и сколько раз их прочли. */
const counted = (projects: readonly ProjectAr[]) => {
  const seen = { reads: 0 };
  const repo = new ProjectJsonRepo({
    read: async () => {
      seen.reads += 1;
      return projects.map((project) => project.snapshot());
    },
    write: async () => {},
  });
  return { seen, repo };
};

it('тридцать задач в тридцати целях: дела читаются один раз', async () => {
  const goals = Array.from({ length: 30 }, (_, no) => goal(no));
  const { seen, repo } = counted(goals);

  const named = await goalsOf(repo, goals.map(taskIn));

  expect(named.size).toBe(30);
  expect(named.get(testUuid('goal-7'))).toEqual({
    projectId: testUuid('goal-7'),
    name: 'Цель 7',
  });
  expect(seen.reads).toBe(1);
});

it('все задачи в «Текущих» — дела не читаются', async () => {
  const { seen, repo } = counted([goal(1)]);
  expect((await goalsOf(repo, [taskIn(undefined, 1)])).size).toBe(0);
  expect(seen.reads).toBe(0);
});
