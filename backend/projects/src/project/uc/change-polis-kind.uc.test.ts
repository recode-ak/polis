import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetPolisUcDef,
  PolisErrors,
  SetPolisKindUcDef,
} from '@polis/domain/polis/contract';
import { TaskAr } from '@polis/domain/projects';
import { ok, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  ALIEN,
  as,
  fromApp,
  LEADER,
  MARAT,
  noText,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  polisAnswer,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Полис меняет вид: кто вправе, что говорят «Полису» и что с делом, чей это
// полис. Куда какому виду можно — в тестах «Полиса», всё вместе — в сборке.

const basis = 'Школа работает дальше, без срока';
const BOTH = [VERA, MARAT];

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.team(VERA, 'project', POLIS, { organizers: BOTH });
});

const change = (input: object = {}, by = MARAT) =>
  createProjectsModule(stand.deps).dispatch(
    {
      uc: 'changePolisKind',
      input: { polisId: TEAM, kind: 'department', basis, ...input },
    } as never,
    as(by),
    // Новый запрос каждый раз: на тот же самый платформа повторит ответ.
    fromApp(),
  );
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const settings = () =>
  stand.polis.received.filter(({ def }) => def === SetPolisKindUcDef);

describe('ChangePolisKindUc', () => {
  it.each(['department', 'company'])(
    '%s: полису — вид от имени человека, делу — конец с признаком; стадии как были',
    async (kind) => {
      const before = stand.seed('submitted', { ownPolisId: TEAM }).snapshot();

      expect(expectOk(await change({ kind }))).toEqual({});

      const [call, ...rest] = settings();
      expect(rest).toEqual([]);
      expect(call?.input).toEqual({ polisId: TEAM, kind, basis });
      expect(call?.caller).toBeInstanceOf(SystemCaller);
      expect(call?.caller.subject()?.uuid).toBe(MARAT);
      expect(stand.recorded()).toMatchObject([
        { kind: 'stopped', by: MARAT, reason: basis, became: kind },
      ]);
      const now = stand.repo.restoredOrThrow(PROJECT).snapshot();
      expect(now).toMatchObject({
        state: 'stopped',
        closed: { by: MARAT, at: T1, became: kind, reason: { text: basis } },
      });
      expect(now.stages).toEqual(before.stages);
    },
  );

  it.each([
    ['нет', () => undefined],
    [
      'закрыто раньше',
      () => {
        stand.seed('accepted', { ownPolisId: TEAM });
        stand.given((p) => p.complete(VERA, T0));
      },
    ],
    [
      'цель и чужой проект — не его',
      () => {
        stand.seed();
        const own = { ownPolisId: testUuid('next-team') };
        stand.seedOther({ ...own, name: 'Соседняя' });
      },
    ],
  ])('дела %s — меняется только полис', async (_, given) => {
    given();
    expectOk(await change());
    expect(settings()).toHaveLength(1);
    stand.expectNothingWritten();
  });

  it('открытое внутри не мешает: ни дело, ни полис не спрашивают', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    stand.seedOther({ polisId: TEAM });
    const shop = { polisId: testUuid('shop'), name: 'Касса' };
    const inside = [{ ...shop, kind: 'project', parentId: TEAM }];
    stand.team(VERA, 'project', POLIS, { organizers: BOTH, inside });
    expectOk(await change());
    expect(stand.recorded()).toHaveLength(1);
  });

  it('вид уже такой: дело открыто — довести до конца, нет — POLIS_KIND_SAME', async () => {
    stand.polis.answer(SetPolisKindUcDef, () => ok({ changed: false }));
    expectErr(await change(), 'POLIS_KIND_SAME');
    stand.expectNothingWritten();

    stand.seed('next', { ownPolisId: TEAM });
    expectOk(await change());
    expect(stand.recorded()).toMatchObject([{ became: 'department' }]);
    stand.repo.seed(stand.repo.restoredOrThrow(PROJECT).snapshot());
    expectErr(await change(), 'POLIS_KIND_SAME');
    expect(stand.recorded()).toHaveLength(1);
  });

  it.each([
    PolisErrors.CLOSED,
    PolisErrors.KIND_FINAL,
    PolisErrors.PLACE_FORBIDDEN,
  ])('«Полис» отказал — дело открыто, записи нет: %#', async (error) => {
    stand.seed('next', { ownPolisId: TEAM });
    const refused = error.err();
    stand.polis.answer(SetPolisKindUcDef, () => refused);
    expect(await change()).toMatchObject({ error: refused.error });
    stand.expectNothingWritten();
    expect(stand.repo.restoredOrThrow(PROJECT).isOpen).toBe(true);
  });

  it.each([
    ['организатор только полиса', VERA],
    ['организатор только родителя', LEADER],
    ['член обоих', OLEG],
    ['посторонний', ALIEN],
  ])('%s — отказ раньше всего, что скажет полис', async (_, by) => {
    stand.seed('next', { ownPolisId: TEAM });
    const res = await change({}, by);
    const { payload } = expectErr(res, 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'canChangeKind' });
    expect(settings()).toEqual([]);
    stand.expectNothingWritten();
  });

  it('стоит сам — POLIS_PARENT_ABSENT, и тому, кто его ведёт; полиса нет — POLIS_NOT_FOUND', async () => {
    const alone = { polisId: POLIS };
    expectErr(await change(alone, LEADER), 'POLIS_PARENT_ABSENT');
    expectErr(await change(alone, ALIEN), 'POLIS_PARENT_ABSENT');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: TEAM }),
    );
    expectErr(await change(), 'POLIS_NOT_FOUND');
    expect(settings()).toEqual([]);
  });

  it('причина обязательна, вид — из трёх: INPUT_VALIDATION', async () => {
    const kinds = {
      path: 'kind',
      message: 'Нужно одно из значений: department, company, project',
    };
    for (const [wrong, issue] of [
      [{ kind: undefined }, kinds],
      [{ kind: 'цех' }, kinds],
      [{ basis: ' ' }, noText('basis')],
    ] as const) {
      const { payload } = expectErr(await change(wrong), 'INPUT_VALIDATION');
      expect(payload.issues).toEqual([issue]);
    }
    expect(settings()).toEqual([]);
  });
});

