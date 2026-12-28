import { beforeEach, describe, expect, it } from 'bun:test';
import { UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Принимающий — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-acceptor-');
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2027, 0, 11);
/**
 * Нурболат ведёт компанию, Вера — команду внутри неё, Марат — второй
 * организатор обеих; Гульнара — заказчица, Дана — её сменщица.
 */
const [LEADER, VERA, MARAT, GULNARA, DANA] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('marat'),
  testUuid('gulnara'),
  testUuid('dana'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [VERA]: 'Вера', [MARAT]: 'Марат' },
  ...{ [GULNARA]: 'Гульнара', [DANA]: 'Дана' },
};
const marat = { personId: MARAT, name: 'Марат' };
const gulnara = { personId: GULNARA, name: 'Гульнара' };
const dana = { personId: DANA, name: 'Дана' };
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);

let now = T0;
const send = (path: string, input: object, by = MARAT) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
};
const act = async <T = object>(path: string, input: object, by = MARAT) =>
  expectOk(await send(path, input, by)) as T;

const basis = 'так решили';
const reason = 'Её слово решает';

let company: string;
let team: string;
beforeEach(async () => {
  now = T0;
  const input = { name: 'u7-dev', leaderId: LEADER, organizerIds: [MARAT] };
  const made = { ...input, basis };
  ({ polisId: company } = await act('polis.registerPolis', made, LEADER));
  ({ polisId: team } = await act('polis.foundPolis', {
    ...{ parentId: company, kind: 'project', name: 'Клиника', basis },
    ...{ leaderId: VERA, organizerIds: [MARAT] },
  }));
  await act('polis.acceptMember', {
    ...{ polisId: company, personId: VERA, voice: false, basis },
  });
});

/** Дело с одной сданной стадией: цель компании или проект команды. */
const deal = async (kind: 'goal' | 'project') => {
  const led = kind === 'goal' ? { managerId: VERA } : { ownPolisId: team };
  const { projectId } = await act<{ projectId: string }>(
    'projects.createProject',
    {
      ...{ polisId: company, name: 'Приложение', result: 'Запись к врачу' },
      ...{ customer: 'Клиника «Здоровье»', ...led },
    },
  );
  await stage(projectId, 1);
  return projectId;
};
const stage = async (projectId: string, no: number) => {
  const plan = { name: `Показ ${no}`, result: 'Экран', check: 'Открыть' };
  await act('projects.addStage', { projectId, ...plan }, VERA);
  await act('projects.startStage', { projectId, stage: no }, VERA);
  await submit(projectId, no);
};
const submit = (projectId: string, no = 1) => {
  const sent = { stage: no, ready: 'Экран', where: 'example.org' };
  return act('projects.submitStage', { projectId, ...sent }, VERA);
};

const join = (polisId: string, personId: string, periodId = testUuid('p1')) =>
  act('polis.addParticipant', { polisId, personId, periodId });
const part = (polisId: string, personId: string) =>
  act('polis.endParticipation', { polisId, personId, basis });
const name = (projectId: string, acceptorId: string | null) =>
  act('projects.assignAcceptor', { projectId, acceptorId, reason });

const accepting = { stage: 1, words: 'Удобно', basis: 'own' };
const get = async (projectId: string) =>
  JSON.parse(JSON.stringify(await act('projects.getProject', { projectId })));
const list = () => act<object[]>('projects.listProjects', { polisId: company });
const history = async (objectId: string, filter: object = {}) => {
  const input = { objectId, ...filter };
  const answer = await act<{ records: { kind: string }[] }>(
    'history.getHistory',
    input,
  );
  return JSON.parse(JSON.stringify(answer.records));
};
const denied = async (uc: string, input: object, by = MARAT) => {
  const res = await send(`projects.${uc}`, input, by);
  const { payload } = expectErr(res, 'ACCESS_DENIED');
  return (payload as { denyMessage: string }).denyMessage;
};

