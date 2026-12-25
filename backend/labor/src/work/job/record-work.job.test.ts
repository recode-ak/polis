import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ArtifactsModuleDef,
  ConfirmRecordedUcDef,
  ListParsedWorkUcDef,
} from '@polis/domain/artifacts/contract';
import { LaborModuleDef, RecordWorkJobDef } from '@polis/domain/labor';
import {
  GetProjectUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { CoreErrors, type OutputOf, ok } from 'dmg-core';
import { ModuleFacades, Trace } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { PROJECT, T0, workRow } from '../work.fixture';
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
let projects: StubFacade<typeof ProjectsModuleDef>;
/** Чего «Труд» ещё не подтвердил. */
let left: Parsed[];
/** Подтверждения: номер куска и была ли уже запись. */
let confirmed: [string, boolean][];
beforeEach(() => {
  repo = new WorkRepoFake();
  left = [parsed('a'), parsed('b')];
  confirmed = [];
  projects = new StubFacade(ProjectsModuleDef);
  projects.answer(GetProjectUcDef, () => ok({ stages: [] }) as never);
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
      facades: new ModuleFacades([artifacts, projects]),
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

  it('запись ложится в единственную идущую стадию, начатую раньше неё', async () => {
    const stage = (at: number) => ({
      stage: 3,
      state: 'started',
      started: { at },
    });
    projects.answer(
      GetProjectUcDef,
      () => ok({ stages: [stage(T0 - 60_001)] }) as never,
    );
    expectOk(await run());
    expect(repo.saved.map((work) => work.stage)).toEqual([3, 3]);
    expect(projects.received[0]?.input).toEqual({ projectId: PROJECT });
  });

  it('стадия, которую назвал агент, важнее идущей; её нет в плане — идущая', async () => {
    const started = { state: 'started', started: { at: 0 } };
    const stages = [{ stage: 2 }, { stage: 3, ...started }];
    projects.answer(GetProjectUcDef, () => ok({ stages }) as never);
    left = [
      { ...parsed('a'), stage: 2 },
      { ...parsed('b'), stage: 7 },
    ];
    expectOk(await run());
    expect(repo.saved.map((work) => work.stage)).toEqual([2, 3]);
  });

  it('проект не прочёлся — не записано и не подтверждено; прочёлся — записано', async () => {
    projects.answer(GetProjectUcDef, ({ projectId }) =>
      ProjectErrors.NOT_FOUND.err({ projectId }),
    );
    expect(expectOk(await run()).failed).toBe(2);
    expect([repo.saved, confirmed]).toEqual([[], []]);
    projects.answer(GetProjectUcDef, () => ok({ stages: [] }) as never);
    expect(expectOk(await run()).failed).toBe(0);
    expect(repo.saved).toHaveLength(2);
  });

  it('кусок отдан ещё раз — меняется время, а текст и стадия прежние, и у скрытой', async () => {
    const was = { stage: 3, createdAt: T0, updatedAt: T0 };
    const hidden = { ...was, text: undefined, hiddenAt: T0 + 1 };
    repo.seed(workRow('a', T0, was), workRow('b', T0, hidden));
    const turns = [
      { startedAt: T0 - 60_000, endedAt: T0, reply: 'human' as const },
    ];
    const other = { topic: 'Другое', phrase: 'Другое' };
    left = ['a', 'b'].map((name) => ({ ...parsed(name), turns, text: other }));
    expectOk(await run());
    const retimed = { turns, retimedAt: T0 + 5, updatedAt: T0 + 5, version: 1 };
    expect(repo.saved).toEqual([
      { ...workRow('a', T0, was), ...retimed },
      { ...workRow('b', T0, hidden), ...retimed },
    ]);
    expect(confirmed.map(([id]) => id)).toEqual([A, B]);
    expect(projects.received).toEqual([]);
  });

  it('«Артефакты» не ответили — прогон сорван, ничего не записано', async () => {
    const list = () => CoreErrors.SERVER_INTERNAL.err();
    artifacts.answer(ListParsedWorkUcDef, list);
    expectErr(await run(), 'SERVER_INTERNAL');
    expect(repo.saved).toEqual([]);
  });
});
