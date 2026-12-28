import { beforeEach, describe, expect, it } from 'bun:test';
import { AcceptStageUcDef, ProjectsModuleDef } from '@polis/domain/projects';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import { TASK, TaskUcStand } from '../../task/uc/task-uc.fixture';
import {
  as,
  GOALS,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  type ProjectUcStand,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Организатор компании ведёт её проекты наравне с руководителем. Что делает
// каждое действие — в его тесте, здесь — кто вправе.

const reason = 'Договорились';
const plan = { name: 'Форма', result: 'Готово', check: 'Посмотреть' };
const first = { projectId: PROJECT, stage: 1 };

type Reached = Parameters<ProjectUcStand['seed']>[0];

/** Действие и до чего дошла стадия перед ним; проект ведёт Вера. */
const INPUTS: Readonly<Record<string, readonly [Reached, object]>> = {
  createProject: [
    'next',
    { polisId: POLIS, name: 'Сайт', result: 'Работает', managerId: VERA },
  ],
  moveProject: ['next', { projectId: PROJECT, current: true }],
  turnIntoGoal: ['next', { taskId: TASK, result: 'Работает', managerId: VERA }],
  giveOwnPolis: ['next', { projectId: PROJECT, ownPolisId: TEAM, reason }],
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
};

const DENIED: Readonly<Record<string, string>> = {
  canOrganize:
    'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
  canManage:
    'Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.',
};

/** Из описаний модуля: новое действие без входа выше не пройдёт. */
const ACTIONS = ProjectsModuleDef.useCases.flatMap(({ name, policy }) => {
  // `canAccept` — три правила подряд, имени у него нет; пока принимающий не
  // назван, отвечает первое — право организатора. Названный — `acceptor.test`.
  const rule =
    policy === AcceptStageUcDef.policy
      ? 'canOrganize'
      : 'name' in policy
        ? policy.name
        : '';
  // Вложенную без принимающего принимает руководитель внешней, а не
  // организатор: `nested-goals.test`.
  if (name === 'acceptGoal' || name === 'returnGoal') return [];
  return rule in DENIED ? [{ uc: String(name), rule }] : [];
});

let stand: TaskUcStand;
beforeEach(() => {
  stand = new TaskUcStand();
  // Поставила Вера, делает Олег: целью её не сделать ни автору, ни ему.
  stand.seedTask();
  stand.participants({});
  // Олег здесь посторонний: и вложенные ведёт Вера.
  stand.seedGoals({ managerId: VERA });
  stand.team();
});

const act = (uc: string, by: string) => {
  const [reached, input] = INPUTS[uc] ?? ['next', {}];
  stand.seed(reached);
  return createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    TEST_TRACE,
  );
};

describe('действия организатора над проектами', () => {
  it('все действия, кроме передачи — там нужны оба полиса — и правки своих слов', () => {
    const names = ACTIONS.map(({ uc }) => uc);
    expect(names.sort()).toEqual(Object.keys(INPUTS).sort());
    const others = ProjectsModuleDef.useCases
      .filter(({ type, name }) => type === 'command' && !(name in INPUTS))
      .map(({ name }) => String(name));
    expect(others).toEqual([
      ...['changePolisKind', 'transferProject'],
      'correctWords',
      // У задачи право своё: `task/uc`.
      ...['createTask', 'moveTask', 'changeTask', 'assignTask', 'takeTask'],
      ...['completeTask', 'sayTaskWords', 'eraseTaskWords'],
      ...['declineTask', 'cancelTask'],
      // А эти зовёт само приложение, без человека.
      ...['openAppTask', 'closeAppTask', 'syncAppTasks'],
      'importGoal',
      ...['acceptGoal', 'returnGoal'],
    ]);
  });

  it.each(ACTIONS)(
    '$uc: организатор, не руководитель, — можно, автор — он',
    async ({ uc }) => {
      expectOk(await act(uc, MARAT));
      expect(stand.recorded().at(-1)?.by).toBe(MARAT);
    },
  );

  it.each(ACTIONS)(
    '$uc: член компании — отказ говорит, кто может',
    async ({ uc, rule }) => {
      const { payload } = expectErr(await act(uc, OLEG), 'ACCESS_DENIED');
      expect(payload).toEqual({ rule, denyMessage: DENIED[rule] ?? '' });
      stand.expectNothingWritten();
    },
  );
});