describe('ChangePolisKindUc: проектом', () => {
  const result = 'Набор закончен';
  const toProject = (input: object = {}, by = MARAT) =>
    change({ kind: 'project', result, ...input }, by);
  const department = (kind = 'department') =>
    stand.team(VERA, kind, POLIS, { organizers: BOTH });
  /** Прежнее дело того же полиса: закрыто сменой вида. */
  const past = (name: string) =>
    stand.seedOther({ name, ownPolisId: TEAM }, (p) =>
      p.become('department', 'так', VERA, T0),
    );
  beforeEach(() => department());

  it('у родителя — новое дело: имя и руководитель от полиса, результат назван', async () => {
    const { projectId } = expectOk(await toProject()) as { projectId: string };

    expect(settings().map(({ input }) => input)).toEqual([
      { polisId: TEAM, kind: 'project', basis },
    ]);
    const made = stand.repo.restoredOrThrow(projectId).snapshot();
    expect(made).toMatchObject({
      ...{ polisId: POLIS, ownPolisId: TEAM, name: 'Команда', result },
      ...{ state: 'open', stages: [], formerNames: [] },
    });
    for (const absent of ['managerId', 'acceptorId', 'customer', 'due']) {
      expect(made[absent as 'due']).toBeUndefined();
    }
    const [record, ...rest] = stand.recorded();
    expect(rest).toEqual([]);
    expect(plain(record)).toEqual({
      ...{ kind: 'created', no: 1, at: T1, by: MARAT },
      ...{ name: 'Команда', result, managerId: LEADER },
    });
  });

  it('результата нет или он не к месту — INPUT_VALIDATION, «Полис» не спрошен', async () => {
    const absent = expectErr(
      await change({ kind: 'project' }),
      'INPUT_VALIDATION',
    );
    expect(absent.payload.issues).toEqual([
      { path: 'result', message: 'Поле не заполнено' },
    ]);
    const empty = expectErr(
      await toProject({ result: ' ' }),
      'INPUT_VALIDATION',
    );
    expect(empty.payload.issues).toEqual([noText('result')]);
    for (const kind of ['department', 'company']) {
      const extra = expectErr(
        await change({ kind, result }),
        'INPUT_VALIDATION',
      );
      expect(extra.payload.issues).toEqual([
        { path: 'result', message: 'Такого поля нет' },
      ]);
    }
    expect(stand.polis.received).toEqual([]);
  });

  it.each([
    ['открытого дела', () => stand.seedOther({ name: 'Команда' })],
    [
      'закрытого, и прежнее',
      () =>
        stand.seedOther(
          { name: 'команда' },
          (p) => p.changeDetails({ name: 'Иначе' }, VERA, T0),
          (p) => p.stop('так', VERA, T0),
        ),
    ],
    [
      'прежнего дела другого полиса',
      () =>
        stand.seedOther(
          { name: 'Команда', ownPolisId: testUuid('next-team') },
          (p) => p.become('department', 'так', VERA, T0),
        ),
    ],
  ])('имя %s — PROJECT_NAME_TAKEN, «Полис» не тронут', async (_, given) => {
    given();
    const { payload } = expectErr(await toProject(), 'PROJECT_NAME_TAKEN');
    expect(payload).toEqual({ name: 'Команда' });
    expect(settings()).toEqual([]);
    stand.expectNothingWritten();
  });

  it('своё прежнее дело не мешает: оно закрыто, рядом новое', async () => {
    const before = past('Команда').snapshot();
    const { projectId } = expectOk(await toProject()) as { projectId: string };
    expect(projectId).not.toBe(before.uuid);
    expect(stand.repo.saved.map(({ uuid }) => uuid)).toEqual([projectId]);
    expect(stand.repo.restoredOrThrow(before.uuid).snapshot()).toEqual(before);
  });

  it('полис занят делом, которое закрыли иначе, — PROJECT_OWN_POLIS_BUSY', async () => {
    const other = stand.seedOther({ ownPolisId: TEAM }, (p) =>
      p.stop('так', VERA, T0),
    );
    const res = await toProject();
    const { payload } = expectErr(res, 'PROJECT_OWN_POLIS_BUSY');
    expect(payload).toEqual({ projectId: other.uuid });
    expect(settings()).toEqual([]);
  });

  it('уже проект: дела нет — заводит, есть открытое — POLIS_KIND_SAME', async () => {
    department('project');
    stand.polis.answer(SetPolisKindUcDef, () => ok({ changed: false }));
    past('Команда');
    const { projectId } = expectOk(await toProject()) as { projectId: string };
    expect(stand.recorded()).toMatchObject([{ kind: 'created' }]);
    stand.repo.seed(stand.repo.restoredOrThrow(projectId).snapshot());

    expectErr(await toProject(), 'POLIS_KIND_SAME');
    expect(stand.recorded()).toHaveLength(1);
  });

  it('смена вида оборвалась, дело ещё открыто — оно и остаётся, второго нет', async () => {
    const deal = stand.seed('submitted', { ownPolisId: TEAM });
    expect(expectOk(await toProject())).toEqual({ projectId: deal.uuid });
    expect(settings()).toHaveLength(1);
    stand.expectNothingWritten();
  });

  it.each([
    () => PolisErrors.INSIDE_FORBIDDEN.err({ polises: [] }),
    () => PolisErrors.CLOSED.err(),
  ])('«Полис» отказал — дела нет: %#', async (refuse) => {
    const refused = refuse();
    stand.polis.answer(SetPolisKindUcDef, () => refused);
    expect(await toProject()).toMatchObject({ error: refused.error });
    stand.expectNothingWritten();
  });

  it('закрыт или компания — это важнее занятого имени', async () => {
    stand.seedOther({ name: 'Команда' });
    const closed = { at: T0, basis: 'Проект «Команда» выполнен' };
    const own = { organizers: BOTH, closed };
    stand.team(VERA, 'project', POLIS, own);
    stand.polis.answer(SetPolisKindUcDef, () => PolisErrors.CLOSED.err());
    expectErr(await toProject(), 'POLIS_CLOSED');

    department('company');
    stand.polis.answer(SetPolisKindUcDef, () => PolisErrors.KIND_FINAL.err());
    expectErr(await toProject(), 'POLIS_KIND_FINAL');
    stand.expectNothingWritten();
  });

  it('право и хозяин — раньше имени', async () => {
    stand.seedOther({ name: 'Команда' });
    expectErr(await toProject({}, VERA), 'ACCESS_DENIED');
    stand.owners = { [TEAM]: 'open-school' };
    expectErr(await toProject(), 'POLIS_OWNER_APP_OTHER');
  });
});

