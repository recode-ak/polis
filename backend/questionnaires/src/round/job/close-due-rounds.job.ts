import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  CloseAppTaskUcDef,
  OpenAppTaskUcDef,
} from '@polis/domain/projects/contract';
import {
  CloseDueRoundsJobDef,
  type QuestionnairesModuleDef,
  type RoundAr,
} from '@polis/domain/questionnaires';
import {
  CoreErrors,
  type DomainError,
  ok,
  type Result,
  type Timestamp,
  Trace,
} from 'dmg-core';
import {
  JobFromDef,
  type JobReport,
  type JobRun,
  type UnitOfWork,
} from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';
import { settleTasks, warnLagging } from '../round-tasks';

/** Что с недостающими задачами: открыть, не примут уже никогда, не узнать. */
type Opening = 'open' | 'never' | 'later';

export class CloseDueRoundsJob extends JobFromDef<
  typeof CloseDueRoundsJobDef,
  QuestionnairesDeps
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(CloseDueRoundsJobDef, deps, module);
  }

  /** Список — без замка, поэтому каждый круг под замком читается заново. */
  protected async run(job: JobRun): Promise<JobReport> {
    const { roundRepo, exclusive } = this.resolve;
    const found = await roundRepo.findUnsettled(this.now());
    const ids = found.map(({ uuid }) => uuid);
    return job.forEach(ids, (roundId, uow) =>
      exclusive(() => this.settle(roundId, uow, job.trace)),
    );
  }

  /**
   * Обе фиксации — здесь: своя у обхода идёт после шага, то есть уже без
   * замка, и застаёт пустую.
   */
  private async settle(
    roundId: string,
    uow: UnitOfWork,
    jobTrace: Trace,
  ): Promise<Result<void, DomainError>> {
    const { roundRepo, app } = this.resolve;
    const round = await roundRepo.findById(roundId);
    if (!round) return ok();
    const at = this.now();
    const expired = round.expire(at);
    if (!expired.ok) return expired;
    uow.register(round, roundRepo);
    // Сначала конец, потом задачи: снятая без него не вернулась бы.
    const ended = await uow.commit();
    if (!ended.ok) return ended;

    const trace = signed(jobTrace, round.app);
    const opening = await this.openingOf(round, trace, at);
    if (opening === 'never') {
      // Не «закрыта»: открыть её могли, а ответ потерялся. С концом круга
      // снимется и такая, а которой нет — «Проекты» ответят closed: false.
      const ids = round.tasksToOpen(at).map(({ askedId }) => askedId);
      round.markTasks(ids, 'open', at);
    }
    const isSettled = await settleTasks(
      { round, logger: app.logger },
      {
        open:
          opening === 'open'
            ? (task) => this.call(OpenAppTaskUcDef, task, this.caller, trace)
            : undefined,
        close: (task) => this.call(CloseAppTaskUcDef, task, this.caller, trace),
      },
      at,
    );
    const marked = await uow.commit();
    if (!marked.ok) return marked;
    return isSettled && opening !== 'later'
      ? ok()
      : CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'projects' });
  }

  /**
   * Закрытый, пропавший или перешедший к другому полис задачу не примет
   * никогда. Открывать нечего — полис не читаем.
   */
  private async openingOf(
    round: RoundAr,
    trace: Trace,
    at: Timestamp,
  ): Promise<Opening> {
    if (round.tasksToOpen(at).length === 0) return 'open';
    const asked = { polisId: round.polisId };
    const polis = await this.call(GetPolisUcDef, asked, this.caller, trace);
    if (polis.ok) {
      const { ownerApp, closed } = polis.value;
      return ownerApp === round.app && !closed ? 'open' : 'never';
    }
    if (polis.error.code === 'POLIS_NOT_FOUND') return 'never';
    warnLagging(this.resolve.app.logger, round, polis.error);
    return 'later';
  }
}

/** «Проекты» знают задачу по приложению, которое её открыло. */
const signed = (trace: Trace, app: string): Trace =>
  Trace.fromJSON({ ...trace.toJSON(), channel: { name: app } });
