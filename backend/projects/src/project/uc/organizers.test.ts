import { beforeEach, describe, expect, it } from 'bun:test';
import {
  CompleteProjectUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects';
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
  TEAM,
  VERA,
} from './project-uc.fixture';

// Организатор компании ведёт её проекты наравне с руководителем. Что делает
// каждое действие — в его тесте, здесь — кто вправе.

const reason = 'Договорились';

/** Чем зовут каждое действие; проект ведёт Вера. */
const INPUTS: Readonly<Record<string, object>> = {
  createProject: {
    polisId: POLIS,
    name: 'Сайт',
    result: 'Работает',
    managerId: VERA,
  },
  moveProject: { projectId: PROJECT, current: true },
  turnIntoGoal: { taskId: TASK, result: 'Работает', managerId: VERA },
  giveOwnPolis: { projectId: PROJECT, ownPolisId: TEAM, reason },
  assignManager: { projectId: PROJECT, managerId: OLEG, reason },
  assignAcceptor: { projectId: PROJECT, acceptorId: MARAT, reason },
  completeProject: { projectId: PROJECT, words: 'Сдано' },
  stopProject: { projectId: PROJECT, reason },
  cancelProject: { projectId: PROJECT, reason },
  changeProject: { projectId: PROJECT, name: 'Полис', reason },
  addGoal: { goalId: OUTER, name: 'Корзина', result: 'Работает' },
  startGoal: { projectId: GOALS.next },
  submitGoal: { projectId: GOALS.started, ready: 'Макет', where: 'figma' },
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
    policy === CompleteProjectUcDef.policy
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
  const input = INPUTS[uc] ?? {};
  stand.seed();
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
