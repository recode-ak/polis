import {
  ConfirmRecordedUcDef,
  ListParsedWorkUcDef,
} from '@polis/domain/artifacts/contract';
import {
  type LaborModuleDef,
  ProjectStages,
  RecordWorkJobDef,
  WorkAr,
} from '@polis/domain/labor';
import { GetProjectUcDef } from '@polis/domain/projects/contract';
import { type OutputOf, ok, type Trace } from 'dmg-core';
import {
  JobFromDef,
  type JobReport,
  type JobRun,
  type UnitOfWork,
} from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Parsed = OutputOf<typeof ListParsedWorkUcDef>[number];

/**
 * Два обхода, а не один: шаг обхода фиксируется после своего конца, и
 * подтверждение внутри него ушло бы раньше записи — сбой потерял бы кусок.
 */
export class RecordWorkJob extends JobFromDef<
  typeof RecordWorkJobDef,
  LaborDeps
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(RecordWorkJobDef, deps, module);
  }

  protected async run(job: JobRun): Promise<JobReport> {
    const { trace } = job;
    const parsed = await this.call(ListParsedWorkUcDef, {}, this.caller, trace);
    if (!parsed.ok) {
      throw new Error(`Разобранное не прочесть: ${parsed.error.code}`);
    }
    const recorded = await job.forEach(parsed.value, (work, uow) =>
      this.record(work, uow, trace),
    );
    const confirmed = await job.forEach(parsed.value, (work) =>
      this.confirm(work, trace),
    );
    return {
      processed: confirmed.processed,
      failed: Math.max(recorded.failed, confirmed.failed),
    };
  }

  /**
   * Запись уже есть — прошлый проход не успел подтвердить или поправилось
   * время ходов: меняется только оно.
   */
  private async record(
    { workId, ...work }: Parsed,
    uow: UnitOfWork,
    trace: Trace,
  ) {
    const { workRepo } = this.resolve;
    const known = await workRepo.findById(workId);
    if (known) {
      const res = known.retimed(work.turns, this.now());
      if (!res.ok) return res;
      uow.register(known, workRepo);
      return ok();
    }
    const { projectId } = work;
    const asked = { projectId };
    const project = await this.call(GetProjectUcDef, asked, this.caller, trace);
    if (!project.ok) return project;
    const stage = new ProjectStages(project.value).forWork(
      work.turns,
      work.stage,
    );
    const input = { uuid: workId, ...work, stage };
    const created = WorkAr.create(input, this.now());
    if (!created.ok) return created;
    uow.register(created.value, workRepo);
    return ok();
  }

  /** Подтверждается то, что лежит в хранилище, а не то, что туда отдали. */
  private async confirm({ sessionId, workId }: Parsed, trace: Trace) {
    const work = await this.resolve.workRepo.findById(workId);
    if (!work) throw new Error(`Записи ${workId} нет: подтверждать нечего`);
    const input = { sessionId, workId };
    const res = await this.call(
      ConfirmRecordedUcDef,
      input,
      this.caller,
      trace,
    );
    return res.ok ? ok() : res;
  }
}
