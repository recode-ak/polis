import { beforeEach, describe, expect, it } from 'bun:test';
import { ProjectsModuleDef } from '@polis/domain/projects';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import { TASK, TaskUcStand } from '../../task/uc/task-uc.fixture';
import {
  as,
  fromApp,
  GOALS,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Дела ведёт агент по поручению Марата, организатора: канал `agent` ставит
// сервер приёма. Полис ведёт u7-dev.

const OWNER = 'u7-dev';
const reason = 'Договорились';
const sent = { ready: 'Макет', where: 'figma' };
const NEW = testUuid('goal-new');
const mark = { by: MARAT, agent: true };

let stand: TaskUcStand;
beforeEach(() => {
  stand = new TaskUcStand();
  stand.seedGoals({ acceptorId: MARAT });
  stand.owners = { [POLIS]: OWNER };
});

const act = (
  uc: string,
  input: object,
  app: string | undefined = 'agent',
  personId = MARAT,
) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(personId),
    fromApp(app),
  );

/** Записи — в файл: ответы читают отметку оттуда. */
const keep = () => stand.events.put(stand.past);

type Row = { readonly submission?: { readonly agent?: true } };
const seen = async (projectId: string) => {
  const one = expectOk(await act('getProject', { projectId })) as unknown as {
    readonly nested: Row;
  };
  const all = expectOk(
    await act('listNestedGoals', { goalId: OUTER }),
  ) as unknown as readonly (Row & { readonly projectId: string })[];
  const row = all.find((goal) => goal.projectId === projectId);
  return [one.nested.submission, row?.submission];
};

describe('агент ведёт вложенную цель', () => {
  const lead = async () => {
    const goal = { projectId: NEW, name: 'Корзина', result: 'Работает' };
    expectOk(await act('addGoal', { goalId: OUTER, ...goal }));
    expectOk(await act('startGoal', { projectId: NEW }));
    expectOk(await act('changeProject', { projectId: NEW, name: 'Заказ' }));
    expectOk(await act('submitGoal', { projectId: NEW, ...sent }));
  };

  it('завёл, начал, изменил и сдал: в каждой записи человек и agent; хозяину одна весть', async () => {
    await lead();
    expect(stand.recorded()).toMatchObject([
      { kind: 'created', ...mark },
      { kind: 'goalStarted', ...mark },
      { kind: 'changed', ...mark },
      { kind: 'goalSubmitted', ...mark },
    ]);
    expect(stand.told()).toEqual([
      {
        ...{ kind: 'nestedAwaits', app: OWNER, polisId: POLIS },
        ...{ projectId: NEW, goalId: OUTER },
      },
    ]);
  });

  it('хозяин не назван — то же, но вести нет', async () => {
    stand.owners = {};
    await lead();
    expect(stand.recorded()).toHaveLength(4);
    expect(stand.told()).toEqual([]);
  });

  it('в состоянии отметки нет: его читает и прежняя версия', async () => {
    await lead();
    const input = { projectId: GOALS.started, reason };
    expectOk(await act('cancelProject', input));
    for (const id of [NEW, GOALS.started]) {
      const text = JSON.stringify(stand.repo.restoredOrThrow(id).snapshot());
      expect(text).not.toContain('agent');
    }
  });

  it('кто сдал, видно в обоих чтениях; принял человек — у приёмки отметки нет', async () => {
    await lead();
    await keep();
    for (const said of await seen(NEW)) {
      expect(said).toMatchObject({ agent: true, by: { personId: MARAT } });
    }
    const yes = { projectId: NEW, words: 'Да', basis: 'own' };
    expectOk(await act('acceptGoal', yes, OWNER));
    expect(stand.recorded().at(-1)).not.toHaveProperty('agent');
    for (const said of await seen(NEW)) expect(said?.agent).toBe(true);
  });

  it('вернули, и сдал уже человек — отметки у сдачи нет', async () => {
    await lead();
    const back = { projectId: NEW, words: 'Нет цен' };
    expectOk(await act('returnGoal', back, OWNER));
    expectOk(await act('submitGoal', { projectId: NEW, ...sent }, OWNER));
    await keep();
    for (const said of await seen(NEW)) {
      expect(said).toBeDefined();
      expect(said).not.toHaveProperty('agent');
    }
  });

  it('отменил цель с вложенной — закрыты обе, и отметка у обеих', async () => {
    const goal = { projectId: GOALS.started, name: 'Каталог' };
    const inside = { goal, order: 1 };
    stand.seedOther({ uuid: NEW, name: 'Цены', inside });
    const input = { projectId: GOALS.started, reason };
    expectOk(await act('cancelProject', input));
    expect(stand.recorded()).toMatchObject([
      { kind: 'stopped', cancelled: true, ...mark },
      { kind: 'stopped', cancelled: true, ...mark },
    ]);
  });

  it.each(['agent', 'channel', 'by'])(
    'поле тела %s не ставит и не снимает отметку',
    async (field) => {
      const input = { projectId: GOALS.next, [field]: false };
      await act('startGoal', input);
      await act('startGoal', { projectId: GOALS.next });
      expect(stand.recorded()).toMatchObject([
        { kind: 'goalStarted', ...mark },
      ]);
      const faked = { projectId: GOALS.submitted, words: 'Нет цен' };
      await act('returnGoal', { ...faked, [field]: true }, OWNER);
      expect(stand.recorded().slice(1)).not.toContainEqual(
        expect.objectContaining({ agent: true }),
      );
    },
  );
});

