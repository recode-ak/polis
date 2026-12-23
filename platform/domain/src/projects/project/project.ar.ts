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
  ChangeStage,
  CorrectWords,
  CreateProject,
  MoveStageDue,
  ProjectDetails,
  ProjectHistoryRecord,
  ProjectStage,
  RemoveStage,
  ReturnStage,
  SplitStage,
  SubmitStage,
} from './project.ar.types';
import { ProjectErrors } from './project.errors';
import { ProjectEvents } from './project.events';
import {
  type ProjectRecordVo,
  ProjectState,
  type StageState,
} from './project.state';
import { ProjectHistory } from './project-history';
import { ProjectPlan } from './project-plan';
import { ProjectTexts } from './project-texts';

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

/** Перемена плана невозможна или ничего не меняет. */
type ChangeError = MoveError | ErrorOf<typeof ProjectErrors.NOTHING_CHANGED>;

/** Пока стадия не сдана, её меняют, делят и убирают. */
const OPEN: readonly StageState[] = ['next', 'started'];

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

  hasRecord(no: number): boolean {
    return this.state.records.some((record) => record.no === no);
  }

  isRecordedBy(no: number, personId: string): boolean {
    return this.state.records.some(
      (record) => record.no === no && record.by === personId,
    );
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
    return ok(this.add(input, by, at));
  }

  /** Новый текст стадии; в запись идёт только то, что изменилось. */
  changeStage(
    { stage, name, result, check, reason }: ChangeStage,
    by: string,
    at: Timestamp,
  ): Result<void, ChangeError> {
    const open = this.expectStage(stage, OPEN);
    if (!open.ok) return open;
    const now = open.value;
    const changed = {
      name: name === now.name ? undefined : name,
      result: result === now.result ? undefined : result,
      check: check === now.check ? undefined : check,
    };
    if (Object.values(changed).every((text) => text === undefined)) {
      return ProjectErrors.NOTHING_CHANGED.err();
    }
    return this.append(
      { kind: 'stageChanged', by, stage, ...changed, reason },
      at,
    );
  }

  /** Назвать срок, перенести или снять (`null`). */
  moveStageDue(
    { stage, due, reason }: MoveStageDue,
    by: string,
    at: Timestamp,
  ): Result<void, ChangeError> {
    const open = this.expectStage(stage, OPEN);
    if (!open.ok) return open;
    if ((open.value.due ?? null) === due) {
      return ProjectErrors.NOTHING_CHANGED.err();
    }
    return this.append({ kind: 'stageDueMoved', by, stage, due, reason }, at);
  }

  /**
   * Прежняя уходит из плана, части встают на её место — перед той, что шла
   * следом. Возвращает номера частей.
   */
  splitStage(
    { stage, parts, reason }: SplitStage,
    by: string,
    at: Timestamp,
  ): Result<number[], MoveError> {
    const open = this.expectStage(stage, OPEN);
    if (!open.ok) return open;
    const { due } = open.value;
    const before = this.plan().nextTo(stage);
    this.append({ kind: 'stageSplit', by, stage, reason }, at);
    return ok(
      parts.map((part) =>
        this.add({ ...part, due, before, splitFrom: stage }, by, at),
      ),
    );
  }

  /** Стадия уходит из плана, но не из истории. */
  removeStage(
    { stage, reason }: RemoveStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const open = this.expectStage(stage, OPEN);
    if (!open.ok) return open;
    return this.append({ kind: 'stageRemoved', by, stage, reason }, at);
  }

  /** Стадию взяли в работу; идти могут несколько сразу. */
  startStage(
    stage: number,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const ready = this.expectStage(stage, ['next']);
    if (!ready.ok) return ready;
    return this.append({ kind: 'stageStarted', by, stage }, at);
  }

  /** Стадия готова, по мнению того, кто сдаёт: ждёт приёмки. */
  submitStage(
    input: SubmitStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const started = this.expectStage(input.stage, ['started']);
    if (!started.ok) return started;
    return this.append({ kind: 'stageSubmitted', by, ...input }, at);
  }

  /** Принята насовсем; заказчика этого дня запоминает запись. */
  acceptStage(
    { stage, words }: AcceptStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const submitted = this.expectStage(stage, ['submitted']);
    if (!submitted.ok) return submitted;
    const { customer } = this.state.records[0];
    return this.append(
      { kind: 'stageAccepted', by, stage, words, customer },
      at,
      ProjectEvents.stageAccepted.make({ projectId: this.uuid, stage }),
    );
  }

  /** Сдача не годится: стадия снова идёт. */
  returnStage(
    { stage, words }: ReturnStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError> {
    const submitted = this.expectStage(stage, ['submitted']);
    if (!submitted.ok) return submitted;
    return this.append({ kind: 'stageReturned', by, stage, words }, at);
  }

  /**
   * Новая редакция слов — своей записью: исходная не меняется. Что исправляет
   * автор, решает право `canCorrect`.
   */
  correctWords(
    { record, field, text }: CorrectWords,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ErrorOf<
      | typeof ProjectErrors.RECORD_NOT_FOUND
      | typeof ProjectErrors.WORDS_ABSENT
      | typeof ProjectErrors.NOTHING_CHANGED
    >
  > {
    if (!this.hasRecord(record)) {
      return ProjectErrors.RECORD_NOT_FOUND.err({ record });
    }
    const words = new ProjectTexts(this.state.records).find(record, field);
    if (!words) return ProjectErrors.WORDS_ABSENT.err({ record, field });
    if (words.text === text) return ProjectErrors.NOTHING_CHANGED.err();
    return this.append({ kind: 'wordsCorrected', by, record, field, text }, at);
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
      dropped: plan.dropped(),
    };
  }

  /** Записи с мига `since`, включая его; не назван — вся история. */
  history(since?: Timestamp): readonly ProjectHistoryRecord[] {
    return new ProjectHistory(this.state.records).list(since);
  }

  /** Все, кого называют проект и его история; повторы возможны. */
  peopleIds(): readonly string[] {
    const { records } = this.state;
    return [records[0].managerId, ...records.map(({ by }) => by)];
  }

  /** Стадия плана, если она в одном из состояний, где действие возможно. */
  private expectStage(
    no: number,
    states: readonly StageState[],
  ): Result<ProjectStage, MoveError> {
    const found = this.plan().stage(no);
    if (!found) return ProjectErrors.STAGE_NOT_FOUND.err({ stage: no });
    return states.includes(found.state)
      ? ok(found)
      : ProjectErrors.STAGE_WRONG_STATE.err({ stage: no, state: found.state });
  }

  /**
   * Запись о новой стадии; возвращает её номер. Считаются записи, а не
   * стадии плана: номер ушедшей не достаётся другой.
   */
  private add(
    input: AddStage & { readonly splitFrom?: number },
    by: string,
    at: Timestamp,
  ): number {
    const added = this.state.records.filter((r) => r.kind === 'stageAdded');
    const stage = added.length + 1;
    this.append({ kind: 'stageAdded', by, stage, ...input }, at);
    return stage;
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
