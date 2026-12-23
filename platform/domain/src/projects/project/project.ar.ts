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
  AssignManager,
  ChangeProject,
  ChangeStage,
  CorrectWords,
  CreateProject,
  DisconnectRepo,
  MoveStageDue,
  ProjectDetails,
  ProjectHistoryRecord,
  ProjectNow,
  ProjectStage,
  ProjectSummary,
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
import { ProjectProfile } from './project-profile';
import { ProjectTexts } from './project-texts';
import type { RepoAddress } from './repo-address';

export const ProjectArDef = AggregateDef.define({
  name: 'project',
  label: 'Проект',
  description:
    'Дело компании: результат, кто ведёт, репозитории, стадии и их приёмка, чем закончено. Всё следует из записей истории; записи только добавляются, ни проект, ни стадия не удаляются.',
  state: ProjectState,
  events: ProjectEvents,
  errors: ProjectErrors,
});

type ProjectEvent = EventsOf<typeof ProjectArDef>;

type Unnumbered<R> = R extends unknown ? Omit<R, 'no' | 'at'> : never;

/** Запись без номера и дня: их ставит агрегат. */
type NewRecord = Unnumbered<ProjectRecordVo>;

/** Проект выполнен или остановлен: он больше не меняется. */
type ClosedError = ErrorOf<typeof ProjectErrors.CLOSED>;

/** Ход не по порядку: стадии нет или она не в том состоянии. */
type MoveError =
  | ClosedError
  | ErrorOf<
      | typeof ProjectErrors.STAGE_NOT_FOUND
      | typeof ProjectErrors.STAGE_WRONG_STATE
    >;

/** Действие ничего не меняет. */
type SameError = ErrorOf<typeof ProjectErrors.NOTHING_CHANGED>;