describe('агент записывает приёмку и возврат', () => {
  const own = { projectId: GOALS.submitted, basis: 'own' };
  const about = { app: OWNER, projectId: GOALS.submitted, goalId: OUTER };
  const DECISIONS = [
    ...[['acceptGoal', 'completed', 'Годится', 'nestedClosed'] as const],
    ...[['returnGoal', 'goalReturned', 'Нет цен', 'nestedBack'] as const],
  ];

  it.each(DECISIONS)(
    '%s: в записи слова, человек и agent, хозяину одна весть; в состоянии отметки нет',
    async (uc, kind, words, notice) => {
      expectOk(await act(uc, { ...own, words }));
      expect(stand.recorded()).toMatchObject([{ kind, words, ...mark }]);
      expect(stand.told()).toEqual([
        expect.objectContaining({ kind: notice, ...about }),
      ]);
      const goal = stand.repo.restoredOrThrow(GOALS.submitted).snapshot();
      expect(JSON.stringify(goal)).not.toContain('agent');
      const said = kind === 'completed' ? goal.closed : goal.nested?.returned;
      expect(said).toMatchObject({ by: MARAT, words: { text: words } });
    },
  );

  it.each(DECISIONS)('%s: хозяина нет — то же', async (uc, kind, words) => {
    stand.owners = {};
    expectOk(await act(uc, { ...own, words }));
    expect(stand.recorded()).toMatchObject([{ kind, words, ...mark }]);
  });

  it.each(DECISIONS)(
    '%s: человек ключа не принимающий — прежний отказ, ничего не записано',
    async (uc, _kind, words) => {
      const input = { ...own, words };
      expectErr(await act(uc, input, 'agent', VERA), 'ACCESS_DENIED');
      stand.expectNothingWritten();
    },
  );
});

