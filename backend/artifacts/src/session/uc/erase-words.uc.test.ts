import { beforeEach, expect, it } from 'bun:test';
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
import { EraseWordsUc } from './erase-words.uc';

// Что стирается, проверяет домен.

const LABOR = new SystemCaller({
  kind: 'useCase',
  module: 'labor',
  name: 'hideWork',
});
const [S, WORK] = [testUuid('s'), testUuid('s-work')];

let repo: SessionRepoFake;
beforeEach(() => {
  repo = new SessionRepoFake().seed(sessionRow('s'), sessionRow('t'));
});
const erase = (sessionId = S, workId = WORK, caller: unknown = LABOR) =>
  new EraseWordsUc(
    {
      app: testAppContext().app,
      facades: new ModuleFacades(),
      sessionRepo: repo,
      readers: sessionReaders,
      openTurns: new MemoryOpenTurns(),
      model: noModel,
    },
    ArtifactsModuleDef,
  ).handle({ sessionId, workId }, caller as SystemCaller, TEST_TRACE);

it('слова куска стёрты и записаны; второй раз ничего не пишет', async () => {
  expectOk(await erase());
  expect(JSON.stringify(repo.restored(S)?.snapshot())).not.toMatch(
    /починил|Войти/,
  );
  expectOk(await erase());
  expect(repo.saved.map(({ uuid }) => uuid)).toEqual([S]);
});

it('нет сессии или куска в ней — отказ с номером куска; человеку закрыто', async () => {
  const workId = testUuid('t-work');
  for (const sessionId of [S, testUuid('нет')]) {
    const res = await erase(sessionId, workId);
    const { payload } = expectErr(res, 'SESSION_CHUNK_NOT_FOUND');
    expect(payload).toEqual({ workId });
  }
  const ann = new UserCaller({ uuid: testUuid('ann') });
  expectErr(await erase(S, WORK, ann), 'UNAUTHORIZED');
  expect(repo.saved).toEqual([]);
});
