import { expect, it } from 'bun:test';
import { ArtifactsModuleDef } from '@polis/domain/artifacts';
import { SystemCaller, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { MemoryOpenTurns } from '../../infra/memory-open-turns';
import { sessionReaders } from '../../infra/session-readers';
import { noModel, sessionRow } from '../session.fixture';
import { SessionRepoFake } from '../session.repo.fake';
import { GetLiveWorkUc } from './get-live-work.uc';

// Что считается движением и ожиданием, проверяет домен.

const PROJECT = testUuid('project');
const LABOR = new SystemCaller({
  kind: 'useCase',
  module: 'labor',
  name: 'getProjectWork',
});
const { createdAt: AT } = sessionRow('s');

const ask = (projectIds = [PROJECT], caller: unknown = LABOR) =>
  new GetLiveWorkUc(
    {
      app: testAppContext({ at: AT }).app,
      facades: new ModuleFacades(),
      sessionRepo: new SessionRepoFake().seed(sessionRow('s'), sessionRow('t')),
      readers: sessionReaders,
      openTurns: new MemoryOpenTurns(),
      model: noModel,
    },
    ArtifactsModuleDef,
  ).handle({ projectIds }, caller as SystemCaller, TEST_TRACE);

it('по проекту — все его сессии; о другом проекте сказать нечего', async () => {
  expect(expectOk(await ask())).toEqual({
    running: true,
    movedAt: AT,
    waiting: { sessions: 2, since: AT },
  });
  expect(expectOk(await ask([testUuid('other')]))).toEqual({ running: false });
});

it('человеку закрыто: ему отвечает «Труд»', async () => {
  const ann = new UserCaller({ uuid: testUuid('ann') });
  expectErr(await ask([PROJECT], ann), 'UNAUTHORIZED');
});
