import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller, SystemCaller, UserCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { FindProjectsByReposUc } from './find-projects-by-repos.uc';
import {
  LEADER,
  OLEG,
  PROJECT,
  ProjectUcStand,
  repo,
  T0,
} from './project-uc.fixture';

const OTHER = testUuid('other-project');
const SYSTEM = new SystemCaller({
  module: 'artifacts',
  kind: 'useCase',
  name: 'acceptSessionPart',
});

let stand: ProjectUcStand;
let uc: FindProjectsByReposUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new FindProjectsByReposUc(stand.deps, stand.module);
});

const find = (repos: unknown, caller: Caller<{ uuid: string }> = SYSTEM) =>
  uc.handle({ repos } as never, caller, TEST_TRACE);

describe('FindProjectsByReposUc', () => {
  it('адрес в любой записи — его открытый проект любой компании, назван как спросили', async () => {
    stand.seed();
    stand.given((p) => p.connectRepo(repo(), LEADER, T0));
    stand.seedOther({ polisId: testUuid('other') }, (p) =>
      p.connectRepo(repo('host.test/a/school'), LEADER, T0),
    );
    const asked = [
      'git@github.com:recode-ak/polis.git',
      'https://github.com/Recode-AK/polis',
      'https://host.test/a/school.git',
    ];

    expect(expectOk(await find(asked))).toEqual([
      { repo: asked[0] as string, projectId: PROJECT },
      { repo: asked[1] as string, projectId: PROJECT },
      { repo: asked[2] as string, projectId: OTHER },
    ]);
  });

  it('чужой, отключённый, у закрытого проекта, негодный и пустой — не названы', async () => {
    stand.seed();
    const reason = 'переехал';
    stand.given(
      (p) => p.connectRepo(repo(), LEADER, T0),
      (p) => p.disconnectRepo({ repo: repo(), reason }, LEADER, T0),
    );
    stand.seedOther(
      {},
      (p) => p.connectRepo(repo('host.test/a/school'), OLEG, T0),
      (p) => p.stop(reason, LEADER, T0),
    );
    const asked = [
      'github.com/recode-ak/polis',
      'host.test/a/school',
      'host.test/b/alien',
      'не адрес',
      '',
    ];
    expect(expectOk(await find(asked))).toEqual([]);
  });

  it('человеку и гостю не отвечает', async () => {
    for (const caller of [
      new UserCaller({ uuid: LEADER }),
      new GuestCaller(),
    ]) {
      expectErr(await find([], caller), 'UNAUTHORIZED');
    }
  });

  it('больше 200 адресов или адрес длиннее 300 знаков — отказ', async () => {
    const many = Array.from({ length: 201 }, (_, i) => `host.test/a/r${i}`);
    expectOk(await find(many.slice(1)));
    expectErr(await find(many), 'INPUT_VALIDATION');
    expectOk(await find(['a'.repeat(300)]));
    expectErr(await find(['a'.repeat(301)]), 'INPUT_VALIDATION');
  });
});
