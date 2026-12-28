/**
 * Стадии одного проекта — вложенными целями: каждая запись о стадии повторяется
 * действием `ProjectAr` с прежними автором и мигом, поэтому состояние и события
 * сходятся сами. Файлов не касается. Разовое: удалить вместе со скриптом
 * `scripts/move-stages.ts`.
 */
import { GoalTree, ProjectAr, ProjectArDef } from '@polis/domain/projects';
import { RecordFields } from '@polis/kernel';
import type { DomainError, EventsOf, Result, StateOf } from 'dmg-core';
import * as v from 'valibot';

export type Project = StateOf<typeof ProjectArDef>;
type Stage = Project['stages'][number];
type ProjectEvent = EventsOf<typeof ProjectArDef>;

/** Отказ: переносить нельзя, и вот почему. */
export class Refusal extends Error {}

/** Строка `events.json`: общие поля; остальное — у каждого вида своё. */
export const Rows = v.array(
  v.looseObject({
    ...{ uuid: v.string(), objectId: v.string(), event: v.string() },
    ...RecordFields,
  }),
);
export type Row = v.InferOutput<typeof Rows>[number];

/** Стадия и цель, которой она стала. */
export type MovedStage = {
  readonly stage: number;
  readonly goal: ProjectAr;
};
/** Событие вложенной и прежняя строка, которую оно повторяет. */
export type Repeated = {
  readonly eventId: string;
  readonly goalId: string;
  readonly event: ProjectEvent;
};
export type Replayed = {
  readonly project: Project;
  readonly stages: readonly MovedStage[];
  readonly events: readonly Repeated[];
};

/** Дела, какими они лежат в файле. */
export const projectsOf = (rows: readonly unknown[]): Project[] =>
  v.parse(v.array(ProjectArDef.state), rows);

/** Кто примет вложенную, когда дела станут такими. */
export const acceptorOf = (all: readonly Project[], goal: ProjectAr) =>
  new GoalTree(all.map(ProjectAr.restore)).acceptorOf(goal);

/** Назначали ли проекту другого руководителя. */
export const hadOtherManager = (rows: readonly Row[], projectId: string) =>
  rows.some(
    ({ objectId, event }) =>
      objectId === projectId &&
      event === ProjectArDef.events.managerAssigned.name,
  );

/** Id вычислим: на копии и на живых он один. */
export const goalIdOf = (projectId: string, stage: number): string =>
  Bun.randomUUIDv5(`stage:${stage}`, projectId);
/** Одна прежняя запись — одна новая, и id её тоже вычислим. */
export const eventIdOf = (uuid: string): string =>
  Bun.randomUUIDv5('nested', uuid);

const kindOf = (row: Row): string => row.event.split('.').at(-1) ?? '';

/** Чего на живых нет, того не строим: такой проект не переносится. */
function unsupported(project: Project, all: readonly Project[]) {
  const { uuid, stages, dropped, ownPolisId, state } = project;
  if (dropped.length > 0) return 'есть убранные или разделённые стадии';
  if (stages.length === 0) return 'стадий нет';
  if (ownPolisId) return 'у проекта свой полис';
  if (state !== 'open') return 'проект закрыт';
  if (all.some(({ nested }) => nested?.goalId === uuid)) {
    return 'вложенные у проекта уже есть';
  }
  const ids = new Set(stages.map(({ stage }) => goalIdOf(uuid, stage)));
  const taken = all.find((one) => ids.has(one.uuid));
  return taken && `вложенная ${taken.uuid} уже есть`;
}

/** Повторяет записи проекта по порядку; первая неповторимая — отказ. */
export function replay(
  project: Project,
  rows: readonly Row[],
  all: readonly Project[],
): Replayed {
  const reason = unsupported(project, all);
  if (reason) throw new Refusal(reason);
  const replaying = new Replaying(project);
  for (const row of rows) {
    try {
      replaying.repeat(row);
    } catch (error) {
      const said = error instanceof Error ? error.message : String(error);
      throw new Refusal(`запись ${row.no}, ${kindOf(row)}: ${said}`);
    }
  }
  const { events } = replaying;
  const stages = project.stages.map(({ stage }) => {
    const goal = replaying.goals.get(stage);
    if (!goal) throw new Refusal(`стадия ${stage}: нет записи о заведении`);
    return { stage, goal };
  });
  return { project, stages, events };
}