describe('остальное агенту нельзя', () => {
  /** Сам проект: верхняя цель. */
  const TOP: Readonly<Record<string, object>> = {
    changeProject: { projectId: PROJECT, name: 'Полис' },
    cancelProject: { projectId: PROJECT, reason },
  };
  const WAITING = testUuid('waiting-task');
  const CLOSED: Readonly<Record<string, object>> = {
    createProject: {
      ...{ polisId: POLIS, name: 'Сайт', result: 'Есть', managerId: VERA },
    },
    transferProject: { projectId: PROJECT, polisId: TEAM, reason },
    giveOwnPolis: { projectId: PROJECT, ownPolisId: TEAM, reason },
    changePolisKind: { polisId: TEAM, kind: 'department', basis: reason },
    moveProject: { projectId: PROJECT, current: true },
    assignManager: { projectId: PROJECT, managerId: MARAT, reason },
    assignAcceptor: { projectId: PROJECT, acceptorId: MARAT, reason },
    completeProject: { projectId: PROJECT, words: 'Сдано' },
    stopProject: { projectId: PROJECT, reason },
    correctWords: {
      ...{ projectId: PROJECT, record: 2, field: 'reason', text: 'Иначе' },
    },
    moveTask: { taskId: TASK, goalId: PROJECT },
    assignTask: { taskId: TASK, assigneeId: VERA, reason },
    takeTask: { taskId: WAITING },
    declineTask: { taskId: TASK, reason },
    turnIntoGoal: { taskId: TASK, result: 'Работает', managerId: VERA },
    sayTaskWords: { taskId: testUuid('done-task'), text: 'Сделано' },
    eraseTaskWords: { taskId: testUuid('done-task') },
  };
  const LED = [
    ...['addGoal', 'startGoal', 'changeProject', 'submitGoal'],
    ...['cancelProject', 'createTask', 'changeTask', 'completeTask'],
    ...['cancelTask', 'acceptGoal', 'returnGoal'],
  ];
  /** Их зовёт само приложение, без человека: сюда агент не доходит. */
  const OF_APPS = ['openAppTask', 'closeAppTask', 'syncAppTasks'];

  beforeEach(async () => {
    stand.team(VERA, 'project', POLIS, { organizers: [VERA, MARAT] });
    stand.participants({});
    const project = stand.seed();
    const put = { managerId: OLEG, reason };
    expectOk(project.assignManager(put, MARAT, T0));
    const [event] = project.pullEvents().slice(-1);
    const eventId = crypto.randomUUID();
    await stand.events.put([
      { ...event, eventId, aggregateId: PROJECT } as never,
    ]);
    stand.repo.seed(project.snapshot());
    stand.seedTask({ assigneeId: MARAT });
    stand.seedTask({ uuid: WAITING, personIds: [MARAT] });
    stand.seedTask({ uuid: testUuid('done-task'), assigneeId: MARAT }, (task) =>
      task.complete(MARAT, T0, undefined, 'Готово'),
    );
  });

  it('о каждой команде модуля решено, можно ли её агенту', () => {
    const names = ProjectsModuleDef.useCases
      .filter(({ type }) => type === 'command')
      .map(({ name }) => String(name));
    const known = [...LED, ...Object.keys(CLOSED), ...OF_APPS];
    expect(names.sort()).toEqual(known.sort());
  });

  it.each([...Object.entries(CLOSED), ...Object.entries(TOP)])(
    '%s: отказ, есть у полиса хозяин или нет',
    async (uc, input) => {
      for (const owners of [{ [POLIS]: OWNER, [TEAM]: OWNER }, {}]) {
        stand.owners = owners;
        expectErr(await act(uc, input), 'PROJECT_BY_PERSON_ONLY');
      }
      stand.expectNothingWritten();
      // Тот же вход от команды `polis` проходит: отказал канал, а не ввод.
      expectOk(await act(uc, input, 'cli'));
    },
  );
});

describe('день события называет хозяин, а не агент', () => {
  const happened = { day: '2026-12-01', imported: true };
  const goal = { goalId: OUTER, projectId: NEW, name: 'Смета', result: 'Есть' };
  const stop = { projectId: GOALS.started, reason };

  it.each([
    ['хозяин назван', { [POLIS]: OWNER }, 'POLIS_OWNER_APP_OTHER'],
    ['хозяина нет', {}, 'POLIS_OWNER_APP_ABSENT'],
  ] as const)('%s — отказ и новой цели, и отмене', async (_, owners, code) => {
    stand.owners = owners;
    expectErr(await act('addGoal', { ...goal, happened }), code);
    expectErr(await act('cancelProject', { ...stop, happened }), code);
    // Хозяину можно, агенту без дня — тоже.
    expectOk(await act('addGoal', goal));
    expectOk(await act('cancelProject', stop));
  });
});