describe('дело, чей полис стал компанией', () => {
  // О людях вложенной компании «Полис» без `nested` не говорит.
  const answer = () => {
    const head = { polisId: POLIS, name: 'u7-dev' };
    const team = { polisId: TEAM, name: 'Команда', kind: 'company' };
    const leader = { personId: VERA };
    stand.polis.answer(GetPolisUcDef, (input) =>
      polisAnswer(
        head,
        [LEADER],
        [LEADER],
        [
          {
            ...{ ...team, parentId: POLIS },
            ...(input.nested && { leader, members: [] }),
          },
        ],
      ),
    );
  };
  const ask = (uc: string, input: object) =>
    createProjectsModule(stand.deps).dispatch(
      { uc, input } as never,
      as(ALIEN),
      TEST_TRACE,
    );

  it('читается и само, и в списке: кто ведёт полис и кем он стал', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    expectOk(await change({ kind: 'company' }));
    answer();
    const said = {
      manager: { personId: VERA },
      state: 'stopped',
      closed: { became: 'company', by: { personId: MARAT } },
    };

    const project = await ask('getProject', { projectId: PROJECT });
    expect(expectOk(project)).toMatchObject(said);
    const list = await ask('listProjects', { polisId: POLIS });
    expect(expectOk(list)).toMatchObject([said]);
  });
});

describe('открытые задачи виду не мешают', () => {
  it('дело закрыто, задача осталась в полисе, и её можно выполнить', async () => {
    const [taskId, text] = [testUuid('task'), 'Позвонить'];
    const input = { uuid: taskId, polisId: TEAM, text, assigneeId: OLEG };
    stand.participants({});
    stand.seed('next', { ownPolisId: TEAM });
    stand.tasks.seed(expectOk(TaskAr.create(input, VERA, T0)).snapshot());

    expect(expectOk(await change())).toEqual({});

    expect(stand.repo.restoredOrThrow(PROJECT).isOpen).toBe(false);
    expect(stand.tasks.saved).toEqual([]);
    const complete = { uc: 'completeTask', input: { taskId } } as const;
    const module = createProjectsModule(stand.deps);
    expectOk(await module.dispatch(complete, as(OLEG), fromApp()));
    expect(stand.tasks.restoredOrThrow(taskId).isOpen).toBe(false);
  });
});
