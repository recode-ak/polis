import type { Words } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';
import type { AddStage, NextDue, ProjectProgress } from './project.ar.types';
import type {
  DroppedStageVo,
  ProjectState,
  StageState,
  StageVo,
  WordsField,
} from './project.state';

/** Срок проекта или стадии: нынешний и первый названный. */
type Dues = { due?: string; firstDue?: string };

/** Сказанное в записи: её номер и слова, какие в ней есть. */
type Said = { readonly record: number } & { [F in WordsField]?: Words };

/** Новая стадия; у части разделённой — из какой она. */
type NewStage = AddStage & { readonly splitFrom?: number };

const defined = <T>(list: readonly (T | undefined)[]): T[] =>
  list.filter((one) => one !== undefined);

/** Самый поздний из дней; ни одного — `undefined`. */
const latest = (days: readonly Timestamp[]): Timestamp | undefined =>
  days.length > 0 ? Math.max(...days) : undefined;

/**
 * Новый срок. Назвать впервые — не перенос; снять названный — перенос.
 * Возвращает, сколько переносов прибавилось.
 */
export function moveDue(of: Dues, due: string | null): number {
  const moves = of.firstDue === undefined ? 0 : 1;
  of.due = due ?? undefined;
  of.firstDue ??= of.due;
  return moves;
}

/**
 * План проекта — стадии и ушедшие из него: что из них следует и как они
 * меняются. Меняют черновик состояния, а не сам проект.
 */
export class ProjectPlan {
  constructor(private readonly state: ProjectState) {}

  /** Сколько стадий в каждом состоянии и сколько было перемен плана. */
  progress(): ProjectProgress {
    return {
      accepted: this.count('accepted'),
      total: this.state.stages.length,
      submitted: this.count('submitted'),
      started: this.count('started'),
      addedAfterStart: this.state.addedAfterStart,
      removed: this.countDropped('removed'),
      split: this.countDropped('split'),
      dueMoves: this.state.stageDueMoves,
    };
  }

  /**
   * День последнего хода: начала, сдачи, возврата или приёмки. Перемена плана —
   * не ход, и ход ушедшей стадии остаётся.
   */
  lastMoveAt(): Timestamp | undefined {
    return latest(this.moves().map(({ at }) => at));
  }

  lastAcceptedAt(): Timestamp | undefined {
    const accepted = this.state.stages.map(({ acceptance }) => acceptance?.at);
    return latest(defined(accepted));
  }

  /** Непринятая стадия с самым ранним сроком; из равных — первая в плане. */
  nextDue(): NextDue | undefined {
    let next: NextDue | undefined;
    for (const { stage, name, state, due, firstDue } of this.state.stages) {
      if (state === 'accepted' || due === undefined) continue;
      if (!next || due < next.due) next = { stage, name, due, firstDue };
    }
    return next;
  }

  /** Все, кого план называет; повторы возможны. */
  peopleIds(): string[] {
    const { dropped, nested } = this.state;
    const inner = [nested?.started, nested?.submission, nested?.returned];
    return [...this.moves(), ...dropped, ...defined(inner)].map(({ by }) => by);
  }

  /** Сказанное, что лежит в состоянии: у стадий, у ушедших, при закрытии и в ходе вложенной. */
  said(): Said[] {
    const { closed, stages, dropped, nested } = this.state;
    return defined<Said>([
      closed,
      nested?.submission,
      nested?.returned,
      ...stages.flatMap(({ submission, acceptance, returned }) => [
        submission,
        acceptance,
        returned,
      ]),
      ...dropped.flatMap((stage) => [stage, stage.returned]),
    ]);
  }

  /** Добавленная сама, а не часть: после начала первой — на виду. */
  add(input: AddStage): number {
    const { stages, dropped } = this.state;
    if ([...stages, ...dropped].some(({ started }) => started)) {
      this.state.addedAfterStart += 1;
    }
    return this.place(input, input.due);
  }

  /**
   * Стадия уходит из плана, части встают на её место: срок у них её, и первый
   * тоже. Возвращает части — с номером и тем, что о них запишут.
   */
  split(
    whole: StageVo,
    parts: readonly AddStage[],
    said: Pick<DroppedStageVo, 'record' | 'by' | 'at' | 'reason'>,
  ): (NewStage & { readonly stage: number })[] {
    const { stages } = this.state;
    const { stage: splitFrom, due, firstDue } = whole;
    const before = stages[stages.indexOf(whole) + 1]?.stage;
    this.drop(whole, 'split', said);
    return parts.map((part) => {
      const input = { ...part, due, before, splitFrom };
      return { stage: this.place(input, firstDue), ...input };
    });
  }

  /** Стадия ушла из плана, но видна отдельно; сдачи у неё уже нет. */
  drop(
    stage: StageVo,
    state: DroppedStageVo['state'],
    said: Pick<DroppedStageVo, 'record' | 'by' | 'at' | 'reason'>,
  ): void {
    const { submission: _, acceptance: __, ...kept } = stage;
    this.state.dropped.push({ ...kept, state, ...said });
    this.state.stages = this.state.stages.filter((next) => next !== stage);
  }

  /** Новая стадия — на своём месте; номер ушедшей ей не достаётся. */
  private place(
    { before, ...content }: NewStage,
    firstDue: string | undefined,
  ): number {
    const { stages, dropped } = this.state;
    const stage = stages.length + dropped.length + 1;
    const place =
      before === undefined
        ? stages.length
        : stages.findIndex((next) => next.stage === before);
    stages.splice(place, 0, { stage, ...content, firstDue, state: 'next' });
    return stage;
  }

  private count(state: StageState): number {
    return this.state.stages.filter((stage) => stage.state === state).length;
  }

  private countDropped(state: DroppedStageVo['state']): number {
    return this.state.dropped.filter((stage) => stage.state === state).length;
  }

  /** Начала, сдачи, возвраты и приёмки — и у ушедших из плана. */
  private moves() {
    const { stages, dropped } = this.state;
    return defined([
      ...stages.flatMap(({ started, submission, returned, acceptance }) => [
        started,
        submission,
        returned,
        acceptance,
      ]),
      ...dropped.flatMap(({ started, returned }) => [started, returned]),
    ]);
  }
}
