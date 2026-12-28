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
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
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
  it('проекты всех компаний — «компания/проект», со стадиями', async () => {
    stand.seed('started');
    stand.seedOther({ polisId: OTHER_POLIS });

    const said = [
      {
        projectId: PROJECT,
        address: 'u7-dev/open-polis',
        stages: [{ stage: 1, name: 'Замысел', state: 'started' as const }],
      },
      { projectId: OTHER, address: 'gis-expert/open-school', stages: [] },
    ];
    expect(expectOk(await list())).toEqual(said);
    expect(expectOk(await list(as(OLEG)))).toEqual(said);
  });

  it('закрытого проекта и принятой стадии нет', async () => {
    stand.seed('accepted');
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

  it('гостю не отвечает', async () => {
    expectErr(await list(new GuestCaller()), 'UNAUTHORIZED');
  });
});
