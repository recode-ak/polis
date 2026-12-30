import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Trace, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Итог дня и метки на вложенных целях: дерево заводят настоящие операции
// «Проектов», модель — поддельный сервис. Каждый шаг — новое приложение.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 5:00 по Asia/Oral 11 января. */
const DAWN = Date.UTC(2027, 0, 11);
const TODAY = '2027-01-11';
const LEADER = testUuid('leader');
const people = [person({ uuid: LEADER, name: 'Вера', telegramId: 1 })];
const basis = 'так решили';

const dir = useTempDir('app-day-summary-goals-');
let model: Bun.Server<undefined>;
let now: number;
let asked: number;
beforeEach(() => {
  [now, asked] = [DAWN + HOUR, 0];
  model = Bun.serve({
    ...{ hostname: '127.0.0.1', port: 0 },
    fetch: () => {
      asked += 1;
      const content = JSON.stringify({ text: 'Вместе', people: [], drop: [] });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
});
afterEach(() => model.stop(true));

const app = () =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const act = async <T = { projectId: string }>(
  path: string,
  input: object,
  name = 'cli',
) => {
  const [module = '', uc = ''] = path.split('.');
  const by = new UserCaller({ uuid: LEADER });
  const requestId = crypto.randomUUID();
  const trace = Trace.fromRequest({ requestId, channel: { name } });
  const res = app().dispatchByName(module, { uc, input }, by, trace);
  return expectOk(await res) as T;
};
const collect = async () => {
  const { collectDaySummaries: res } = await app().runJobs();
  if (!res) throw new Error('задания итога нет');
  expect(expectOk(res).failed).toBe(0);
};

type Summary = {
  readonly id: string;
  readonly made: string;
  readonly missed: number;
  readonly standing?: object;
  readonly goal?: { readonly projectId: string };
};
/** Итоги одного места: цели или полиса, без целей в нём. */
const summariesOf = async (place: { goalId?: string; polisId?: string }) => {
  const input = { ...place, from: TODAY, to: TODAY };
  const { summaries } = await act<{ summaries: readonly Summary[] }>(
    'reports.listDaySummaries',
    input,
  );
  return summaries.filter(({ goal }) => goal?.projectId === place.goalId);
};
/** Записи, вошедшие в итог места. */
const entered = async (place: { goalId?: string; polisId?: string }) => {
  const [summary] = await summariesOf(place);
  if (!summary) return undefined;
  const { entered } = await act<{ entered: { words: { text: string } }[] }>(
    'reports.listSummaryEntries',
    { summaryId: summary.id },
  );
  return entered.map(({ words }) => words.text).toSorted();
};
const markOf = async (place: object) =>
  (
    await act<{
      active?: {
        mark: string;
        polis: { polisId: string };
        goal?: { projectId: string };
      };
    }>('reports.getReportingMark', place)
  ).active;

let company: string;
let outer: string;
let middle: string;
let leaf: string;
const said = (text: string, goalId: string) =>
  act('reports.writeReport', {
    ...{ reportId: testUuid(text), polisId: company, goalId },
    ...{ day: TODAY, text },
  });
const accept = async (projectId: string) => {
  await act('projects.startGoal', { projectId });
  const sent = { ready: 'Готово', where: 'сайт' };
  await act('projects.submitGoal', { projectId, ...sent });
  const words = { words: 'Да', basis: 'own' };
  await act('projects.acceptGoal', { projectId, ...words });
};
/** Внешней дают свой полис, как только внутри неё всё закрыто. */
const becomePolis = async () => {
  const made = { name: 'Оплата', leaderId: LEADER, basis };
  const { polisId } = await act<{ polisId: string }>('polis.foundPolis', {
    ...{ ...made, parentId: company, kind: 'project' },
  });
  const given = { projectId: outer, ownPolisId: polisId, reason: basis };
  await act('projects.giveOwnPolis', given);
  return polisId;
};

/** Компания, в ней цель → вложенная → ещё одна, у нижней — запись за день. */
beforeEach(async () => {
  const made = { name: 'Мастерская', leaderId: LEADER, basis };
  ({ polisId: company } = await act<{ polisId: string }>(
    'polis.registerPolis',
    made,
  ));
  const goal = { result: 'Есть', managerId: LEADER };
  const top = { polisId: company, name: 'Оплата', ...goal };
  outer = (await act('projects.createProject', top)).projectId;
  const inside = { goalId: outer, name: 'Возврат', ...goal };
  middle = (await act('projects.addGoal', inside)).projectId;
  const deepest = { goalId: middle, name: 'Бланк', ...goal };
  leaf = (await act('projects.addGoal', deepest)).projectId;
  await collect();
  await said('Нарисовали бланк', leaf);
});

describe('App: итог дня на вложенных целях', () => {
  it('О40: запись нижней — в итоге каждой внешней и компании; счёт — прямых вложенных', async () => {
    await accept(leaf);
    now = DAWN + DAY;
    await collect();
    for (const goalId of [leaf, middle, outer]) {
      expect(await entered({ goalId })).toEqual(['Нарисовали бланк']);
    }
    expect(await entered({ polisId: company })).toEqual(['Нарисовали бланк']);
    const standing = async (goalId?: string) =>
      (await summariesOf({ goalId }))[0]?.standing;
    expect(await standing(leaf)).toBeUndefined();
    expect(await standing(middle)).toEqual({ accepted: 1, total: 1 });
    expect(await standing(outer)).toEqual({ accepted: 0, total: 1 });
  });

  it('Д9: сделанное агентом — в отчётах цели и в итогах дня, а в личном его нет', async () => {
    const taskId = testUuid('task');
    const task = { taskId, polisId: company, goalId: leaf, text: 'Собрать' };
    await act('projects.createTask', task, 'agent');
    const words = 'Собрали сборку';
    await act('projects.completeTask', { taskId, words }, 'agent');

    const days = { from: TODAY, to: TODAY, timeZone: 'Asia/Oral' };
    const kinds = async (uc: string, whose: object) =>
      (
        await act<{ entries: readonly { readonly kind: string }[] }>(
          `reports.${uc}`,
          { ...whose, ...days },
        )
      ).entries.map(({ kind }) => kind);
    expect(await kinds('listReports', { goalId: leaf })).toContain('task');
    const own = await kinds('listPersonReports', { personId: LEADER });
    expect(own).toEqual(['report']);

    now = DAWN + DAY;
    await collect();
    for (const goalId of [leaf, outer]) {
      expect(await entered({ goalId })).toEqual(['Нарисовали бланк', words]);
    }
  });

  it('Д17: задачу человека отметил агент — она и в отчётах цели, и в личном', async () => {
    const taskId = testUuid('task');
    const task = { taskId, polisId: company, goalId: leaf, text: 'Собрать' };
    await act('projects.createTask', { ...task, assigneeId: LEADER });
    const words = 'Собрал сам';
    await act('projects.completeTask', { taskId, words }, 'agent');

    const days = { from: TODAY, to: TODAY, timeZone: 'Asia/Oral' };
    for (const [uc, whose] of [
      ['listReports', { goalId: leaf }],
      ['listPersonReports', { personId: LEADER }],
    ] as const) {
      const { entries } = await act<{ entries: readonly object[] }>(
        `reports.${uc}`,
        { ...whose, ...days },
      );
      expect(entries).toContainEqual(expect.objectContaining({ kind: 'task' }));
    }
  });

  it('О84: метка внешней действует на вложенных; модель не зовут, записей людей нет', async () => {
    await act('reports.setReportingMark', { goalId: outer, mark: 'auto' });
    for (const goalId of [leaf, middle, outer]) {
      expect(await markOf({ goalId })).toMatchObject({
        ...{ mark: 'auto', goal: { projectId: outer } },
      });
    }
    await said('Ещё бланк', leaf);
    now = DAWN + DAY;
    await collect();
    expect(asked).toBe(0);
    expect((await summariesOf({ goalId: outer }))[0]?.made).toBe('none');
    expect(await summariesOf({ goalId: leaf })).toEqual([]);
    expect(await summariesOf({ polisId: company })).toEqual([]);
  });

  it('О62: внешней дали свой полис — запись закрытой вложенной в его итоге, опоздавшая видна', async () => {
    for (const goalId of [leaf, middle]) await accept(goalId);
    const own = await becomePolis();
    now = DAWN + DAY - 1;
    await collect();
    now = DAWN + DAY;
    await collect();
    for (const polisId of [own, company]) {
      expect(await entered({ polisId })).toEqual(['Нарисовали бланк']);
    }
    await said('Забыли сказать', leaf);
    for (const place of [{ goalId: leaf }, { polisId: own }]) {
      expect((await summariesOf(place))[0]?.missed).toBe(1);
    }
    expect((await summariesOf({ polisId: company }))[0]?.missed).toBe(1);
  });

  it('О84: метка на своём полисе внешней действует и на закрытую вложенную', async () => {
    for (const goalId of [leaf, middle]) await accept(goalId);
    const own = await becomePolis();
    await act('reports.setReportingMark', { polisId: own, mark: 'sensitive' });
    for (const goalId of [leaf, middle, outer]) {
      expect(await markOf({ goalId })).toMatchObject({
        ...{ mark: 'sensitive', polis: { polisId: own, name: 'Оплата' } },
      });
    }
    now = DAWN + DAY;
    await collect();
    expect((await summariesOf({ polisId: own }))[0]?.made).toBe('none');
    expect(await summariesOf({ goalId: leaf })).toEqual([]);
  });
});
