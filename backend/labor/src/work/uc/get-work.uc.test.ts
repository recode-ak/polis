import { beforeEach, describe, expect, it } from 'bun:test';
import { LaborModuleDef } from '@polis/domain/labor';
import {
  GetProjectUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import { GuestCaller, ok } from 'dmg-core';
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
import { GetWorkUc } from './get-work.uc';

const MINUTE = 60_000;
const ID = testUuid('a');
const said = (minute: number, to = minute + 1) => ({
  startedAt: T0 + minute * MINUTE,
  endedAt: T0 + to * MINUTE,
  reply: 'human' as const,
});
const text = {
  topic: 'Выкатка',
  phrase: 'сервис поднимается сам',
  blocker: 'ждём адрес',
  details: 'искали причину',
};

let repo: WorkRepoFake;
let projects: StubFacade<typeof ProjectsModuleDef>;
beforeEach(() => {
  repo = new WorkRepoFake().seed(
    workRow('a', 0, {
      turns: [said(0, 40)],
      text,
      stage: 7,
      createdAt: T0 + 60 * MINUTE,
      cut: [{ what: 'key', count: 1 }],
      retimedAt: T0 + 70 * MINUTE,
    }),
    // Та же минута: в этом проекте и в другом.
    workRow('b', 0, { turns: [said(0)] }),
    workRow('c', 0, { turns: [said(5)], projectId: testUuid('other') }),
  );
  projects = new StubFacade(ProjectsModuleDef);
  projects.answer(
    GetProjectUcDef,
    () =>
      ok({
        name: 'Портал',
        stages: [],
        dropped: [{ stage: 7, name: 'Прежняя' }],
      }) as never,
  );
});

const ask = (workId = ID) => {
  const users = new StubFacade(UserModuleDef);
  users.answer(
    GetUsersByIdsUcDef,
    ({ userIds }) =>
      ok({
        users: userIds.map((uuid) => ({ uuid, name: 'Анна' })),
        unavailable: [],
      }) as never,
  );
  return new GetWorkUc(
    {
      app: testAppContext().app,
      facades: new ModuleFacades([projects, users]),
      workRepo: repo,
    },
    LaborModuleDef,
  ).handle({ workId }, new GuestCaller(), TEST_TRACE);
};

describe('GetWorkUc', () => {
  it('гость видит запись целиком: подробности, время, откуда она', async () => {
    expect(expectOk(await ask())).toEqual({
      workId: ID,
      project: { projectId: PROJECT, name: 'Портал' },
      person: { personId: ANN, name: 'Анна' },
      agent: 'claude-code',
      stage: { stage: 7, name: 'Прежняя' },
      startedAt: T0,
      endedAt: T0 + 40 * MINUTE,
      text,
      time: {
        human: 15 * MINUTE,
        replies: 1,
        remote: 0,
        shared: 10 * MINUTE,
        agents: 25 * MINUTE,
      },
      cut: [{ what: 'key', count: 1 }],
      model: 'm-1',
      parsedAt: 0,
      recordedAt: T0 + 60 * MINUTE,
      retimedAt: T0 + 70 * MINUTE,
    });
  });

  it('скрытая — без слов, с днём скрытия и временем', async () => {
    repo = new WorkRepoFake().seed(
      workRow('a', T0, { text: undefined, hiddenAt: T0 + 5 }),
    );
    const work = expectOk(await ask());
    expect([work.text, work.hiddenAt]).toEqual([undefined, T0 + 5]);
    expect(work.time.agents).toBe(MINUTE);
  });

  it('записи нет — отказ с её номером; проект не прочёлся — его отказ', async () => {
    const workId = testUuid('нет');
    const { payload } = expectErr(await ask(workId), 'WORK_NOT_FOUND');
    expect(payload).toEqual({ workId });
    projects.answer(GetProjectUcDef, ({ projectId }) =>
      ProjectErrors.NOT_FOUND.err({ projectId }),
    );
    expectErr(await ask(), 'PROJECT_NOT_FOUND');
  });
});
