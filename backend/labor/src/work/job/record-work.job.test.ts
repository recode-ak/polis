import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ArtifactsModuleDef,
  ConfirmRecordedUcDef,
  ListParsedWorkUcDef,
} from '@polis/domain/artifacts/contract';
import { LaborModuleDef, RecordWorkJobDef } from '@polis/domain/labor';
import { CoreErrors, type OutputOf, ok } from 'dmg-core';
import { ModuleFacades, Trace } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { T0, workRow } from '../work.fixture';
import { WorkRepoFake } from '../work.repo.fake';
import { RecordWorkJob } from './record-work.job';

type Parsed = OutputOf<typeof ListParsedWorkUcDef>[number];

/** Разобранный кусок, каким его отдают «Артефакты». */
const parsed = (name: string): Parsed => {
  const {
    uuid: workId,
    version: _,
    createdAt: __,
    updatedAt: ___,
    ...rest
  } = workRow(name);
  return { workId, ...rest };
};
const [A, B] = [testUuid('a'), testUuid('b')];

let repo: WorkRepoFake;
let artifacts: StubFacade<typeof ArtifactsModuleDef>;
/** Чего «Труд» ещё не подтвердил. */
let left: Parsed[];
/** Подтверждения: номер куска и была ли уже запись. */
let confirmed: [string, boolean][];
beforeEach(() => {
  repo = new WorkRepoFake();
  left = [parsed('a'), parsed('b')];
  confirmed = [];
  artifacts = new StubFacade(ArtifactsModuleDef);
  artifacts.answer(ListParsedWorkUcDef, () => ok(left));
  artifacts.answer(ConfirmRecordedUcDef, ({ sessionId, workId }) => {
    expect(sessionId).toBe(testUuid('session'));
    confirmed.push([workId, repo.restored(workId) !== undefined]);
    left = left.filter((work) => work.workId !== workId);
    return ok({});
  });
});

const run = () =>
  new RecordWorkJob(
    {
      app: testAppContext({ at: T0 + 5 }).app,
      facades: new ModuleFacades([artifacts]),
      workRepo: repo,
    },
    LaborModuleDef,
  ).handle(Trace.forJob(RecordWorkJobDef));

describe('RecordWorkJob', () => {
  it('запись — по каждому куску, с его номером; подтверждена после записи', async () => {
    expectOk(await run());
    expect(repo.saved).toEqual([
      { ...workRow('a'), createdAt: T0 + 5, updatedAt: T0 + 5 },
      { ...workRow('b'), createdAt: T0 + 5, updatedAt: T0 + 5 },
    ]);
    expect(confirmed).toEqual([
      [A, true],
      [B, true],
    ]);
    expect(expectOk(await run())).toEqual({ processed: 0, failed: 0 });
  });

  it('запись не удалась — не подтверждена, сосед записан; следующий проход добирает', async () => {
    const [saved] = [repo];
    repo.failOn(A);
    expect(expectOk(await run()).failed).toBe(1);
    expect(confirmed).toEqual([[B, true]]);

    // Хранилище ожило: прежние записи на месте.
    repo = new WorkRepoFake().seed(...saved.saved);
    expect(expectOk(await run()).failed).toBe(0);
    expect(repo.saved.map(({ uuid }) => uuid)).toEqual([A]);
    expect(confirmed.map(([id]) => id)).toEqual([B, A]);
  });

  it('подтверждение не удалось — в следующий раз только оно, второй записи нет', async () => {
    const confirm = () => CoreErrors.SERVER_INTERNAL.err();
    artifacts.answer(ConfirmRecordedUcDef, confirm);
    expect(expectOk(await run()).failed).toBe(2);
    expect(repo.saved).toHaveLength(2);

    artifacts.answer(ConfirmRecordedUcDef, ({ workId }) => {
      left = left.filter((work) => work.workId !== workId);
      return ok({});
    });
    expect(expectOk(await run()).failed).toBe(0);
    expect(repo.saved).toHaveLength(2);
    expect(left).toEqual([]);
  });

  it('«Артефакты» не ответили — прогон сорван, ничего не записано', async () => {
    const list = () => CoreErrors.SERVER_INTERNAL.err();
    artifacts.answer(ListParsedWorkUcDef, list);
    expectErr(await run(), 'SERVER_INTERNAL');
    expect(repo.saved).toEqual([]);
  });
});
