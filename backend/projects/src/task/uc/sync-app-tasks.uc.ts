import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  Company,
  OpenAppTaskUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
  SyncAppTasksUcDef,
  type TaskAr,
} from '@polis/domain/projects';
import { type Caller, err, type Identified, type OutputOf, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { inOneWrite } from '../../one-write';
import type { ProjectsDeps } from '../../projects.module';
import { checkNamed, checkOwner, sayAppTask } from '../app-task';
import { goalsOf, type TaskGoals } from '../task-view';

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

/** Правила места — `openAppTask`, прямо из его Def, и в том же порядке. */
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
  const place = { company: new Company(polis), goal, polisId };
  for (const rule of OpenAppTaskUcDef.rules) {
    const res = rule.check(place);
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
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(SyncAppTasksUcDef, deps, module);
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
    const goals = new Map<string, ProjectAr>();
    for (const goalId of new Set(items.flatMap(({ goalId }) => goalId ?? []))) {
      const goal = await projectRepo.findById(goalId);
      if (goal) goals.set(goalId, goal);
    }
    const own = await taskRepo.findOpenByApp(app, kind);
    const ownGoals = await goalsOf(projectRepo, own);
    // Полисы — последними: закроют, пока читали своё, — строка это узнает.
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
    return ok({ app, polises, goals, own, ownGoals });
  }

  /**
   * Перемены — одной записью файла задач, их события — одной партией следом.
   * Процесс убили между ними — без истории и вестей вся пачка (D-PL-34).
   */
  protected async execute(
    { kind, items, quiet }: Input,
    { own, ownGoals, ...places }: Loaded & Fetched,
    uow: UnitOfWork,
  ) {
    const now = this.now();
    const byKey = new Map(own.map((task) => [task.app?.key, task]));
    const refused: { key: string; code: string }[] = [];
    const changed: TaskAr[] = [];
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
      const task = { kind, ...said, goal, quiet };
      const res = sayAppTask(task, { current, wasGoal }, places.app, now);
      if (!res.ok) return res;
      if (!res.value.changed) continue;
      changed.push(res.value.changed);
      if (!current) opened += 1;
    }
    const named = new Set(items.map(({ key }) => key));
    const over = own.filter(({ app }) => app && !named.has(app.key));
    const closed = over.filter((task) => task.close('cancelled', now).ok);
    changed.push(...closed);
    const repo = inOneWrite(this.resolve.taskRepo, changed);
    for (const task of changed) uow.register(task, repo);
    return ok({ opened, closed: closed.length, refused });
  }
}
