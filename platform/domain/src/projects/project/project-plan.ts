import type { Timestamp } from 'dmg-core';
import type {
  ProjectProgress,
  ProjectStage,
  StageAcceptance,
} from './project.ar.types';
import type { ProjectRecordVo, StageState } from './project.state';

type StageAdded = Extract<ProjectRecordVo, { kind: 'stageAdded' }>;
type StageAccepted = Extract<ProjectRecordVo, { kind: 'stageAccepted' }>;

/** Запись хода: о какой стадии и когда. */
type StageMove = { readonly stage: number; readonly at: Timestamp };

/** Заказчик в записи есть — приняли с его слов, нет — своими. */
function acceptanceOf(record: StageAccepted): StageAcceptance {
  const { by, at, words, customer } = record;
  const basis = customer === undefined ? 'own' : 'customer';
  return { by, at, words: { text: words, at }, basis, customer };
}

/** План проекта по его записям: стадии по порядку и ход по ним. */
export class ProjectPlan {
  private list: readonly ProjectStage[] = [];
  private movedAt: Timestamp | undefined;
  private acceptedAt: Timestamp | undefined;

  constructor(records: readonly ProjectRecordVo[]) {
    for (const record of records) this.apply(record);
  }

  /** Стадия плана по номеру. */
  stage(no: number): ProjectStage | undefined {
    return this.list.find(({ stage }) => stage === no);
  }

  /** Стадии в том порядке, в котором их делают. */
  stages(): readonly ProjectStage[] {
    return this.list;
  }

  /** Сколько стадий в каждом состоянии; ещё не начатые — остаток. */
  progress(): ProjectProgress {
    return {
      accepted: this.count('accepted'),
      total: this.list.length,
      submitted: this.count('submitted'),
      started: this.count('started'),
    };
  }

  /** День последнего хода: начала, сдачи или приёмки. Правка плана — не ход. */
  lastMoveAt(): Timestamp | undefined {
    return this.movedAt;
  }

  lastAcceptedAt(): Timestamp | undefined {
    return this.acceptedAt;
  }

  private count(state: StageState): number {
    return this.list.filter((stage) => stage.state === state).length;
  }

  private apply(record: ProjectRecordVo): void {
    switch (record.kind) {
      case 'stageAdded':
        this.add(record);
        break;
      case 'stageStarted':
        this.move(record, { state: 'started' });
        break;
      case 'stageSubmitted': {
        const { by, at, ready, where } = record;
        const submission = {
          by,
          at,
          ready: { text: ready, at },
          where: { text: where, at },
        };
        this.move(record, { state: 'submitted', submission });
        break;
      }
      case 'stageAccepted':
        this.move(record, {
          state: 'accepted',
          acceptance: acceptanceOf(record),
        });
        this.acceptedAt = record.at;
        break;
    }
  }

  private move(
    { stage: no, at }: StageMove,
    change: Partial<ProjectStage>,
  ): void {
    this.list = this.list.map((stage) =>
      stage.stage === no ? { ...stage, ...change } : stage,
    );
    this.movedAt = at;
  }

  private add(record: StageAdded): void {
    const { stage, name, result, check, due, before } = record;
    const place =
      before === undefined
        ? this.list.length
        : this.list.findIndex((next) => next.stage === before);
    const added = { stage, name, result, check, state: 'next', due } as const;
    this.list = this.list.toSpliced(place, 0, added);
  }
}
