import { beforeEach, describe, expect, it } from 'bun:test';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import { type Caller, GuestCaller, ok, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListOpenProjectsUc } from './list-open-projects.uc';
import {
  as,
  GOALS,
  LEADER,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
} from './project-uc.fixture';

const OTHER_POLIS = testUuid('other-polis');
const OTHER = testUuid('other-project');
const SYSTEM = new SystemCaller({
  module: 'artifacts',
  kind: 'useCase',
  name: 'acceptSessionPart',
});

let stand: ProjectUcStand;
let uc: ListOpenProjectsUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new ListOpenProjectsUc(stand.deps, stand.module);
  const about = { kind: 'company', since: T0, withVoice: 1, withoutVoice: 0 };
  const leader = { personId: LEADER };
  stand.polis.answer(ListPolisesUcDef, () =>
    ok([
      { polisId: POLIS, name: 'u7-dev', leader, ...about },
      { polisId: OTHER_POLIS, name: 'gis-expert', leader, ...about },
    ]),
  );
});

const list = (caller: Caller<{ uuid: string }> = SYSTEM) =>
  uc.handle({} as never, caller, TEST_TRACE);

describe('ListOpenProjectsUc', () => {
  it('проекты всех компаний — «компания/проект»; стадий всегда нет', async () => {
    stand.seed();
    stand.seedOther({ polisId: OTHER_POLIS });

    const said = [
      {
        projectId: PROJECT,
        address: 'u7-dev/open-polis',
        stages: [],
      },
      { projectId: OTHER, address: 'gis-expert/open-school', stages: [] },
    ];
    expect(expectOk(await list())).toEqual(said);
    expect(expectOk(await list(as(OLEG)))).toEqual(said);
  });

  it('закрытого проекта нет', async () => {
    stand.seed();
    stand.seedOther({}, (p) => p.stop('передумали', LEADER, T0));

    expect(expectOk(await list())).toEqual([
      { projectId: PROJECT, address: 'u7-dev/open-polis', stages: [] },
    ]);
  });

  it('вложенная — своей строкой: «компания/внешняя/вложенная», на любой глубине', async () => {
    stand.seedGoals();
    const goal = { projectId: GOALS.started, name: 'Каталог' };
    const inside = { goal, order: 1 };
    stand.seedOther({ name: 'Цены', at: T0 + 1, inside });
    stand.givenGoal(GOALS.next, (g) => g.stop('так', LEADER, T0));

    const seen = expectOk(await list());
    expect(seen.map(({ address }) => address).toSorted()).toEqual([
      'u7-dev/Портал',
      'u7-dev/Портал/Каталог',
      'u7-dev/Портал/Каталог/Цены',
      'u7-dev/Портал/Поиск',
    ]);
  });

  it('вложенная — с прямой внешней; идёт одна — и с какого мига', async () => {
    const byId = <T extends { readonly projectId: string }>(
      rows: readonly T[],
    ) => rows.toSorted((a, b) => (a.projectId < b.projectId ? -1 : 1));
    const rows = async () =>
      byId(expectOk(await list()).map(({ address: _, ...rest }) => rest));
    const inside = { goalId: OUTER, stages: [] };
    stand.seedGoals();
    expect(await rows()).toEqual(
      byId([
        { projectId: OUTER, stages: [] },
        { projectId: GOALS.next, ...inside },
        { projectId: GOALS.started, aloneSince: T0, ...inside },
        { projectId: GOALS.submitted, ...inside },
      ]),
    );

    // Шли две, одну остановили: закрытой в ответе нет, а миг её виден.
    stand.givenGoal(GOALS.next, (goal) => goal.startGoal(OLEG, T0));
    stand.givenGoal(GOALS.next, (goal) => goal.stop('так', LEADER, T1));
    expect(await rows()).toEqual(
      byId([
        { projectId: OUTER, stages: [] },
        { projectId: GOALS.started, aloneSince: T1, ...inside },
        { projectId: GOALS.submitted, ...inside },
      ]),
    );
  });

  it('имя меняли — имена по уровням адреса, нынешнее первым; не меняли — их нет', async () => {
    stand.seedGoals();
    const namesOf = async (projectId: string) =>
      expectOk(await list()).find((row) => row.projectId === projectId)?.names;
    expect(await namesOf(GOALS.started)).toBeUndefined();

    stand.givenGoal(OUTER, (goal) =>
      goal.changeDetails({ name: 'Витрина' }, LEADER, T1),
    );
    const outer = ['Витрина', 'Портал'];
    expect(await namesOf(OUTER)).toEqual([['u7-dev'], outer]);
    expect(await namesOf(GOALS.started)).toEqual([
      ...[['u7-dev'], outer],
      ['Каталог'],
    ]);

    const about = { kind: 'company', since: T0, withVoice: 1, withoutVoice: 0 };
    const leader = { personId: LEADER };
    const named = { name: 'u8', formerNames: ['u7-dev', 'u7'] };
    stand.polis.answer(ListPolisesUcDef, () =>
      ok([{ polisId: POLIS, ...named, leader, ...about }]),
    );
    expect(await namesOf(OUTER)).toEqual([['u8', 'u7-dev', 'u7'], outer]);
  });

  it('гостю не отвечает', async () => {
    expectErr(await list(new GuestCaller()), 'UNAUTHORIZED');
  });
});
