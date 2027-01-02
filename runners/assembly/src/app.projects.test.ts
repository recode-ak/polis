import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetHistoryUcDef,
  HistoryModuleDef,
} from '@polis/domain/history/contract';
import { GetPolisUcDef, PolisModuleDef } from '@polis/domain/polis/contract';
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
import { person } from 'open-users/connect';
import { App } from './app';

// Проект через всё приложение: «Проекты» спрашивают «Полис» и людей, данные
// — с диска. Каждый шаг — новое приложение в свой день, как новый процесс.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const CLI = Trace.fromRequest({ requestId: 'r-1', channel: { name: 'cli' } });
const day = (month: number, date: number) => Date.UTC(2027, month - 1, date);

const dir = useTempDir('app-projects-');

const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
];

const appAt = (at: number) =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  );

const run = (
  module: { readonly name: string },
  uc: string,
  input: object,
  by: string,
  at: number,
) =>
  appAt(at).dispatchByName(
    module.name,
    { uc, input },
    new UserCaller({ uuid: by }),
    CLI,
  );

describe('App: projects → polis, user', () => {
  const leader = { personId: LEADER, name: 'Нурболат' };
  const vera = { personId: VERA, name: 'Вера' };

  let polisId: string;
  beforeEach(async () => {
    const lead = async (uc: string, input: object) =>
      expectOk(await run(PolisModuleDef, uc, input, LEADER, day(1, 1)));
    ({ polisId } = (await lead('registerPolis', {
      name: 'u7-dev',
      leaderId: LEADER,
      basis: 'так решили',
    })) as {
      polisId: string;
    });
    const member = { personId: VERA, voice: false, basis: 'ведёт проект' };
    await lead('acceptMember', { polisId, ...member });
  });

  const act = (uc: string, input: object, by: string, at: number) =>
    run(ProjectsModuleDef, uc, input, by, at);

  it('вложенная сдана и принята — гость видит, кто принял, когда и с чьих слов', async () => {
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
    const inner = { projectId: testUuid('inner') };
    const added = { goalId: projectId, ...inner, ...plan, due: '2027-01-15' };
    expect(expectOk(await act('addGoal', added, VERA, day(1, 3)))).toEqual(
      inner,
    );
    expectOk(await act('startGoal', inner, VERA, day(1, 4)));
    const ready = 'Текст замысла';
    const where = 'docs/concept.md';
    const submitted = { ...inner, ready, where };
    expectOk(await act('submitGoal', submitted, VERA, day(1, 11)));

    const words = 'Посмотрела, всё понятно';
    const accepted = { ...inner, words, basis: 'customer' };
    expectErr(
      await act('acceptGoal', accepted, LEADER, day(1, 12)),
      'ACCESS_DENIED',
    );
    expectOk(await act('acceptGoal', accepted, VERA, day(1, 12)));

    const seen = async (input: { projectId: string }) => {
      const res = await appAt(day(2, 1)).dispatchByName(
        ProjectsModuleDef.name,
        GetProjectUcDef.command(input),
        new GuestCaller(),
        CLI,
      );
      return JSON.parse(JSON.stringify(expectOk(res)));
    };
    const progress = {
      ...{ accepted: 0, total: 0, submitted: 0, started: 0 },
      ...{ addedAfterStart: 0, removed: 0, split: 0, dueMoves: 0 },
    };
    // Прежние теги без полей о стадиях ответа не прочтут: сервис шлёт пустые.
    const past = { progress, stages: [], dropped: [] };
    const common = {
      ...{ polis: { polisId, name: 'u7-dev', kind: 'company' }, manager: vera },
      ...{ managerLeft: false, dueMoves: 0, ...past },
    };
    expect(await seen({ projectId })).toEqual({
      ...{ ...common, projectId, name: 'open-polis', since: day(1, 2) },
      ...{ result: 'Любая компания живёт полисом', state: 'open' },
      customer: 'Городские мастерские',
      ...{ due: '2027-06-01', firstDue: '2027-06-01' },
      goals: {
        ...{ accepted: 1, done: 0, submitted: 0, started: 0 },
        ...{ total: 1, stopped: 0 },
      },
    });
    const said = (text: string, at: number) => ({ text, at });
    const told = { by: vera, at: day(1, 12), words: said(words, day(1, 12)) };
    const same = {
      ...{ ...inner, name: 'Замысел', result: 'Текст', manager: vera },
      ...{ managerLeft: false, state: 'completed', closed: told },
      ...{ due: '2027-01-15', firstDue: '2027-01-15', dueMoves: 0 },
      since: day(1, 3),
    };
    expect(await seen(inner)).toEqual({
      ...{ ...common, ...same },
      nested: {
        ...{ ...same, goalId: projectId, check: 'Прочесть', step: 'accepted' },
        ...{ within: [{ projectId, name: 'open-polis' }], acceptors: [vera] },
        customer: 'Городские мастерские',
        submission: {
          ...{ by: vera, at: day(1, 11) },
          ready: said(ready, day(1, 11)),
          where: said(where, day(1, 11)),
        },
        acceptance: {
          ...{ ...told, basis: 'customer' },
          customer: 'Городские мастерские',
        },
      },
    });
  });

  it('в файле проекта — как сейчас, а не история: записей нет', async () => {
    const input = { polisId, name: 'open-polis', result: 'Работает' };
    const started = { ...input, managerId: VERA };
    const made = await act('createProject', started, LEADER, day(1, 2));
    const { projectId } = expectOk(made) as { projectId: string };
    const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    const inner = { projectId: testUuid('inner') };
    const sent = { ...inner, ready: 'Текст', where: 'docs' };
    const fix = { ...inner, record: 4, field: 'words', text: 'Нет сроков' };
    const steps: readonly [string, object][] = [
      ['changeProject', { projectId, name: 'Портал' }],
      ['addGoal', { goalId: projectId, ...inner, ...plan }],
      ['startGoal', inner],
      ['submitGoal', sent],
      ['returnGoal', { ...inner, words: 'Нет цен' }],
      ['correctWords', fix],
      ['submitGoal', sent],
    ];
    for (const [at, [uc, said]] of steps.entries()) {
      expectOk(await act(uc, said, VERA, day(1, 3 + at)));
    }

    const path = dir().file('projects.project.json');
    // Пустые поля прежних стадий пишутся, пока на них может откатиться прежний код.
    const past = {
      ...{ stages: [], dropped: [], stageDueMoves: 0, addedAfterStart: 0 },
    };
    expect(await Bun.file(path).json()).toEqual([
      {
        ...{ uuid: projectId, polisId, managerId: VERA, version: 1 },
        ...{ createdAt: day(1, 2), updatedAt: day(1, 3) },
        ...{ name: 'Портал', formerNames: ['open-polis'], result: 'Работает' },
        ...{ dueMoves: 0, state: 'open', ...past, lastRecord: 2 },
      },
      {
        ...{ uuid: inner.projectId, polisId, managerId: VERA, version: 5 },
        ...{ createdAt: day(1, 4), updatedAt: day(1, 9) },
        ...{ name: 'Замысел', formerNames: [], result: 'Текст' },
        ...{ dueMoves: 0, state: 'open', ...past, lastRecord: 6 },
        nested: {
          ...{ goalId: projectId, order: 1, check: plan.check },
          ...{ step: 'submitted', started: { by: VERA, at: day(1, 5) } },
          submission: {
            ...{ record: 6, by: VERA, at: day(1, 9) },
            ready: { text: 'Текст', at: day(1, 9) },
            where: { text: 'docs', at: day(1, 9) },
          },
          returned: {
            ...{ times: 1, record: 4, by: VERA, at: day(1, 7) },
            words: {
              ...{ text: 'Нет сроков', at: day(1, 8) },
              previous: [{ text: 'Нет цен', at: day(1, 7) }],
            },
          },
        },
      },
    ]);
  });

  it('остановленный проект гость видит в списке', async () => {
    const input = { polisId, name: 'open-polis', result: 'Работает' };
    const started = { ...input, managerId: LEADER };
    const made = await act('createProject', started, LEADER, day(1, 2));
    const { projectId } = expectOk(made) as { projectId: string };
    const stop = { projectId, reason: 'Начнём заново' };
    expectOk(await act('stopProject', stop, LEADER, day(1, 6)));

    const list = await appAt(day(2, 1)).dispatchByName(
      ProjectsModuleDef.name,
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

  it('руководителя нет: организатор ведёт проект и передаёт компанию, прежний выходит', async () => {
    const step = async (
      module: { readonly name: string },
      uc: string,
      input: object,
      by: string,
      at: number,
    ) => expectOk(await run(module, uc, { polisId, ...input }, by, at));
    const about = { personId: VERA, basis: 'ведёт все проекты' };
    await step(PolisModuleDef, 'grantVoice', about, LEADER, day(1, 2));
    await step(PolisModuleDef, 'addOrganizer', about, LEADER, day(1, 2));

    // Дальше — одна Вера, а руководит ещё Нурболат.
    const said = { name: 'Портал', result: 'Работает', managerId: LEADER };
    const { projectId } = (await step(
      ProjectsModuleDef,
      'createProject',
      said,
      VERA,
      day(1, 3),
    )) as { projectId: string };
    const done = { projectId, words: 'Да' };
    expectOk(await act('completeProject', done, VERA, day(1, 6)));

    const early = await run(
      PolisModuleDef,
      'leavePolis',
      { polisId },
      LEADER,
      day(1, 7),
    );
    expectErr(early, 'POLIS_LEADER_CANNOT_LEAVE');
    const basis = 'Решили на собрании.\nПротокол — example.org/24';
    const change = { personId: VERA, basis };
    await step(PolisModuleDef, 'changeLeader', change, VERA, day(1, 7));
    await step(PolisModuleDef, 'leavePolis', {}, LEADER, day(1, 8));

    const app = appAt(day(2, 1));
    const project = await app.dispatchByName(
      ProjectsModuleDef.name,
      GetProjectUcDef.command({ projectId }),
      new GuestCaller(),
      CLI,
    );
    expect(expectOk(project)).toMatchObject({
      closed: { by: vera, at: day(1, 6) },
    });
    const company = await app.dispatchByName(
      PolisModuleDef.name,
      GetPolisUcDef.command({ polisId }),
      new GuestCaller(),
      CLI,
    );
    expect(expectOk(company)).toMatchObject({
      leader: vera,
      members: [{ person: vera, organizerSince: day(1, 2) }],
    });
    const history = await app.dispatchByName(
      HistoryModuleDef.name,
      GetHistoryUcDef.command({ objectId: polisId, personId: LEADER }),
      new GuestCaller(),
      CLI,
    );
    expect(expectOk(history).records.at(-2)).toEqual({
      no: 5,
      kind: 'leaderChanged',
      at: day(1, 7),
      by: vera,
      person: vera,
      previousLeader: leader,
      basis: { text: basis, at: day(1, 7) },
    });
  });

  it('организатор другой компании — отказ говорит, чей организатор нужен', async () => {
    const own = { name: 'open-school', leaderId: VERA, basis: 'так решили' };
    const at = day(1, 2);
    expectOk(await run(PolisModuleDef, 'registerPolis', own, VERA, at));
    const input = { polisId, name: 'Портал', result: 'Работает' };
    const started = { ...input, managerId: LEADER };
    const created = expectOk(await act('createProject', started, LEADER, at));
    const { projectId } = created as { projectId: string };
    const denied = [
      await act('createProject', { ...started, name: 'Касса' }, VERA, at),
      await run(
        PolisModuleDef,
        'renamePolis',
        { polisId, name: 'u7' },
        VERA,
        at,
      ),
      await act('changeProject', { projectId, name: 'Касса' }, VERA, at),
    ].map((res) => expectErr(res, 'ACCESS_DENIED').payload);

    const organize = {
      denyMessage:
        'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
    };
    expect(denied[0]).toMatchObject(organize);
    expect(denied[1]).toMatchObject({
      denyMessage: 'Это может только организатор этого полиса.',
    });
    expect(denied[2]).toMatchObject({
      denyMessage:
        'Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.',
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