/** Кто и как решил, какими их назвала сама запись, а не нынешние. */
function decision(
  said: { customer?: string; saidBy?: string; byAcceptor?: boolean },
  by: string,
  basis: 'customer' | 'own' | undefined,
) {
  const { customer, saidBy, byAcceptor } = said;
  const deciders = { customer, acceptorId: byAcceptor ? by : undefined };
  return { words: { basis, saidBy }, deciders };
}

class Replaying {
  readonly goals = new Map<number, ProjectAr>();
  readonly events: Repeated[] = [];
  /** Имя проекта на день записи. */
  private name = '';
  /** Номер записи проекта — стадия и номер той же записи у вложенной. */
  private readonly places = new Map<number, { stage: number; no: number }>();

  constructor(private readonly project: Project) {}

  repeat(row: Row): void {
    const { created, changed, wordsCorrected } = ProjectArDef.events;
    if (row.event === created.name || row.event === changed.name) {
      if (typeof row.name === 'string') this.name = row.name;
      return;
    }
    if (row.event === wordsCorrected.name) {
      this.correct(row);
      return;
    }
    if (row.stage === undefined) return;
    const stage = v.parse(v.number(), row.stage);
    if (row.event === ProjectArDef.events.stageAdded.name) {
      this.add(stage, row);
    } else {
      done(this.step(this.goalOf(stage), stage, row));
    }
    this.keep(stage, row);
  }

  private add(stage: number, row: Row): void {
    const { polisId, uuid, managerId } = this.project;
    const said = v.parse(ProjectArDef.events.stageAdded.payload, row);
    const { name, result, check, due, before, splitFrom } = said;
    if (splitFrom !== undefined) throw new Error('часть разделённой');
    // Без руководителя — проект со своим полисом, он отсеян раньше.
    if (!managerId) throw new Error('руководителя нет');
    const next = before === undefined ? undefined : this.goalOf(before);
    const at = this.project.stages.findIndex((one) => one.stage === stage);
    const inside = {
      goal: { projectId: uuid, name: this.name },
      ...{ order: at + 1, check },
      ...(next && { before: { projectId: next.uuid, name: next.name } }),
    };
    const made = { polisId, name, result, managerId, due, inside };
    const input = { uuid: goalIdOf(uuid, stage), ...made };
    const goal = done(ProjectAr.create(input, authorOf(row), row.at));
    this.goals.set(stage, goal);
  }

  private step(
    goal: ProjectAr,
    stage: number,
    row: Row,
  ): Result<unknown, DomainError> {
    const { events } = ProjectArDef;
    const [by, at] = [authorOf(row), row.at];
    switch (row.event) {
      case events.stageChanged.name: {
        // `check` правка дела узнаёт в фазе 2; до неё сверка записи откажет.
        const said = v.parse(events.stageChanged.payload, row);
        const { name, result, check, reason } = said;
        const news = { name, result, check, reason };
        return goal.changeDetails(news, by, at);
      }
      case events.stageDueMoved.name: {
        const { due, reason } = v.parse(events.stageDueMoved.payload, row);
        return goal.changeDetails({ due, reason }, by, at);
      }
      case events.stageStarted.name:
        return goal.startGoal(by, at);
      case events.stageSubmitted.name: {
        const { ready, where } = v.parse(events.stageSubmitted.payload, row);
        return goal.submitGoal({ ready, where }, by, at);
      }
      case events.stageReturned.name: {
        const said = v.parse(events.stageReturned.payload, row);
        // В записи основания нет: у последнего возврата оно в стадии, у прежних
        // — видно лишь по названному заказчику.
        const last = this.stateOf(stage)?.returned;
        const known = last?.record === row.no ? last.basis : undefined;
        const basis = known ?? (said.customer ? 'customer' : undefined);
        const { words, deciders } = decision(said, by, basis);
        const input = { words: said.words, ...words };
        return goal.returnGoal(input, deciders, by, at);
      }
      case events.stageAccepted.name: {
        const said = v.parse(events.stageAccepted.payload, row);
        const basis = this.stateOf(stage)?.acceptance?.basis;
        if (!basis) throw new Error('стадия не принята');
        const { words, deciders } = decision(said, by, basis);
        const input = { ...words, words: said.words, basis };
        return goal.acceptGoal(input, deciders, by, at);
      }
      default:
        throw new Error('такую запись повторять не умею');
    }
  }

