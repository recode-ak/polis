import { beforeEach, describe, expect, it } from 'bun:test';
import { LaborModuleDef } from '@polis/domain/labor';
import {
  GetProjectUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { ANN, PROJECT, T0, workRow } from '../work.fixture';
import { WorkRepoFake } from '../work.repo.fake';
import { ListWorkUc } from './list-work.uc';

const OLEG = testUuid('oleg');
const text = { topic: 'Меню', phrase: 'Меню короче', details: 'искали' };

let repo: WorkRepoFake;
let projects: StubFacade<typeof ProjectsModuleDef>;
let users: StubFacade<typeof UserModuleDef>;
beforeEach(() => {
  repo = new WorkRepoFake().seed(
    workRow('a', T0 + 10),
    workRow('b', T0 + 20, { personId: OLEG, text, stage: 4 }),
    workRow('c', T0 + 30, { text: undefined }),
    workRow('d', T0 + 40, { projectId: testUuid('other') }),
  );
  projects = new StubFacade(ProjectsModuleDef);
  projects.answer(
    GetProjectUcDef,
    () => ok({ stages: [{ stage: 4, name: 'Меню' }], dropped: [] }) as never,
  );
  users = new StubFacade(UserModuleDef);
  users.answer(
    GetUsersByIdsUcDef,
    () =>
      ok({ users: [{ uuid: ANN, name: 'Анна' }], unavailable: [] }) as never,
  );
});

const list = (input: object = {}) =>
  new ListWorkUc(
    {
      app: testAppContext().app,
      facades: new ModuleFacades([projects, users]),
      workRepo: repo,
    },
    LaborModuleDef,
  ).handle(
    { projectId: PROJECT, ...input } as never,
    new GuestCaller(),
    TEST_TRACE,
  );
const ids = async (input: object) =>
  expectOk(await list(input)).map(({ workId }) => workId);

describe('ListWorkUc', () => {
  it('гость видит записи проекта, новые сверху: кто, когда, что; подробностей нет', async () => {
    const works = expectOk(await list());
    expect(works.map(({ person, text }) => [person, text])).toEqual([
      [{ personId: ANN, name: 'Анна' }, undefined],
      [{ personId: OLEG }, { topic: 'Меню', phrase: 'Меню короче' }],
      [
        { personId: ANN, name: 'Анна' },
        { topic: 'Вход', phrase: 'сделано a' },
      ],
    ]);
    expect(users.received.map(({ input }) => input)).toEqual([
      { userIds: [ANN, OLEG] },
    ]);
    expect(works[2]).toEqual({
      workId: testUuid('a'),
      person: { personId: ANN, name: 'Анна' },
      agent: 'claude-code',
      startedAt: T0 + 10 - 60_000,
      endedAt: T0 + 10,
      text: { topic: 'Вход', phrase: 'сделано a' },
      cut: [],
      recordedAt: T0 + 11,
    });
  });

  it('стадия — с именем; скрытая — без слов, с днём скрытия, и по теме не находится', async () => {
    repo.seed(workRow('e', T0 + 50, { text: undefined, hiddenAt: T0 + 60 }));
    const works = expectOk(await list());
    expect(works.map(({ stage, hiddenAt }) => [stage, hiddenAt])).toEqual([
      [undefined, T0 + 60],
      [undefined, undefined],
      [{ stage: 4, name: 'Меню' }, undefined],
      [undefined, undefined],
    ]);
    expect(await ids({ topic: '' })).toEqual([]);
  });

  it('промежуток и тема; ничего не подошло — пусто', async () => {
    const [a, b] = [testUuid('a'), testUuid('b')];
    expect(await ids({ from: T0 + 10, to: T0 + 30 })).toEqual([b, a]);
    expect(await ids({ topic: 'вход' })).toEqual([a]);
    expect(await ids({ topic: 'меню', to: T0 + 20 })).toEqual([]);
  });

  it('проекта нет — отказ «Проектов» как есть; люди молчат — без имён', async () => {
    users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
    expect(expectOk(await list())[0]?.person).toEqual({ personId: ANN });
    projects.answer(GetProjectUcDef, ({ projectId }) =>
      ProjectErrors.NOT_FOUND.err({ projectId }),
    );
    expectErr(await list(), 'PROJECT_NOT_FOUND');
  });
});
