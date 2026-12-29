import { beforeEach, describe, expect, it } from 'bun:test';
import { ClosePolisUcDef } from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects';
import { type Caller, type Identified, SystemCaller } from 'dmg-core';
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
  type ProjectUcStand,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Полис, который управляет делом, ведёт названное приложение: кто ещё может
// менять дело и задачу — по каждой команде модуля.

const OWNER = 'open-school';
const reason = 'Договорились';
const plan = { name: 'Форма', result: 'Готово', check: 'Посмотреть' };
const first = { projectId: PROJECT, stage: 1 };

type Reached = Parameters<ProjectUcStand['seed']>[0];

/** Задача, которую может взять Марат. */
const WAITING = testUuid('waiting-task');
/** Действие Марата, организатора, и до чего дошла стадия перед ним. */
const LED: Readonly<Record<string, readonly [Reached, object]>> = {
  createProject: [
    'next',
    { polisId: POLIS, name: 'Сайт', result: 'Работает', managerId: VERA },
  ],
  transferProject: ['next', { projectId: PROJECT, polisId: TEAM, reason }],
  giveOwnPolis: ['next', { projectId: PROJECT, ownPolisId: TEAM, reason }],
  moveProject: ['next', { projectId: PROJECT, current: true }],
  assignManager: ['next', { projectId: PROJECT, managerId: OLEG, reason }],
  assignAcceptor: ['next', { projectId: PROJECT, acceptorId: MARAT, reason }],
  completeProject: ['accepted', { projectId: PROJECT }],
  stopProject: ['next', { projectId: PROJECT, reason }],
  cancelProject: ['next', { projectId: PROJECT, reason }],
  acceptStage: ['submitted', { ...first, words: 'Да', basis: 'own' }],
  returnStage: ['submitted', { ...first, words: 'Нет цен' }],
  changeProject: ['next', { projectId: PROJECT, name: 'Полис', reason }],
  addStage: ['next', { projectId: PROJECT, ...plan }],
  changeStage: ['next', { ...first, name: 'Форма', reason }],
  moveStageDue: ['next', { ...first, due: '2027-06-01', reason }],
  splitStage: [
    'next',
    { ...first, parts: [plan, { ...plan, name: 'Касса' }], reason },
  ],
  removeStage: ['next', { ...first, reason }],
  startStage: ['next', first],
  submitStage: ['started', { ...first, ready: 'Текст', where: 'docs' }],
  addGoal: ['next', { goalId: OUTER, name: 'Корзина', result: 'Работает' }],
  startGoal: ['next', { projectId: GOALS.next }],
  submitGoal: [
    'next',
    { projectId: GOALS.started, ready: 'Макет', where: 'figma' },
  ],
  acceptGoal: [
    'next',
    { projectId: GOALS.submitted, words: 'Да', basis: 'own' },
  ],
  returnGoal: ['next', { projectId: GOALS.submitted, words: 'Нет цен' }],
  createTask: ['next', { polisId: POLIS, text: 'Позвонить', assigneeId: VERA }],
  moveTask: ['next', { taskId: TASK, goalId: PROJECT }],
  assignTask: ['next', { taskId: TASK, assigneeId: VERA, reason }],
  changeTask: ['next', { taskId: TASK, text: 'Написать' }],
  takeTask: ['next', { taskId: WAITING }],
  completeTask: ['next', { taskId: TASK }],
  declineTask: ['next', { taskId: TASK, reason }],
  cancelTask: ['next', { taskId: TASK, reason }],
  turnIntoGoal: ['next', { taskId: TASK, result: 'Работает', managerId: VERA }],
};

/** Их хозяин делает и сам: `app-alone.test.ts`. */
const ALONE = [
  ...['createProject', 'addGoal', 'startGoal'],
  ...['completeProject', 'stopProject'],
];

let stand: TaskUcStand;
beforeEach(() => {
  stand = new TaskUcStand();
  // Отказаться может только исполнитель.
  stand.seedTask({ assigneeId: MARAT });
  stand.seedTask({ uuid: WAITING, personIds: [MARAT] });
  stand.team(VERA, 'project', POLIS, { organizers: [VERA, MARAT] });
  stand.participants({});
  // Марат — организатор и принимающий: за руководителя внешней он не примет.
  stand.seedGoals({ acceptorId: MARAT });
  // Хозяин и у полиса внутри: спросить надо управляющий, а не его.
  stand.owners = { [POLIS]: OWNER, [TEAM]: 'u7-dev' };
});

const act = (
  uc: string,
  input: object,
  app?: string,
  caller: Caller<Identified> = as(MARAT),
) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    caller,
    fromApp(app),
  );

