import { expect, it } from 'bun:test';
import {
  ArtifactsModuleDef,
  ConfirmRecordedUcDef,
  ListParsedWorkUcDef,
} from '@polis/domain/artifacts';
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
import { ConfirmRecordedUc } from './confirm-recorded.uc';
import { ListParsedWorkUc } from './list-parsed-work.uc';

// Забрать и подтвердить — одна пара: подтверждённое больше не отдаётся.

const LABOR = new SystemCaller({
  kind: 'job',
  module: 'labor',
  name: 'recordWork',
});
const ANN = new UserCaller({ uuid: testUuid('ann') });
const [S, T] = [testUuid('s'), testUuid('t')];

const setup = () => {
  const repo = new SessionRepoFake().seed(sessionRow('s'), sessionRow('t'));
  const { app } = testAppContext();
  const facades = new ModuleFacades();
  const deps = {
    ...{ app, facades, readers: sessionReaders },
    openTurns: new MemoryOpenTurns(),
    sessionRepo: repo,
    model: noModel,
  };
  const list = new ListParsedWorkUc(deps, ArtifactsModuleDef);
  const confirm = new ConfirmRecordedUc(deps, ArtifactsModuleDef);
  return {
    repo,
    list: (caller: SystemCaller | UserCaller<{ uuid: string }> = LABOR) =>
      list.handle(ListParsedWorkUcDef.command({}).input, caller, TEST_TRACE),
    confirm: (
      sessionId: string,
      workId: string,
      caller: SystemCaller | UserCaller<{ uuid: string }> = LABOR,
    ) =>
      confirm.handle(
        ConfirmRecordedUcDef.command({ sessionId, workId }).input,
        caller,
        TEST_TRACE,
      ),
  };
};

it('разобранное всех сессий; подтверждённое — уже нет; второй раз ничего не пишет', async () => {
  const { repo, list, confirm } = setup();
  const works = expectOk(await list());
  expect(works.map(({ sessionId }) => sessionId)).toEqual([S, T]);
  expect(works[0]).toMatchObject({
    workId: testUuid('s-work'),
    text: { topic: 'Вход' },
  });

  expectOk(await confirm(S, testUuid('s-work')));
  const left = expectOk(await list());
  expect(left.map(({ sessionId }) => sessionId)).toEqual([T]);
  expectOk(await confirm(S, testUuid('s-work')));
  expect(repo.saved).toHaveLength(1);
});

it('нет сессии или куска в ней — отказ с номером куска', async () => {
  const { confirm } = setup();
  const workId = testUuid('t-work');
  for (const sessionId of [S, testUuid('нет')]) {
    const res = await confirm(sessionId, workId);
    const { payload } = expectErr(res, 'SESSION_CHUNK_NOT_FOUND');
    expect(payload).toEqual({ workId });
  }
});

it('человеку обе закрыты', async () => {
  const { list, confirm } = setup();
  for (const res of [
    await list(ANN),
    await confirm(S, testUuid('s-work'), ANN),
  ]) {
    expect(res.ok).toBe(false);
  }
});
