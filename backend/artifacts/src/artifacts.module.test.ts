import { expect, it } from 'bun:test';
import { AcceptSessionPartUcDef } from '@polis/domain/artifacts';
import {
  FindProjectsByReposUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { ok, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  TEST_TRACE,
  testAppContext,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { createArtifactsModule } from './artifacts.module';
import { MemoryOpenTurns } from './infra/memory-open-turns';
import { SessionSqliteRepo } from './infra/session.sqlite-repo';
import { sessionReaders } from './infra/session-readers';
import { noModel } from './session/session.fixture';

const dir = useTempDir('artifacts-module-');

// Smoke модуля: собран на настоящем хранилище и пишет на диск.
it('createArtifactsModule: команда пишет сессию на диск', async () => {
  const file = dir().file('artifacts.db');
  const projects = new StubFacade(ProjectsModuleDef);
  projects.answer(FindProjectsByReposUcDef, () => ok([]));
  const module = createArtifactsModule({
    app: testAppContext().app,
    facades: new ModuleFacades([projects]),
    sessionRepo: new SessionSqliteRepo(file),
    readers: sessionReaders,
    openTurns: new MemoryOpenTurns(),
    model: noModel,
  });
  const personId = testUuid('ann');
  const source = { agent: 'claude-code', session: 's-1' } as const;

  expectOk(
    await module.dispatch(
      AcceptSessionPartUcDef.command({
        ...source,
        file: 's-1.jsonl',
        from: 0,
        text: '',
        repos: [],
      }),
      new UserCaller({ uuid: personId }),
      TEST_TRACE,
    ),
  );

  const stored = new SessionSqliteRepo(file).findBySource({
    ...source,
    personId,
  });
  expect((await stored)?.source).toEqual({ ...source, personId });
});