  /** Стадию исправление не называет: чьё оно, видно по номеру записи. */
  private correct(row: Row): void {
    const said = v.parse(ProjectArDef.events.wordsCorrected.payload, row);
    const place = this.places.get(said.record);
    if (!place) return;
    const { field, text, was } = said;
    const fix = { record: place.no, field, text, was: was.text };
    const goal = this.goalOf(place.stage);
    done(goal.correctWords(fix, authorOf(row), row.at));
    this.keep(place.stage, row);
  }

  /** Событие — то же, что записано: иначе потеряли бы молча. */
  private keep(stage: number, row: Row): void {
    const goal = this.goalOf(stage);
    const [event, extra] = goal.pullEvents();
    if (!event || extra) throw new Error('событий не одно');
    const { payload } = event;
    if (!('no' in payload)) throw new Error('это весть, а не запись');
    const now: Record<string, unknown> = {
      ...payload,
      ...('acceptance' in payload ? payload.acceptance : undefined),
    };
    const { uuid, objectId: _, event: __, no, ...said } = row;
    const own = ['stage', 'before', 'record'];
    for (const [field, value] of Object.entries(said)) {
      if (own.includes(field) || Bun.deepEquals(now[field], value)) continue;
      throw new Error(`поле ${field} не повторилось`);
    }
    this.places.set(no, { stage, no: payload.no });
    this.events.push({ eventId: eventIdOf(uuid), goalId: goal.uuid, event });
  }

  private stateOf(stage: number): Stage | undefined {
    return this.project.stages.find((one) => one.stage === stage);
  }

  private goalOf(stage: number): ProjectAr {
    const goal = this.goals.get(stage);
    if (!goal) throw new Error(`стадия ${stage}: нет записи о заведении`);
    return goal;
  }
}

function authorOf({ by }: Row): string {
  if (by === undefined) throw new Error('записал не человек');
  return by;
}

/** Действие агрегата прошло; отказ — с его кодом. */
function done<T>(res: Result<T, DomainError>): T {
  if (!res.ok) throw new Error(res.error.code);
  return res.value;
}

/** Без номера записи: у вложенной он свой. */
const unnumbered = <S extends { readonly record: number }>(
  said: S | undefined,
) => {
  if (!said) return undefined;
  const { record: _, ...rest } = said;
  return rest;
};

/**
 * Чем вложенная отличается от стадии; ничем — `undefined`. Стадию посчитал
 * прежний код, вложенную — повтор: сверка независимая.
 */
export function differs(
  project: Project,
  no: number,
  goal: Project | undefined,
): string | undefined {
  const at = project.stages.findIndex(({ stage }) => stage === no);
  const stage = project.stages[at];
  if (!stage || !goal?.nested) return 'нет вложенной';
  const { nested, closed } = goal;
  const { state, submission, acceptance, returned } = stage;
  // Возврат сдачу у стадии стирал, у вложенной последняя остаётся видна.
  const wasErased = !submission && returned !== undefined;
  const accepted = nested.acceptance &&
    closed && {
      ...{ by: closed.by, at: closed.at, words: closed.words },
      ...nested.acceptance,
    };
  const pairs: Record<string, [unknown, unknown]> = {
    проект: [project.uuid, nested.goalId],
    полис: [project.polisId, goal.polisId],
    руководитель: [project.managerId, goal.managerId],
    место: [at + 1, nested.order],
    имя: [stage.name, goal.name],
    результат: [stage.result, goal.result],
    'как проверить': [stage.check, nested.check],
    срок: [stage.due, goal.due],
    'первый срок': [stage.firstDue, goal.firstDue],
    состояние: [
      state,
      goal.state === 'completed' && nested.acceptance
        ? 'accepted'
        : goal.state === 'open' && nested.step,
    ],
    начало: [stage.started, nested.started],
    возврат: [unnumbered(returned), unnumbered(nested.returned)],
    приёмка: [unnumbered(acceptance), accepted],
    сдача: [
      unnumbered(submission),
      wasErased ? undefined : unnumbered(nested.submission),
    ],
  };
  const wrong = Object.entries(pairs).filter(
    ([, [was, now]]) => !Bun.deepEquals(was, now),
  );
  return wrong.length > 0
    ? `не сошлось: ${wrong.map(([what]) => what).join(', ')}`
    : undefined;
}