describe('App: принимающий', () => {
  it.each(['goal', 'project'] as const)(
    '%s: принимает, возвращает и закрывает только названная участница, в записи — она',
    async (kind) => {
      const projectId = await deal(kind);
      await join(kind === 'goal' ? company : team, GULNARA);
      await name(projectId, GULNARA);
      expect((await get(projectId)).acceptor).toEqual(gulnara);
      expect((await get(projectId)).acceptorLeft).toBe(false);
      expect(await list()).toMatchObject([{ projectId, acceptor: gulnara }]);

      const remark = { projectId, stage: 1, words: 'Нет цен' };
      for (const by of [MARAT, VERA]) {
        for (const [uc, input] of [
          ['acceptStage', { projectId, ...accepting }],
          ['returnStage', remark],
          ['completeProject', { projectId }],
        ] as const) {
          expect(await denied(uc, input, by)).toContain('названный');
        }
      }

      await act('projects.returnStage', remark, GULNARA);
      await submit(projectId);
      await act('projects.acceptStage', { projectId, ...accepting }, GULNARA);
      await act('projects.completeProject', { projectId }, GULNARA);

      const done = await get(projectId);
      expect(done).toMatchObject({ state: 'completed' });
      expect(done.closed).toEqual({ by: gulnara, at: T0 });
      const [{ acceptance, returned }] = done.stages;
      expect(acceptance).toMatchObject({ by: gulnara, byAcceptor: true });
      expect(acceptance).toMatchObject({ basis: 'own' });
      expect(returned).toMatchObject({ by: gulnara, byAcceptor: true });
      const records = await history(projectId);
      expect(records.slice(-4)).toMatchObject([
        { kind: 'stageReturned', by: gulnara, byAcceptor: true },
        { kind: 'stageSubmitted' },
        { kind: 'stageAccepted', by: gulnara, byAcceptor: true },
        { kind: 'completed', by: gulnara },
      ]);
    },
  );

  it('у проекта спрашивают участников его полиса: участница компании принимать не может', async () => {
    const projectId = await deal('project');
    await join(company, GULNARA);
    const input = { projectId, acceptorId: GULNARA, reason };
    const res = await send('projects.assignAcceptor', input);
    const { payload } = expectErr(res, 'PROJECT_ACCEPTOR_NOT_IN_POLIS');
    expect(payload).toEqual({ acceptorId: GULNARA });
    expect(await get(projectId)).not.toHaveProperty('acceptor');
  });

  it('не назван — принимает организатор, и видно, чьё это решение и кто записал; у возврата тоже', async () => {
    const projectId = await deal('goal');
    const said = { basis: 'customer', saidBy: 'Гульнара' };
    const remark = { projectId, stage: 1, words: 'Нет цен' };
    await act('projects.returnStage', { ...remark, ...said });
    await submit(projectId);
    await act('projects.acceptStage', { projectId, ...accepting, ...said });

    const decided = { customer: 'Клиника «Здоровье»', saidBy: 'Гульнара' };
    const [{ acceptance, returned }] = (await get(projectId)).stages;
    for (const one of [acceptance, returned]) {
      expect(one).toMatchObject({ by: marat, basis: 'customer', ...decided });
      expect(one).not.toHaveProperty('byAcceptor');
    }
    const records = await history(projectId);
    expect(records.at(-3)).toMatchObject({ by: marat, ...decided });
    expect(records.at(-1)).toMatchObject({ by: marat, ...decided });
  });

  it('ушла — принять некому, пока не назовут другого; вернулась — снова вправе', async () => {
    const projectId = await deal('goal');
    await join(company, GULNARA);
    await name(projectId, GULNARA);
    await part(company, GULNARA);
    expect(await get(projectId)).toMatchObject({
      ...{ acceptor: gulnara, acceptorLeft: true },
    });

    for (const by of [GULNARA, MARAT]) {
      const text = await denied('acceptStage', { projectId, ...accepting }, by);
      expect(text).toContain('больше не');
    }
    expect((await get(projectId)).stages[0].state).toBe('submitted');

    now = T0 + 90 * DAY;
    await join(company, GULNARA, testUuid('p2'));
    expect((await get(projectId)).acceptorLeft).toBe(false);
    await act('projects.acceptStage', { projectId, ...accepting }, GULNARA);
  });

  it('приняли в члены — участие закончено: вправе, только став организатором', async () => {
    const projectId = await deal('goal');
    await join(company, GULNARA);
    await name(projectId, GULNARA);
    const member = { polisId: company, personId: GULNARA, basis };
    await act('polis.acceptMember', { ...member, voice: true });

    const own = { projectId, ...accepting };
    expect(await denied('acceptStage', own, GULNARA)).toContain('больше не');
    expect((await get(projectId)).acceptorLeft).toBe(true);
    await act('polis.addOrganizer', member);
    expect((await get(projectId)).acceptorLeft).toBe(false);
    await act('projects.acceptStage', own, GULNARA);
  });

  it('сменили и сняли — видны все, день и причина; принятое осталось за прежней', async () => {
    const projectId = await deal('goal');
    await join(company, GULNARA);
    await join(company, DANA, testUuid('p2'));
    await name(projectId, GULNARA);
    await act('projects.acceptStage', { projectId, ...accepting }, GULNARA);
    now = T0 + DAY;
    await name(projectId, DANA);
    await stage(projectId, 2);
    const second = { projectId, ...accepting, stage: 2 };
    expect(await denied('acceptStage', second, GULNARA)).toContain('названный');
    now = T0 + 2 * DAY;
    await name(projectId, null);
    await act('projects.acceptStage', second);

    const { stages, ...seen } = await get(projectId);
    expect(seen).not.toHaveProperty('acceptor');
    expect(seen).not.toHaveProperty('acceptorLeft');
    expect(stages).toMatchObject([
      { acceptance: { by: gulnara, byAcceptor: true } },
      { acceptance: { by: marat } },
    ]);
    const why = { by: marat, reason: { text: reason } };
    const kind = 'acceptorAssigned';
    const records: { kind: string }[] = await history(projectId);
    expect(records.filter((record) => record.kind === kind)).toMatchObject([
      { ...why, at: T0, acceptor: gulnara, was: { acceptor: null } },
      { ...why, at: T0 + DAY, acceptor: dana, was: { acceptor: gulnara } },
      { ...why, at: T0 + 2 * DAY, acceptor: null, was: { acceptor: dana } },
    ]);
    const about = await history(projectId, { personId: DANA });
    expect(about).toMatchObject([{ kind }, { kind }]);
  });

  it('цель передали: принимающий не из нового полиса снят той же записью, свой — остался', async () => {
    const move = async (projectId: string) => {
      const next = { name: 'gis-expert', leaderId: MARAT, basis };
      const { polisId } = await act<{ polisId: string }>(
        'polis.registerPolis',
        { ...next, name: `gis-${projectId}` },
      );
      const member = { polisId, personId: VERA, voice: false, basis };
      await act('polis.acceptMember', member);
      return polisId;
    };
    const goal = await deal('goal');
    await join(company, GULNARA);
    await name(goal, GULNARA);
    const first = await move(goal);
    const moved = { projectId: goal, reason };
    await act('projects.transferProject', { ...moved, polisId: first });

    expect(await get(goal)).not.toHaveProperty('acceptor');
    const [last] = (await history(goal)).slice(-1);
    expect(last).toMatchObject({ kind: 'changed', acceptor: null });
    expect(last.was).toMatchObject({
      ...{ acceptor: gulnara, polis: { polisId: company } },
    });

    await join(first, GULNARA, testUuid('p2'));
    await name(goal, GULNARA);
    const second = await move(company);
    await join(second, GULNARA, testUuid('p3'));
    await act('projects.transferProject', { ...moved, polisId: second });
    expect((await get(goal)).acceptor).toEqual(gulnara);
    expect((await history(goal)).at(-1)).not.toHaveProperty('acceptor');
  });
});

