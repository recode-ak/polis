import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller, type Identified } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { TASK, TaskUcStand } from '../../task/uc/task-uc.fixture';
import { MoveProjectUc } from './move-project.uc';
import {
  ALIEN,
  as,
  fromApp,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

let stand: TaskUcStand;
let uc: MoveProjectUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new MoveProjectUc(stand.deps, stand.module);
});

const move = (
  current = true,
  by: string | Caller<Identified> = MARAT,
  app?: string,
) =>
  uc.handle(
    { projectId: PROJECT, current },
    typeof by === 'string' ? as(by) : by,
    fromApp(app),
  );
const place = () => stand.repo.restoredOrThrow(PROJECT).snapshot().current;

describe('MoveProjectUc', () => {
  it('в «Текущие» и обратно: в истории — где теперь и где была; повтор ничего не пишет', async () => {
    stand.seed();
    for (const current of [true, false]) {
      expect(expectOk(await move(current))).toEqual({});
      expect(place()).toBe(current ? true : undefined);
      const { saved } = stand.repo;
      const before = saved.length;
      expectErr(await move(current), 'PROJECT_NOTHING_CHANGED');
      expect(stand.repo.saved).toHaveLength(before);
    }
    const head = { kind: 'changed', at: T1, by: MARAT };
    expect<object[]>(stand.recorded()).toEqual([
      { ...head, no: 3, current: true, was: { current: false } },
      { ...head, no: 4, current: false, was: { current: true } },
    ]);
  });

  it('организатор — можно; руководитель цели, член, посторонний, гость — нет', async () => {
    stand.seed();
    for (const by of [VERA, OLEG, ALIEN]) {
      const { payload } = expectErr(await move(true, by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'canOrganize' });
    }
    expectErr(await move(true, new GuestCaller<Identified>()), 'UNAUTHORIZED');
    stand.expectNothingWritten();
    expectOk(await move(true, LEADER));
  });

  it('задачи внутри, открытая и закрытая, не мешают и не записаны', async () => {
    stand.seed();
    const goal = { projectId: PROJECT, name: 'open-polis' };
    stand.seedTask({ goal });
    const done = testUuid('done');
    stand.seedTask({ uuid: done, goal }, (task) => task.complete(OLEG, T0));
    const inGoal = async () =>
      (await stand.tasks.findByPolis(POLIS)).map((task) => task.snapshot());
    const before = await inGoal();

    expectOk(await move());

    expect(stand.tasks.saved).toEqual([]);
    expect(await inGoal()).toEqual(before);
    expect(before.map(({ uuid }) => uuid)).toEqual([TASK, done]);
    expect(stand.ctx.published).toHaveLength(1);
  });

  it('порядок: ввод, цель есть, право, проект, хозяин, закрыта, то же', async () => {
    const other = 'open-school';
    const bad = { projectId: PROJECT, current: 'yes' } as never;
    expectErr(await uc.handle(bad, as(OLEG), fromApp()), 'INPUT_VALIDATION');
    expectErr(await move(true, OLEG), 'PROJECT_NOT_FOUND');

    // Проект, закрытый, под чужим хозяином и уже «там».
    stand.team(VERA, 'project', POLIS, { organizers: [VERA] });
    stand.owners = { [POLIS]: 'u7-dev', [TEAM]: 'u7-dev' };
    stand.seed('next', { ownPolisId: TEAM });
    stand.given((p) => p.stop('так', LEADER, T0));
    // Организатор одного своего полиса: право — по месту, где дело стоит.
    expectErr(await move(false, VERA, other), 'ACCESS_DENIED');
    const own = expectErr(
      await move(false, MARAT, other),
      'PROJECT_HAS_OWN_POLIS',
    );
    expect(own.payload).toEqual({ ownPolisId: TEAM });

    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    expectErr(await move(false, OLEG, other), 'ACCESS_DENIED');
    expectErr(await move(false, MARAT, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await move(false, MARAT, 'cli'), 'PROJECT_CLOSED');
    stand.expectNothingWritten();
  });
});