describe('управляющий полис ведёт названное приложение', () => {
  it('команды — все, кроме правки своих слов, смены вида и задач приложений', () => {
    const names = ProjectsModuleDef.useCases
      .filter(({ type }) => type === 'command')
      .map(({ name }) => String(name));
    expect(names.sort()).toEqual(
      [
        ...['correctWords', 'sayTaskWords', 'eraseTaskWords'],
        ...['changePolisKind', ...Object.keys(LED)],
        // Их зовёт само приложение, человеку они закрыты: `task/uc`.
        ...['openAppTask', 'closeAppTask', 'syncAppTasks', 'importGoal'],
      ].sort(),
    );
  });

  it.each(Object.entries(LED))(
    '%s: другое приложение и безымянное — отказ называет хозяина',
    async (uc, [reached, input]) => {
      stand.seed(reached);
      for (const app of ['u7-dev', undefined]) {
        const res = await act(uc, input, app);
        const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
        expect(payload).toEqual({ ownerApp: OWNER });
      }
      stand.expectNothingWritten();
    },
  );

  it.each(
    Object.entries(LED).flatMap(([uc, [reached, input]]) =>
      [OWNER, 'cli'].map((app) => [uc, app, reached, input] as const),
    ),
  )('%s: %s — можно', async (uc, app, reached, input) => {
    stand.seed(reached);
    expectOk(await act(uc, input, app));
    expect(stand.ctx.published.length).toBeGreaterThan(0);
  });

  it.each(
    Object.entries(LED).flatMap(([uc, [reached, input]]) =>
      ['u7-dev', undefined].map((app) => [uc, app, reached, input] as const),
    ),
  )('%s: хозяин не назван, приложение %s — можно', async (uc, app, ...of) => {
    const [reached, input] = of;
    stand.owners = { [TEAM]: OWNER };
    stand.seed(reached);
    expectOk(await act(uc, input, app));
  });

  it.each(Object.entries(LED).filter(([uc]) => !ALONE.includes(uc)))(
    '%s: приложение без человека — отказ и хозяину',
    async (uc, [reached, input]) => {
      stand.seed(reached);
      const nobody = new SystemCaller<Identified>({
        ...{ module: 'lessons', kind: 'job', name: 'endSilent' },
      });
      // Передачу зовёт только человек: вызов от приложения не доходит до права.
      const code = uc === 'transferProject' ? 'UNAUTHORIZED' : 'ACCESS_DENIED';
      expectErr(await act(uc, input, OWNER, nobody), code);
      stand.expectNothingWritten();
    },
  );

  it('свои слова правят из любого приложения', async () => {
    const project = stand.seed();
    expectOk(project.assignManager({ managerId: OLEG, reason }, MARAT, T0));
    const [event] = project.pullEvents().slice(-1);
    const eventId = crypto.randomUUID();
    await stand.events.put([
      { ...event, eventId, aggregateId: PROJECT } as never,
    ]);
    stand.repo.seed(project.snapshot());
    const { no } = (event as unknown as { payload: { no: number } }).payload;
    const fix = { projectId: PROJECT, record: no, field: 'reason' };
    expectOk(await act('correctWords', { ...fix, text: 'Иначе' }, 'u7-dev'));
  });

  it('право считают раньше хозяина, «id занят» — тоже', async () => {
    stand.seed();
    const start = await act('startStage', first, 'u7-dev', as(OLEG));
    expectErr(start, 'ACCESS_DENIED');
    const again = { ...LED.createProject?.[1], projectId: PROJECT };
    expectErr(await act('createProject', again, 'u7-dev'), 'PROJECT_ID_TAKEN');
  });

  it('чужой и занятое имя — отказ называет хозяина, а не имя', async () => {
    const { name } = stand.seed().snapshot();
    const again = { ...LED.createProject?.[1], name };
    const res = await act('createProject', again, 'u7-dev');
    expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expectErr(await act('createProject', again, OWNER), 'PROJECT_NAME_TAKEN');
  });

  it('проект со своим полисом заводит хозяин места, а не этого полиса', async () => {
    const site = { polisId: POLIS, name: 'Сайт', result: 'Работает' };
    const input = { ...site, ownPolisId: TEAM };
    const res = await act('createProject', input, 'u7-dev');
    const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: OWNER });
    stand.expectNothingWritten();
    expectOk(await act('createProject', input, OWNER));
  });

  it('у проекта со своим полисом решает хозяин этого полиса, а не компании', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    const res = await act('startStage', first, OWNER);
    const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: 'u7-dev' });
    expectOk(await act('startStage', first, 'u7-dev'));
  });

  it('его и закрывает хозяин своего полиса: у компании он другой', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    const input = { projectId: PROJECT, reason };
    const closed = () =>
      stand.polis.received.filter(({ def }) => def === ClosePolisUcDef);
    expectErr(await act('stopProject', input, OWNER), 'POLIS_OWNER_APP_OTHER');
    expect(closed()).toEqual([]);
    expectOk(await act('stopProject', input, 'u7-dev'));
    expect(closed()).toHaveLength(1);
  });

  it('вид меняет хозяин самого полиса: у родителя он другой', async () => {
    const organizers = [VERA, MARAT];
    stand.team(VERA, 'project', POLIS, { organizers });
    const input = { polisId: TEAM, kind: 'department', basis: reason };
    const res = await act('changePolisKind', input, OWNER);
    const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: 'u7-dev' });
    const nobody = new SystemCaller<Identified>({
      ...{ module: 'lessons', kind: 'job', name: 'endSilent' },
    });
    const alone = await act('changePolisKind', input, 'u7-dev', nobody);
    expectErr(alone, 'ACCESS_DENIED');
    stand.expectNothingWritten();
    for (const app of ['u7-dev', 'cli']) {
      expectOk(await act('changePolisKind', input, app));
    }
  });

  it('его не передают, что бы ни говорил хозяин компании', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    const input = { projectId: PROJECT, polisId: TEAM, reason };
    const res = await act('transferProject', input, 'u7-dev');
    expectErr(res, 'PROJECT_HAS_OWN_POLIS');
  });

  it('второго полиса ему не дать, что бы ни говорил хозяин компании', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    const [, input] = LED.giveOwnPolis ?? ['next', {}];
    const res = await act('giveOwnPolis', input, 'u7-dev');
    expectErr(res, 'PROJECT_HAS_OWN_POLIS');
  });

  it('цель передают из полиса хозяина в полис с другим', async () => {
    stand.seed();
    const [, input] = LED.transferProject ?? ['next', {}];
    expectOk(await act('transferProject', input, OWNER));
  });
});
