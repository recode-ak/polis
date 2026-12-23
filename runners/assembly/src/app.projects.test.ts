import { beforeEach, describe, expect, it } from 'bun:test';
import { PolisModuleDef } from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  ListProjectsUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { GuestCaller, UserCaller } from 'dmg-core';
import { Trace } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { App } from './app';

// Проект через всё приложение: «Проекты» спрашивают «Полис» и «Людей», данные
// — с диска. Каждый шаг — новое приложение в свой день, как новый процесс.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const CLI = Trace.fromRequest({ requestId: 'r-1', channel: { name: 'cli' } });
const day = (month: number, date: number) => Date.UTC(2027, month - 1, date);

const dir = useTempDir('app-projects-');

const appAt = (at: number) =>
  new App(
    { mode: 'test', dataDir: dir().path },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  );

const run = (
  module: { readonly name: string },
  uc: string,
  input: object,
  by: string,
  at: number,
) =>
  appAt(at).api.dispatchByName(
    module.name,
    { uc, input },
    new UserCaller({ uuid: by, hasRole: () => false }),
    CLI,
  );

describe('App: projects → polis, users', () => {
  const leader = { personId: LEADER, name: 'Нурболат' };
  const vera = { personId: VERA, name: 'Вера' };

  let polisId: string;
  beforeEach(async () => {
    const people = [
      { uuid: LEADER, name: 'Нурболат', createdAt: 0 },
      { uuid: VERA, name: 'Вера', createdAt: 0 },
    ];
    await Bun.write(dir().file('users.user.json'), JSON.stringify(people));
    const lead = async (uc: string, input: object) =>
      expectOk(await run(PolisModuleDef, uc, input, LEADER, day(1, 1)));
    ({ polisId } = (await lead('registerPolis', { name: 'u7-dev' })) as {
      polisId: string;
    });
    const member = { personId: VERA, voice: false, basis: 'ведёт проект' };
    await lead('acceptMember', { polisId, ...member });
  });

  const act = (uc: string, input: object, by: string, at: number) =>
    run(ProjectsModuleDef, uc, input, by, at);

  it('стадия сдана и принята — гость видит, кто принял, когда и с чьих слов', async () => {
    const created = await act(
      'createProject',
      {
        polisId,
        name: 'open-polis',
        result: 'Любая компания живёт полисом',
        managerId: VERA,
        customer: 'Городские мастерские',
        due: '2027-06-01',
      },
      LEADER,
      day(1, 2),
    );
    const { projectId } = expectOk(created) as { projectId: string };
    const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    const added = { projectId, ...plan, due: '2027-01-15' };
    expect(expectOk(await act('addStage', added, VERA, day(1, 3)))).toEqual({
      stage: 1,
    });
    const first = { projectId, stage: 1 };
    expectOk(await act('startStage', first, VERA, day(1, 4)));
    const ready = 'Текст замысла';
    const where = 'docs/concept.md';
    const submitted = { ...first, ready, where };
    expectOk(await act('submitStage', submitted, VERA, day(1, 11)));

    const words = 'Посмотрела, всё понятно';
    const accepted = { ...first, words, basis: 'customer' };
    expectErr(
      await act('acceptStage', accepted, VERA, day(1, 12)),
      'ACCESS_DENIED',
    );
    expectOk(await act('acceptStage', accepted, LEADER, day(1, 12)));

    const project = await appAt(day(2, 1)).api.dispatch(
      ProjectsModuleDef,
      GetProjectUcDef.command({ projectId }),
      new GuestCaller(),
      CLI,
    );
    expect(expectOk(project)).toEqual({
      projectId,
      polis: { polisId, name: 'u7-dev' },
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: day(1, 2),
      customer: 'Городские мастерские',
      manager: vera,
      managerLeft: false,
      state: 'open',
      due: '2027-06-01',
      firstDue: '2027-06-01',
      dueMoves: 0,
      repos: [],
      progress: {
        accepted: 1,
        total: 1,
        submitted: 0,
        started: 0,
        addedAfterStart: 0,
        removed: 0,
        split: 0,
        dueMoves: 0,
      },
      lastMoveAt: day(1, 12),
      lastAcceptedAt: day(1, 12),
      stages: [
        {
          stage: 1,
          ...plan,
          state: 'accepted',
          due: '2027-01-15',
          firstDue: '2027-01-15',
          started: { by: vera, at: day(1, 4) },
          submission: {
            by: vera,
            at: day(1, 11),
            ready: { text: ready, at: day(1, 11) },
            where: { text: where, at: day(1, 11) },
          },
          acceptance: {
            by: leader,
            at: day(1, 12),
            words: { text: words, at: day(1, 12) },
            basis: 'customer',
            customer: 'Городские мастерские',
          },
        },
      ],
      dropped: [],
    });
  });

  it('репозиторий занят проектом другой компании; остановили — свободен, гость это видит', async () => {
    const other = await run(
      PolisModuleDef,
      'registerPolis',
      { name: 'open-school' },
      VERA,
      day(1, 1),
    );
    const school = expectOk(other) as { polisId: string };
    const start = async (of: string, name: string, by: string, at: number) => {
      const input = { polisId: of, name, result: 'Работает', managerId: by };
      const created = expectOk(await act('createProject', input, by, at));
      return (created as { projectId: string }).projectId;
    };
    const holder = await start(polisId, 'open-polis', LEADER, day(1, 2));
    const projectId = await start(school.polisId, 'Портал', VERA, day(1, 3));
    const repo = 'git@github.com:recode-ak/polis.git';
    const held = { projectId: holder, repo };
    expectOk(await act('connectRepo', held, LEADER, day(1, 4)));

    const wanted = { projectId, repo: 'https://github.com/Recode-AK/polis' };
    const res = await act('connectRepo', wanted, VERA, day(1, 5));
    expect(expectErr(res, 'PROJECT_REPO_TAKEN').payload).toMatchObject({
      projectId: holder,
      name: 'open-polis',
    });
    const stop = { projectId: holder, reason: 'Начнём заново' };
    expectOk(await act('stopProject', stop, LEADER, day(1, 6)));
    expectOk(await act('connectRepo', wanted, VERA, day(1, 7)));

    const list = await appAt(day(2, 1)).api.dispatch(
      ProjectsModuleDef,
      ListProjectsUcDef.command({ polisId }),
      new GuestCaller(),
      CLI,
    );
    expect(expectOk(list)).toMatchObject([
      {
        name: 'open-polis',
        state: 'stopped',
        closed: { by: leader, at: day(1, 6) },
      },
    ]);
  });

  it('руководитель другой компании — отказ говорит, чей руководитель нужен', async () => {
    const own = { name: 'open-school' };
    const at = day(1, 2);
    expectOk(await run(PolisModuleDef, 'registerPolis', own, VERA, at));
    const input = { polisId, name: 'Портал', result: 'Работает' };
    const started = { ...input, managerId: LEADER };
    const created = expectOk(await act('createProject', started, LEADER, at));
    const { projectId } = created as { projectId: string };
    const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };

    const denied = [
      await act('createProject', { ...started, name: 'Касса' }, VERA, at),
      await run(
        PolisModuleDef,
        'renamePolis',
        { polisId, name: 'u7' },
        VERA,
        at,
      ),
      await act('addStage', { projectId, ...plan }, VERA, at),
    ].map((res) => expectErr(res, 'ACCESS_DENIED').payload);

    const lead = {
      denyMessage: 'Это может только руководитель этой компании.',
    };
    expect(denied[0]).toMatchObject(lead);
    expect(denied[1]).toMatchObject(lead);
    expect(denied[2]).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
  });

  it('компании нет — отказ «Полиса» как есть, проекта на диске нет', async () => {
    const input = {
      polisId: testUuid('missing'),
      name: 'open-polis',
      result: 'Работает',
      managerId: LEADER,
    };
    const res = await act('createProject', input, LEADER, day(1, 2));
    expectErr(res, 'POLIS_NOT_FOUND');
    expect(await Bun.file(dir().file('projects.project.json')).exists()).toBe(
      false,
    );
  });
});
