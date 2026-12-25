import type { OutputOf, Timestamp } from 'dmg-core';
import * as v from 'valibot';
import { GetProjectUcDef } from '../../projects/contract';

const { stage, name } =
  GetProjectUcDef.output.entries.stages.pipe[0].item.entries;

/** Стадия проекта в ответах «Труда»: сама она — в «Проектах». */
export const StageVo = v.object({ stage, name });

export type StageVo = v.InferOutput<typeof StageVo>;

type Project = Pick<OutputOf<typeof GetProjectUcDef>, 'stages' | 'dropped'>;

/** Стадии проекта, как их видит запись работы. */
export class ProjectStages {
  constructor(private readonly project: Project) {}

  /**
   * Куда ложится работа: стадия, которую назвал агент, если она есть в плане;
   * иначе — единственная идущая, начатая раньше работы.
   */
  forWork(
    turns: readonly { readonly startedAt: Timestamp }[],
    said?: number,
  ): number | undefined {
    if (this.project.stages.some(({ stage }) => stage === said)) return said;
    const running = this.project.stages.filter(
      ({ state }) => state === 'started',
    );
    const [only] = running;
    if (!only?.started || running.length > 1) return undefined;
    const { at } = only.started;
    return turns.every(({ startedAt }) => at < startedAt)
      ? only.stage
      : undefined;
  }

  /** Стадия с нынешним именем; ушедшая из плана — тоже. */
  named(no: number | undefined): StageVo | undefined {
    const { stages, dropped } = this.project;
    const found = [...stages, ...dropped].find((one) => one.stage === no);
    return found && { stage: found.stage, name: found.name };
  }
}
