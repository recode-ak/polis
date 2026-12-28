import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  ImportGoalUcDef,
  ProjectAr,
  type ProjectsModuleDef,
  TaskAr,
} from '@polis/domain/projects';
import { dayOf, type Happened } from '@polis/kernel';
import {
  type Caller,
  type DomainError,
  type Identified,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { inOneWrite } from '../../task/task.repo';
import { checkGoalAlone } from '../goal-alone';
import { type ProjectAccess, senderOf } from '../project-access';

// Временно, 270: операция уйдёт, когда школа скажет, что перенос сошёлся.

type Input = ParsedInputOf<typeof ImportGoalUcDef>;
type Loaded = Pick<ProjectAccess, 'company' | 'sender'>;
type Fetched = {
  readonly projectId: string;
  readonly same: ProjectAr | undefined;
  readonly recorded: boolean;
  /** Цель уже здесь: правила не спрашивают, ничего не пишут. */
  readonly isRepeat: boolean;
  /** Уроки уже записаны: прошлый перенос оборвался перед целью. */
  readonly hasLessons: boolean;
  readonly days: readonly string[];
  readonly today: string;
  readonly name: string;
  readonly others: readonly ProjectAr[];
  readonly isOver: boolean;
  /** Нет — цель закрыта: в полисе ли тот, кто вёл, не важно. */
  readonly managerId?: string;
};

const past = (day: string): Happened => ({ day, imported: true });

/** Отказать здесь нечему: цель и урок заведены только что. */
function must<T>(res: Result<T, DomainError>): T {
  if (res.ok) return res.value;
  // biome-ignore lint/plugin: ERR-01 — ошибка кода, а не отказ
  throw new Error(`Перенос цели: ${res.error.code}`);
}

/** Прошлые уроки: каждый открыт и тут же закрыт, дни — свои. */
function lessonsOf(input: Input, app: string, at: Timestamp): TaskAr[] {
  const { projectId, polisId, name, personId, kind, lessons } = input;
  const place = { polisId, goal: { projectId, name }, personIds: [personId] };
  return lessons.map(({ key, text, from, to, outcome }) => {
    const about = { uuid: crypto.randomUUID(), kind, key, text, refs: {} };
    const said = { ...about, ...place, happened: past(from) };
    const task = must(TaskAr.createByApp(said, app, at));
    must(task.close(outcome, at, past(to)));
    return task;
  });
}

/** Прошлая цель: заведена и, если сказано чем, закрыта. */
function goalOf(input: Input, app: string, at: Timestamp): ProjectAr {
  const { projectId: uuid, polisId, name, result, managerId } = input;
  const { day, closed } = input;
  const about = { uuid, polisId, name, result, managerId };
  const by = { app };
  const goal = must(
    ProjectAr.create({ ...about, happened: past(day) }, by, at),
  );
  if (closed?.outcome === 'completed') {
    must(goal.complete(by, at, closed.words, past(closed.day)));
  }
  if (closed?.outcome === 'stopped') {
    must(goal.stop(closed.reason, by, at, past(closed.day)));
  }
  return goal;
}

export class ImportGoalUc extends UseCaseFromDef<
  typeof ImportGoalUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ImportGoalUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — какое приложение ведёт полис, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const sender = senderOf(polis.value, trace);
    return ok({ company: new Company(polis.value), sender });
  }

  /** Человек за вызовом ничего не добавляет: переносит само приложение. */
  protected override checkPolicy({ sender }: Loaded) {
    return checkGoalAlone({ sender, ownPolisId: undefined });
  }

  protected override async fetch(input: Input) {
    const { projectId, polisId, name, day, lessons, closed } = input;
    const { projectRepo, taskRepo, records } = this.resolve;
    const same = await projectRepo.findById(projectId);
    const isRepeat = same?.polisId === polisId;
    const recorded = (await records.of(projectId)).length > 0;
    const tasks = same ? [] : await taskRepo.findByPolis(polisId);
    const lesson = tasks.find(({ goalId }) => goalId === projectId);
    // Прошлый вызов записал цель или уроки, а их историю — нет: повтор её не
    // восстановит, и это сбой, а не «уже есть». Историю уроков пишут разом —
    // хватит первого.
    const isLost = lesson
      ? (await records.of(lesson.uuid)).length === 0
      : isRepeat && !recorded;
    if (isLost) {
      // biome-ignore lint/plugin: ERR-01 — сбой данных, а не отказ: истории нет, повтор её не вернёт
      throw new Error(`Перенос цели ${projectId}: записана без истории`);
    }
    const all = [day, ...lessons.flatMap(({ from, to }) => [from, to])];
    return ok({
      ...{ projectId, same, isRepeat, recorded, name },
      hasLessons: lesson !== undefined,
      days: closed ? [...all, closed.day] : all,
      today: dayOf({ at: this.now() }),
      others: await projectRepo.findByPolis(polisId),
      isOver: closed !== undefined,
      ...(!closed && { managerId: input.managerId }),
    });
  }

  /** Повтор узнаётся раньше правил: своё же имя ответило бы «занято». */
  protected override checkRules(loaded: Loaded & Fetched) {
    return loaded.isRepeat ? ok() : super.checkRules(loaded);
  }

  /**
   * Уроки — одной записью, затем цель, затем события. Наоборот нельзя: цель без
   * уроков ответила бы «уже есть».
   */
  protected async execute(
    input: Input,
    { sender: { app = '' }, isRepeat, hasLessons }: Loaded & Fetched,
    uow: UnitOfWork,
  ) {
    const { projectId } = input;
    if (isRepeat) return ok({ projectId, imported: false });
    const now = this.now();
    const lessons = hasLessons ? [] : lessonsOf(input, app, now);
    const { taskRepo, projectRepo } = this.resolve;
    const repo = inOneWrite(taskRepo, lessons);
    for (const lesson of lessons) uow.register(lesson, repo);
    uow.register(goalOf(input, app, now), projectRepo);
    return ok({ projectId, imported: true });
  }
}
