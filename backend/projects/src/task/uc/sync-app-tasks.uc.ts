import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  Company,
  type ProjectAr,
  ProjectErrors,
  ProjectRules,
  type ProjectsModuleDef,
  SyncAppTasksUcDef,
  type TaskAr,
  TaskRules,
} from '@polis/domain/projects';
import { type Caller, err, type Identified, type OutputOf, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { checkNamed, checkOwner, sayAppTask } from '../app-task';
import { goalsOf, type TaskGoals } from '../task-view';
import { CloseAppTaskUc } from './close-app-task.uc';
import { OpenAppTaskUc } from './open-app-task.uc';

type Input = ParsedInputOf<typeof SyncAppTasksUcDef>;
type Item = Input['items'][number];
type Loaded = { readonly app: string | undefined };
type Places = {
  readonly app: string;
  /** Названные полисы; нет — такого полиса нет. */
  readonly polises: ReadonlyMap<string, OutputOf<typeof GetPolisUcDef>>;
  /** Названные цели; нет — такой нет. */
  readonly goals: ReadonlyMap<string, ProjectAr>;
};
type Fetched = Places & {
  /** Свои открытые этого вида. */
  readonly own: readonly TaskAr[];
  /** Где они лежат сейчас. */
  readonly ownGoals: TaskGoals;
};

/** Те же проверки и в том же порядке, что у `openAppTask`. */
function checkPlace(
  { polisId, goalId }: Item,
  { app, polises, goals }: Places,
) {
  const polis = polises.get(polisId);
  if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
  const owner = checkOwner({ ownerApp: polis.ownerApp, app });
  if (!owner.ok) return owner;
  const goal = goalId ? goals.get(goalId) : undefined;
  if (goalId && !goal) {
    return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
  }
  const { polisOpen } = ProjectRules.rules;
  const { goalNotProject, goalIsHere, goalOpen } = TaskRules.rules;
  const checks = [
    () => polisOpen.check({ company: new Company(polis) }),
    () => goalNotProject.check({ goal }),
    () => goalIsHere.check({ goal, polisId }),
    () => goalOpen.check({ goal }),
  ];
  for (const check of checks) {
    const res = check();
    if (!res.ok) return res;
  }
  return ok({ goal: goal && { projectId: goal.uuid, name: goal.name } });
}

export class SyncAppTasksUc extends UseCaseFromDef<
  typeof SyncAppTasksUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  private readonly open: OpenAppTaskUc;
  private readonly close: CloseAppTaskUc;

  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SyncAppTasksUcDef, deps, module);
    this.open = new OpenAppTaskUc(deps, module);
    this.close = new CloseAppTaskUc(deps, module);
  }

  protected async load(
    _input: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return ok({ app: trace.channel?.name });
  }

  protected override checkPolicy({ app }: Loaded) {
    return checkNamed(app);
  }

  protected override async fetch(
    { kind, items }: Input,
    { app = '' }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { projectRepo, taskRepo } = this.resolve;
    const polises = new Map<string, OutputOf<typeof GetPolisUcDef>>();
    for (const polisId of new Set(items.map(({ polisId }) => polisId))) {
      const res = await this.call(GetPolisUcDef, { polisId }, caller, trace);
      if (res.ok) {
        polises.set(polisId, res.value);
        continue;
      }
      // Полиса нет — негодна строка; сосед не ответил — вся сверка.
      const { error } = res;
      if (error.code !== 'POLIS_NOT_FOUND') return err(error);
    }
    const goals = new Map<string, ProjectAr>();
    for (const goalId of new Set(items.flatMap(({ goalId }) => goalId ?? []))) {
      const goal = await projectRepo.findById(goalId);
      if (goal) goals.set(goalId, goal);
    }
    const own = await taskRepo.findOpenByApp(app, kind);
    const ownGoals = await goalsOf(projectRepo, own);
    return ok({ app, polises, goals, own, ownGoals });
  }

  /**
   * Каждую перемену записывает своя операция — вместе с её событием: обрыв
   * посередине оставит без истории не больше одной задачи, а повтор доведёт
   * остальное. Своих записей у сверки нет.
   */
  protected async execute(
    { kind, items, quiet }: Input,
    { own, ownGoals, ...places }: Loaded & Fetched,
    _uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const now = this.now();
    const byKey = new Map(own.map((task) => [task.app?.key, task]));
    const refused: { key: string; code: string }[] = [];
    let opened = 0;
    for (const item of items) {
      const { goalId: _, ...said } = item;
      const place = checkPlace(item, places);
      if (!place.ok) {
        refused.push({ key: item.key, code: place.error.code });
        continue;
      }
      const current = byKey.get(item.key);
      const wasGoal = ownGoals.get(current?.goalId ?? '') ?? null;
      const { goal } = place.value;
      const task = { kind, ...said, goal };
      const res = sayAppTask(task, { current, wasGoal }, places.app, now);
      if (!res.ok) return res;
      if (!res.value.changed) continue;
      const open = { kind, ...item, quiet };
      const written = await this.open.handle(open, caller, trace);
      if (written.ok) {
        if (!current) opened += 1;
        continue;
      }
      // Место меняли, пока сверка шла: негодна строка, а не вся сверка.
      const { error } = written;
      switch (error.code) {
        case 'ACCESS_DENIED':
        case 'POLIS_NOT_FOUND':
        case 'POLIS_CLOSED':
        case 'PROJECT_NOT_FOUND':
        case 'PROJECT_HAS_OWN_POLIS':
        case 'PROJECT_CLOSED':
        case 'TASK_GOAL_ELSEWHERE':
          refused.push({ key: item.key, code: error.code });
          break;
        default:
          return err(error);
      }
    }
    const named = new Set(items.map(({ key }) => key));
    let closed = 0;
    for (const { app } of own) {
      if (!app || named.has(app.key)) continue;
      const over = { kind, key: app.key, outcome: 'cancelled' } as const;
      const res = await this.close.handle(over, caller, trace);
      if (!res.ok) return res;
      if (res.value.closed) closed += 1;
    }
    return ok({ opened, closed, refused });
  }
}
