import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { Acceptors, Company } from '@polis/domain/projects';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  GULNARA,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { ListTasksUc } from './list-tasks.uc';
import { OTHER_POLIS, TaskUcStand } from './task-uc.fixture';

const SITE = { projectId: PROJECT, name: 'open-polis' };
const SHOP = { projectId: testUuid('shop'), name: 'Касса' };
const [IN_SITE, DONE, LOOSE, IN_SHOP, FAR] = [
  ...['in-site', 'done', 'loose', 'in-shop', 'far'],
].map((name) => testUuid(name)) as [string, string, string, string, string];

let stand: TaskUcStand;
let uc: ListTasksUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new ListTasksUc(stand.deps, stand.module);
  stand.seed();
  stand.seedOther({ uuid: SHOP.projectId, name: SHOP.name });
  // Поздняя записана первой: порядок — по дню постановки.
  stand.seedTask({ uuid: IN_SHOP, goal: SHOP, at: T0 + 3 });
  stand.seedTask({ uuid: IN_SITE, goal: SITE, assigneeId: GULNARA });
  stand.seedTask({ uuid: DONE, goal: SITE, at: T0 + 1 }, (task) =>
    task.decline('Некогда', OLEG, T1),
  );
  stand.seedTask({ uuid: LOOSE, at: T0 + 2, due: '2027-01-15' });
  stand.seedTask({ uuid: FAR, polisId: OTHER_POLIS });
});

const ask = (input: object = {}) =>
  uc.handle({ polisId: POLIS, ...input }, new GuestCaller(), TEST_TRACE);
const list = async (goalId?: string) => expectOk(await ask({ goalId }));
const ids = async (goalId?: string) =>
  (await list(goalId)).map(({ taskId }) => taskId);

describe('ListTasksUc', () => {
  it('слова закрытой — и в списке, с прежними; стёртые — только когда', async () => {
    const say = (uuid: string) =>
      stand.seedTask(
        { uuid, goal: SHOP, at: T0 + 3 },
        (task) => task.complete(OLEG, T0, undefined, 'Начал'),
        (task) => task.sayWords('Закончил', T1),
      );
    say(IN_SHOP);
    expect(await list(SHOP.projectId)).toMatchObject([
      {
        closed: {
          words: {
            ...{ text: 'Закончил', at: T1 },
            previous: [{ text: 'Начал', at: T0 }],
          },
        },
      },
    ]);

    const task = say(IN_SHOP);
    expectOk(task.eraseWords(T1));
    stand.tasks.seed(task.snapshot());
    const [erased] = await list(SHOP.projectId);
    const by = { personId: OLEG, name: 'Олег' };
    expect(erased?.closed).toEqual({ at: T0, by, wordsErasedAt: T1 });
  });

  it('все задачи полиса, и закрытые, давние первыми; чужих нет — видно и гостю', async () => {
    const [vera, oleg] = [
      { personId: VERA, name: 'Вера' },
      { personId: OLEG, name: 'Олег' },
    ];
    const assignee = { how: 'assigned', left: false };
    const said = {
      ...{ polis: { polisId: POLIS, name: 'u7-dev' }, author: vera },
      text: 'Позвонить в типографию',
    };
    const active = { ...said, state: 'active', vacant: false };
    expect(await list()).toEqual([
      {
        ...{ ...active, taskId: IN_SITE, goal: SITE, since: T0 },
        assignee: {
          ...{ ...assignee, at: T0 },
          person: { personId: GULNARA, name: 'Гульнара' },
        },
      },
      {
        ...{ ...said, taskId: DONE, goal: SITE, since: T0 + 1 },
        ...{ state: 'declined', vacant: false },
        assignee: { ...assignee, at: T0 + 1, person: oleg },
        closed: { at: T1, by: oleg, reason: { text: 'Некогда', at: T1 } },
      },
      {
        ...{ ...active, taskId: LOOSE, since: T0 + 2, due: '2027-01-15' },
        assignee: { ...assignee, at: T0 + 2, person: oleg },
      },
      {
        ...{ ...active, taskId: IN_SHOP, goal: SHOP, since: T0 + 3 },
        assignee: { ...assignee, at: T0 + 3, person: oleg },
      },
    ]);
  });

  it('по цели — только её задачи; незнакомая и цель другого полиса — пусто', async () => {
    expect(await ids(PROJECT)).toEqual([IN_SITE, DONE]);
    expect(await ids(SHOP.projectId)).toEqual([IN_SHOP]);
    expect(await ids(testUuid('nothing'))).toEqual([]);
    const far = testUuid('far-goal');
    stand.seedOther({ uuid: far, polisId: OTHER_POLIS, name: 'Дальняя' });
    const goal = { projectId: far, name: 'Дальняя' };
    stand.seedTask({ uuid: FAR, polisId: OTHER_POLIS, goal });
    expect(await ids(far)).toEqual([]);
  });

  it('исполнитель вышел: открытая — left и vacant, закрытая — ни того, ни другого', async () => {
    stand.members(LEADER, VERA);
    const said = (await list()).map(({ assignee, vacant }) => [
      assignee?.left,
      vacant,
    ]);
    expect(said).toEqual([
      [false, false],
      [false, false],
      [true, true],
      [true, true],
    ]);
  });

  it('ждущая — со списком, и имена в нём', async () => {
    stand.seedTask({ uuid: FAR, personIds: [OLEG, GULNARA], at: T0 + 4 });
    const waiting = (await list()).at(-1);
    expect(waiting).toMatchObject({ state: 'waiting', vacant: false });
    expect(waiting?.people).toEqual([
      { person: { personId: OLEG, name: 'Олег' }, left: false },
      { person: { personId: GULNARA, name: 'Гульнара' }, left: false },
    ]);
  });

  it('цель передали: закрытая задача — по прежнему полису, с её именем', async () => {
    const team = { polis: { polisId: OTHER_POLIS, name: 'gis-expert' } };
    const acceptors = new Acceptors(new Company({ members: [] }), []);
    const said = { ...team, fromName: 'u7-dev', reason: 'Так' };
    stand.given((p) => p.transfer({ ...said, acceptors }, LEADER, T1));
    expect(await ids(PROJECT)).toEqual([IN_SITE, DONE]);
    expect((await list(PROJECT)).map(({ goal }) => goal)).toEqual([SITE, SITE]);
    const there = { polisId: OTHER_POLIS, goalId: PROJECT };
    expect(expectOk(await ask(there))).toEqual([]);
  });

  it('сервис людей молчит — ответ без имён', async () => {
    stand.silence();
    const [, done] = await list();
    expect(done).toMatchObject({
      ...{ author: { personId: VERA }, closed: { by: { personId: OLEG } } },
      assignee: { person: { personId: OLEG } },
    });
    expect(done?.author).not.toHaveProperty('name');
  });

  it('полиса нет — POLIS_NOT_FOUND', async () => {
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await ask(), 'POLIS_NOT_FOUND');
  });
});