/** Перемена плана невозможна или ничего не меняет. */
type ChangeError = MoveError | SameError;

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

  /** Имя сейчас. */
  get name(): string {
    return this.profile().name;
  }

  /** Ведёт ли человек проект сейчас; прежний ведущий — уже нет. */
  isManagedBy(personId: string): boolean {
    return this.profile().managerId === personId;
  }

  /** Называется или назывался ли проект так: регистр и пробелы не в счёт. */
  hasHeldName(name: string): boolean {
    const wanted = new ComparedName(name);
    return this.state.records.some(
      (record) =>
        (record.kind === 'created' || record.kind === 'changed') &&
        record.name !== undefined &&
        wanted.isSame(record.name),
    );
  }

  /** Занят ли репозиторий этим проектом: у закрытого он свободен. */
  occupies(repo: RepoAddress): boolean {
    return this.profile().state === 'open' && this.isConnected(repo);
  }

  hasRecord(no: number): boolean {
    return this.state.records.some((record) => record.no === no);
  }

  isRecordedBy(no: number, personId: string): boolean {
    return this.state.records.some(
      (record) => record.no === no && record.by === personId,
    );
  }

  /** Новые имя, результат, заказчик и срок; в запись — только новое. */
  changeDetails(
    { name, result, customer, due, reason }: ChangeProject,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    const open = this.expectOpen();
    if (!open.ok) return open;
    const now = open.value;
    const changed = {
      name: name === now.name ? undefined : name,
      result: result === now.result ? undefined : result,
      customer: customer === (now.customer ?? null) ? undefined : customer,
      due: due === (now.due ?? null) ? undefined : due,
    };
    if (Object.values(changed).every((said) => said === undefined)) {
      return ProjectErrors.NOTHING_CHANGED.err();
    }
    return this.append({ kind: 'changed', by, ...changed, reason }, at);
  }

  /** Вести проект будет другой; член ли он компании, сверяет правило. */
  assignManager(
    { managerId, reason }: AssignManager,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    const open = this.expectOpen();
    if (!open.ok) return open;
    if (open.value.managerId === managerId) {
      return ProjectErrors.NOTHING_CHANGED.err();
    }
    return this.append({ kind: 'managerAssigned', by, managerId, reason }, at);
  }

  /** Свободен ли репозиторий у других проектов, сверяет правило. */
  connectRepo(
    repo: RepoAddress,
    by: string,
    at: Timestamp,
  ): Result<void, ClosedError | SameError> {
    const open = this.expectOpen();
    if (!open.ok) return open;
    if (this.isConnected(repo)) {
      return ProjectErrors.NOTHING_CHANGED.err();
    }
    return this.append({ kind: 'repoConnected', by, repo: repo.text }, at);
  }

  disconnectRepo(
    { repo, reason }: DisconnectRepo,
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ClosedError | ErrorOf<typeof ProjectErrors.REPO_NOT_CONNECTED>
  > {
    const open = this.expectOpen();
    if (!open.ok) return open;
    const { text } = repo;
    if (!this.isConnected(repo)) {
      return ProjectErrors.REPO_NOT_CONNECTED.err({ repo: text });
    }
    return this.append(
      { kind: 'repoDisconnected', by, repo: text, reason },
      at,
    );
  }

  /** Выполнен: в плане есть стадии, и приняты все. */
  complete(
    by: string,
    at: Timestamp,
  ): Result<
    void,
    ClosedError | ErrorOf<typeof ProjectErrors.STAGES_NOT_ACCEPTED>
  > {
    const open = this.expectOpen();
    if (!open.ok) return open;
    const { accepted, total } = this.plan().progress();
    if (total === 0 || accepted < total) {
      return ProjectErrors.STAGES_NOT_ACCEPTED.err({ accepted, total });
    }
    return this.append(
      { kind: 'completed', by },
      at,
      ProjectEvents.completed.make({ projectId: this.uuid }),
    );
  }

  /** Остановлен, сколько бы стадий ни приняли: принятое остаётся видно. */
  stop(reason: string, by: string, at: Timestamp): Result<void, ClosedError> {
    const open = this.expectOpen();
    if (!open.ok) return open;
    return this.append(
      { kind: 'stopped', by, reason },
      at,
      ProjectEvents.stopped.make({ projectId: this.uuid }),
    );
  }

  /** Новая стадия плана; возвращает её номер: он дан раз и навсегда. */
  addStage(
    input: AddStage,
    by: string,
    at: Timestamp,
  ): Result<
    number,
    ClosedError | ErrorOf<typeof ProjectErrors.STAGE_NOT_FOUND>
  > {
    const open = this.expectOpen();
    if (!open.ok) return open;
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

  /** Принята насовсем; со слов заказчика — запись помнит, кем он был. */
  acceptStage(
    { stage, words, basis }: AcceptStage,
    by: string,
    at: Timestamp,
  ): Result<void, MoveError | ErrorOf<typeof ProjectErrors.CUSTOMER_ABSENT>> {
    const submitted = this.expectStage(stage, ['submitted']);
    if (!submitted.ok) return submitted;
    const customer = basis === 'customer' ? this.profile().customer : undefined;
    if (basis === 'customer' && customer === undefined) {
      return ProjectErrors.CUSTOMER_ABSENT.err();
    }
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

  /** Проект строкой списка: счёт и сроки без самих стадий. */
  summary(): ProjectSummary {
    const { result, resultChangedAt, repos, ...now } = this.profile();
    const plan = this.plan();
    return {
      projectId: this.uuid,
      since: this.state.records[0].at,
      ...now,
      progress: plan.progress(),
      nextDue: now.state === 'open' ? plan.nextDue() : undefined,
      lastMoveAt: plan.lastMoveAt(),
      lastAcceptedAt: plan.lastAcceptedAt(),
    };
  }

  /** Проект сейчас: чем он занят и как идёт план. */
  details(): ProjectDetails {
    const { polisId, records } = this.state;
    const plan = this.plan();
    return {
      projectId: this.uuid,
      polisId,
      since: records[0].at,
      ...this.profile(),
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
    return this.state.records.flatMap((record) =>
      'managerId' in record ? [record.managerId, record.by] : [record.by],
    );
  }

  private isConnected({ text }: RepoAddress): boolean {
    return this.profile().repos.some(({ repo }) => repo === text);
  }

  /** Проект сейчас, если он открыт: закрытый больше не меняется. */
  private expectOpen(): Result<ProjectNow, ClosedError> {
    const now = this.profile();
    return now.state === 'open'
      ? ok(now)
      : ProjectErrors.CLOSED.err({ state: now.state });
  }

  /** Стадия плана, если она в одном из состояний, где действие возможно. */
  private expectStage(
    no: number,
    states: readonly StageState[],
  ): Result<ProjectStage, MoveError> {
    const open = this.expectOpen();
    if (!open.ok) return open;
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

  private profile(): ProjectNow {
    return ProjectProfile.of(this.state.records);
  }

  private plan(): ProjectPlan {
    return ProjectPlan.of(this.state.records);
  }
}
