import {
  ConfirmRecordedUcDef,
  ListParsedWorkUcDef,
} from '@polis/domain/artifacts/contract';
import {
  type LaborModuleDef,
  RecordWorkJobDef,
  WorkAr,
} from '@polis/domain/labor';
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
      this.record(work, uow),
    );
    const confirmed = await job.forEach(parsed.value, (work) =>
      this.confirm(work, trace),
    );
    return {
      processed: confirmed.processed,
      failed: Math.max(recorded.failed, confirmed.failed),
    };
  }

  /** Запись уже есть — прошлый проход не успел подтвердить. */
  private async record({ workId, ...work }: Parsed, uow: UnitOfWork) {
    const { workRepo } = this.resolve;
    if (await workRepo.findById(workId)) return ok();
    const created = WorkAr.create({ uuid: workId, ...work }, this.now());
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