/** Ответы, какими их ждёт приложение на теге `v0.9.0`: короткая копия схем. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const Said = v.object({ text: v.string(), at: v.number() });
const OldSummary = {
  ...{ projectId: v.string(), name: v.string(), manager: Person },
  ...{ customer: v.optional(v.string()), managerLeft: v.boolean() },
  state: v.picklist(['open', 'completed', 'stopped']),
};
const OldProject = v.object({
  ...OldSummary,
  stages: v.array(
    v.object({
      stage: v.number(),
      state: v.string(),
      acceptance: v.optional(
        v.object({
          ...{ by: Person, at: v.number(), words: Said },
          basis: v.picklist(['customer', 'own']),
          customer: v.optional(v.string()),
        }),
      ),
      returned: v.optional(
        v.object({
          times: v.number(),
          by: Person,
          at: v.number(),
          words: Said,
        }),
      ),
    }),
  ),
});
const oldAbout = {
  ...{ no: v.number(), at: v.number(), by: Person, stage: v.number() },
  words: Said,
};
const OldRecords = v.array(
  v.variant('kind', [
    v.object({ kind: v.literal('stageReturned'), ...oldAbout }),
    v.object({
      ...{ kind: v.literal('stageAccepted'), ...oldAbout },
      customer: v.optional(v.string()),
    }),
  ]),
);

describe('App: принимающий и прежний тег', () => {
  it('v0.9.0 читает дело, список и приёмку: и без принимающего со слов, и с ним', async () => {
    const goal = await deal('goal');
    const said = { basis: 'customer', saidBy: 'Гульнара' };
    const remark = { projectId: goal, stage: 1, words: 'Нет цен' };
    await act('projects.returnStage', { ...remark, ...said });
    await submit(goal);
    await act('projects.acceptStage', {
      projectId: goal,
      ...accepting,
      ...said,
    });
    const about = (await history(goal)).filter((one: { kind: string }) =>
      ['stageReturned', 'stageAccepted'].includes(one.kind),
    );
    expect(v.parse(OldRecords, about)).toHaveLength(2);

    await stage(goal, 2);
    await name(goal, MARAT);
    await act('projects.acceptStage', {
      ...{ projectId: goal, ...accepting, stage: 2 },
    });

    const { stages } = v.parse(OldProject, await get(goal));
    expect(stages.map((one) => one.acceptance?.basis)).toEqual([
      'customer',
      'own',
    ]);
    expect(v.parse(v.array(v.object(OldSummary)), await list())).toHaveLength(
      1,
    );
  });

  it('строку прежнего кода чтение не переписывает, принимает организатор', async () => {
    const projectId = testUuid('old');
    // Строка — из `projects.project.json` кода `v0.9.0`, id свои.
    const old = {
      ...{ uuid: projectId, createdAt: T0, updatedAt: T0, version: 1 },
      ...{ polisId: company, name: 'polis', result: 'Работает' },
      ...{ managerId: VERA, formerNames: [], dueMoves: 0, state: 'open' },
      ...{ stages: [], dropped: [], stageDueMoves: 0, addedAfterStart: 0 },
      lastRecord: 1,
    };
    const file = dir().file('projects.project.json');
    await Bun.write(file, JSON.stringify([old]));

    expect(await get(projectId)).not.toHaveProperty('acceptor');
    expect(await Bun.file(file).json()).toEqual([old]);

    await stage(projectId, 1);
    await act('projects.acceptStage', { projectId, ...accepting });
    const [row] = await Bun.file(file).json();
    expect(row).not.toHaveProperty('acceptorId');
    expect(row.stages[0].acceptance).not.toHaveProperty('byAcceptor');
  });
});
