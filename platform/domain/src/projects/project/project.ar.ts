import { ComparedName } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  type EventsOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type {
  AcceptStage,
  AddStage,
  CreateProject,
  ProjectDetails,
  SubmitStage,
} from './project.ar.types';
import { ProjectErrors } from './project.errors';
import { ProjectEvents } from './project.events';
import {
  type ProjectRecordVo,
  ProjectState,
  type StageState,
} from './project.state';
import { ProjectPlan } from './project-plan';

export const ProjectArDef = AggregateDef.define({
  name: 'project',
  label: 'Проект',
  description:
    'Дело компании: результат, кто ведёт, стадии и их приёмка. Всё следует из записей истории; записи только добавляются, ни проект, ни стадия не удаляются.',
  state: ProjectState,
  events: ProjectEvents,
  errors: ProjectErrors,
});

type ProjectEvent = EventsOf<typeof ProjectArDef>;

type Unnumbered<R> = R extends unknown ? Omit<R, 'no' | 'at'> : never;

/** Запись без номера и дня: их ставит агрегат. */
type NewRecord = Unnumbered<ProjectRecordVo>;

/** Ход не по порядку: стадии нет или она не в том состоянии. */
type MoveError = ErrorOf<
  typeof ProjectErrors.STAGE_NOT_FOUND | typeof ProjectErrors.STAGE_WRONG_STATE
>;

export class ProjectAr extends Aggregate<typeof ProjectArDef> {
  private constructor(state: ProjectState) {
    super(ProjectArDef, state);
  }

  static create(
    input: CreateProject,
    by: string,
    at: Timestamp,
  ): Result<ProjectAr, never> {
    const { uuid, polisId, ...content } = input;
    const state: ProjectState = {
      ...ProjectAr.newState(uuid, at),
      polisId,
      records: [{ kind: 'created', no: 1, at, by, ...content }],
    };
    return ok(new ProjectAr(state));
  }

  static restore(snapshot: ProjectState): ProjectAr {
    return new ProjectAr(snapshot);
  }

  get polisId(): string {
    return this.state.polisId;
  }

  isManagedBy(personId: string): boolean {
    return this.state.records[0].managerId === personId;
  }

  /** Называется ли проект так: регистр и лишние пробелы не в счёт. */
  hasHeldName(name: string): boolean {
    return new ComparedName(name).isSame(this.state.records[0].name);
  }

  /** Новая стадия плана; возвращает её номер: он дан раз и навсегда. */
  addStage(
    input: AddStage,
    by: string,
    at: Timestamp,
  ): Result<number, ErrorOf<typeof ProjectErrors.STAGE_NOT_FOUND>> {
    const { before } = input;
    if (before !== undefined && !this.plan().stage(before)) {
      return ProjectErrors.STAGE_NOT_FOUND.err({ stage: before });
    }
    const added = this.state.records.filter((r) => r.kind === 'stageAdded');
    const stage = added.length + 1;
    this.append({ kind: 'stageAdded', by, stage, ...input }, at);
    return ok(stage);
  }

  /** Стадию взяли в работу; идти могут несколько сразу. */
  startStage(
    stage: number,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const ready = this.expectStage(stage, 'next');
    if (!ready.ok) return ready;
    return this.append({ kind: 'stageStarted', by, stage }, at);
  }

  /** Стадия готова, по мнению того, кто сдаёт: ждёт приёмки. */
  submitStage(
    input: SubmitStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const started = this.expectStage(input.stage, 'started');
    if (!started.ok) return started;
    return this.append({ kind: 'stageSubmitted', by, ...input }, at);
  }

  /** Принята насовсем; заказчика этого дня запоминает запись. */
  acceptStage(
    { stage, words }: AcceptStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const submitted = this.expectStage(stage, 'submitted');
    if (!submitted.ok) return submitted;
    const { customer } = this.state.records[0];
    return this.append(
      { kind: 'stageAccepted', by, stage, words, customer },
      at,
      ProjectEvents.stageAccepted.make({ projectId: this.uuid, stage }),
    );
  }

  /** Проект сейчас: чем он занят и как идёт план. */
  details(): ProjectDetails {
    const { polisId, records } = this.state;
    const { name, result, at, customer, managerId, due } = records[0];
    const plan = this.plan();
    return {
      projectId: this.uuid,
      polisId,
      name,
      result,
      since: at,
      customer,
      managerId,
      due,
      progress: plan.progress(),
      lastMoveAt: plan.lastMoveAt(),
      lastAcceptedAt: plan.lastAcceptedAt(),
      stages: plan.stages(),
    };
  }

  /** Все, кого называет проект сейчас; повторы возможны. */
  peopleIds(): readonly string[] {
    const { managerId, stages } = this.details();
    const signed = stages.flatMap(({ submission, acceptance }) =>
      [submission, acceptance].flatMap((record) => record?.by ?? []),
    );
    return [managerId, ...signed];
  }

  /** Есть ли стадия и в том ли она состоянии, из которого идёт ход. */
  private expectStage(no: number, state: StageState): Result<void, MoveError> {
    const found = this.plan().stage(no);
    if (!found) return ProjectErrors.STAGE_NOT_FOUND.err({ stage: no });
    return found.state === state
      ? ok()
      : ProjectErrors.STAGE_WRONG_STATE.err({ stage: no, state: found.state });
  }

  /** Новая запись — следующим номером; `event` — если её ждут другие. */
  private append(
    record: NewRecord,
    at: Timestamp,
    event?: ProjectEvent,
  ): Result<void, never> {
    return this.change(at, (draft, emit) => {
      draft.records.push({ ...record, no: draft.records.length + 1, at });
      if (event) emit(event);
      return ok();
    });
  }

  private plan(): ProjectPlan {
    return new ProjectPlan(this.state.records);
  }
}
