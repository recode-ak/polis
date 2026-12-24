import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ArtifactsModuleDef,
  EraseWordsUcDef,
} from '@polis/domain/artifacts/contract';
import { LaborModuleDef } from '@polis/domain/labor';
import { CoreErrors, ok, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { ANN, T0, workRow } from '../work.fixture';
import { WorkRepoFake } from '../work.repo.fake';
import { HideWorkUc } from './hide-work.uc';

const ID = testUuid('a');

let repo: WorkRepoFake;
let artifacts: StubFacade<typeof ArtifactsModuleDef>;
beforeEach(() => {
  repo = new WorkRepoFake().seed(workRow('a'));
  artifacts = new StubFacade(ArtifactsModuleDef);
  artifacts.answer(EraseWordsUcDef, () => ok({}));
});

const hide = (by = ANN, workId = ID) =>
  new HideWorkUc(
    {
      app: testAppContext({ at: T0 + 9 }).app,
      facades: new ModuleFacades([artifacts]),
      workRepo: repo,
    },
    LaborModuleDef,
  ).handle({ workId }, new UserCaller({ uuid: by }), TEST_TRACE);

describe('HideWorkUc', () => {
  it('автор скрыл: слова стёрты у соседа, затем у записи', async () => {
    artifacts.answer(EraseWordsUcDef, () => {
      expect(repo.saved).toEqual([]);
      return ok({});
    });
    expectOk(await hide());
    expect(artifacts.received.map(({ input }) => input)).toEqual([
      { sessionId: testUuid('session'), workId: ID },
    ]);
    const saved = repo.restored(ID)?.snapshot();
    expect(saved?.hiddenAt).toBe(T0 + 9);
    expect(saved?.text).toBeUndefined();
  });

  it('чужую не скрыть: отказ, сосед не спрошен, запись цела', async () => {
    const { payload } = expectErr(
      await hide(testUuid('oleg')),
      'ACCESS_DENIED',
    );
    expect(payload).toMatchObject({ rule: 'canHide' });
    expect(artifacts.received).toEqual([]);
    expect(repo.saved).toEqual([]);
  });

  it('сосед не стёр — запись не скрыта; своя запись не удалась — повтор доводит до конца', async () => {
    artifacts.answer(EraseWordsUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await hide(), 'SERVER_INTERNAL');
    expect(repo.saved).toEqual([]);

    artifacts.answer(EraseWordsUcDef, () => ok({}));
    repo.failOn(ID);
    expect((await hide()).ok).toBe(false);
    repo = new WorkRepoFake().seed(workRow('a'));
    expectOk(await hide());
    expect(repo.saved).toHaveLength(1);
    // Уже скрыта: сосед спрошен ещё раз, своя запись прежняя.
    expectOk(await hide());
    expect(repo.saved).toHaveLength(1);
    expect(artifacts.received).toHaveLength(4);
  });

  it('записи нет — отказ с её номером', async () => {
    const workId = testUuid('нет');
    const { payload } = expectErr(await hide(ANN, workId), 'WORK_NOT_FOUND');
    expect(payload).toEqual({ workId });
  });
});
