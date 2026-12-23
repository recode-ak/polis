import type { Timestamp } from 'dmg-core';
import type {
  DroppedStage,
  NextDue,
  ProjectProgress,
  ProjectStage,
  StageAcceptance,
  StageReturn,
} from './project.ar.types';
import type { ProjectRecordVo, RecordOf, StageState } from './project.state';
import { ProjectTexts } from './project-texts';

/** Запись о стадии: о какой и когда. */
type StageMark = { readonly stage: number; readonly at: Timestamp };

/** План проекта по его записям: стадии по порядку, ход по ним и перемены. */
export class ProjectPlan {
  private list: readonly ProjectStage[] = [];
  private gone: readonly DroppedStage[] = [];
  private movedAt: Timestamp | undefined;
  private acceptedAt: Timestamp | undefined;
  private begun = false;
  private addedAfterStart = 0;
  private dueMoves = 0;

  /** План пустой; `texts` — слова тех записей, что к нему применят. */
  constructor(private readonly texts: ProjectTexts) {}

  /** План после всех записей. */
  static of(records: readonly ProjectRecordVo[]): ProjectPlan {
    const plan = new ProjectPlan(new ProjectTexts(records));
    for (const record of records) plan.apply(record);
    return plan;
  }

  /** Стадия плана по номеру; ушедшей из плана здесь нет. */
  stage(no: number): ProjectStage | undefined {
    return this.list.find(({ stage }) => stage === no);
  }

  /** Номер стадии, которая идёт следом; у последней — `undefined`. */
  nextTo(no: number): number | undefined {
    const place = this.list.findIndex(({ stage }) => stage === no);
    return this.list[place + 1]?.stage;
  }

  /** Стадии в том порядке, в котором их делают. */
  stages(): readonly ProjectStage[] {
    return this.list;
  }

  /** Убранные и разделённые, в порядке ухода из плана. */
  dropped(): readonly DroppedStage[] {
    return this.gone;
  }

  /** Сколько стадий в каждом состоянии и сколько было перемен плана. */
  progress(): ProjectProgress {
    return {
      accepted: this.count('accepted'),
      total: this.list.length,
      submitted: this.count('submitted'),
      started: this.count('started'),
      addedAfterStart: this.addedAfterStart,
      removed: this.countGone('removed'),
      split: this.countGone('split'),
      dueMoves: this.dueMoves,
    };
  }

  /** День последнего хода: начала, сдачи, возврата или приёмки. Перемена плана — не ход. */
  lastMoveAt(): Timestamp | undefined {
    return this.movedAt;
  }

  lastAcceptedAt(): Timestamp | undefined {
    return this.acceptedAt;
  }

  /** Непринятая стадия с самым ранним сроком; из равных — первая в плане. */
  nextDue(): NextDue | undefined {
    let next: NextDue | undefined;
    for (const { stage, name, state, due, firstDue } of this.list) {
      if (state === 'accepted' || due === undefined) continue;
      if (!next || due < next.due) next = { stage, name, due, firstDue };
    }
    return next;
  }

  private count(state: StageState): number {
    return this.list.filter((stage) => stage.state === state).length;
  }

  private countGone(state: DroppedStage['state']): number {
    return this.gone.filter((stage) => stage.state === state).length;
  }

  /** Следующая запись по порядку; её перемена ложится на план. */
  apply(record: ProjectRecordVo): void {
    switch (record.kind) {
      case 'stageAdded':
        this.add(record);
        break;
      case 'stageChanged':
        this.change(record);
        break;
      case 'stageDueMoved':
        this.moveDue(record);
        break;
      case 'stageSplit':
        this.drop(record, 'split');
        break;
      case 'stageRemoved':
        this.drop(record, 'removed');
        break;
      case 'stageStarted': {
        const { by, at } = record;
        this.begun = true;
        this.move(record, { state: 'started', started: { by, at } });
        break;
      }
      case 'stageSubmitted': {
        const { by, at } = record;
        const ready = this.texts.words(record, 'ready');
        const where = this.texts.words(record, 'where');
        const submission = { by, at, ready, where };
        this.move(record, { state: 'submitted', submission });
        break;
      }
      case 'stageAccepted':
        this.move(record, {
          state: 'accepted',
          acceptance: this.acceptanceOf(record),
        });
        this.acceptedAt = record.at;
        break;
      case 'stageReturned':
        this.move(record, {
          state: 'started',
          submission: undefined,
          returned: this.returnOf(record),
        });
        break;
    }
  }

  /** Заказчик в записи есть — приняли с его слов, нет — своими. */
  private acceptanceOf(record: RecordOf<'stageAccepted'>): StageAcceptance {
    const { by, at, customer } = record;
    const words = this.texts.words(record, 'words');
    const basis = customer === undefined ? 'own' : 'customer';
    return { by, at, words, basis, customer };
  }

  private returnOf(record: RecordOf<'stageReturned'>): StageReturn {
    const { by, at } = record;
    const words = this.texts.words(record, 'words');
    const before = this.stage(record.stage)?.returned?.times ?? 0;
    return { times: before + 1, by, at, words };
  }

  private move(mark: StageMark, change: Partial<ProjectStage>): void {
    this.update(mark.stage, change);
    this.movedAt = mark.at;
  }

  private update(no: number, change: Partial<ProjectStage>): void {
    this.list = this.list.map((stage) =>
      stage.stage === no ? { ...stage, ...change } : stage,
    );
  }

  /** Часть разделённой берёт её первый срок и новой стадией не считается. */
  private add(record: RecordOf<'stageAdded'>): void {
    const { stage, name, result, check, due, before, splitFrom } = record;
    const whole = this.gone.find((gone) => gone.stage === splitFrom);
    const firstDue = whole ? whole.firstDue : due;
    if (this.begun && !whole) this.addedAfterStart += 1;
    const place =
      before === undefined
        ? this.list.length
        : this.list.findIndex((next) => next.stage === before);
    const text = { name, result, check };
    const state = 'next';
    const added = { stage, ...text, state, due, firstDue, splitFrom } as const;
    this.list = this.list.toSpliced(place, 0, added);
  }

  private change(record: RecordOf<'stageChanged'>): void {
    const stage = this.stage(record.stage);
    this.update(record.stage, {
      name: record.name ?? stage?.name,
      result: record.result ?? stage?.result,
      check: record.check ?? stage?.check,
      changedAt: record.at,
    });
  }

  /** Назвать срок впервые — не перенос; снять названный — перенос. */
  private moveDue({ stage: no, due }: RecordOf<'stageDueMoved'>): void {
    const named = due ?? undefined;
    const firstDue = this.stage(no)?.firstDue;
    if (firstDue !== undefined) this.dueMoves += 1;
    this.update(no, { due: named, firstDue: firstDue ?? named });
  }

  private drop(
    record: RecordOf<'stageSplit' | 'stageRemoved'>,
    state: DroppedStage['state'],
  ): void {
    const { by, at } = record;
    const reason = this.texts.words(record, 'reason');
    const stage = this.stage(record.stage);
    if (!stage) return;
    const { submission: _, acceptance: __, ...kept } = stage;
    this.gone = [...this.gone, { ...kept, state, by, at, reason }];
    this.list = this.list.filter((next) => next !== stage);
  }
}
