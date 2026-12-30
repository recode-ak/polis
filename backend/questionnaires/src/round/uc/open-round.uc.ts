import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  CloseAppTaskUcDef,
  OpenAppTaskUcDef,
} from '@polis/domain/projects/contract';
import {
  OpenRoundUcDef,
  type QuestionnairesModuleDef,
  RoundAr,
  RoundErrors,
} from '@polis/domain/questionnaires';
import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';
import { settleTasks, warnLagging } from '../round-tasks';

type Input = ParsedInputOf<typeof OpenRoundUcDef>;
type Loaded = {
  /** Чьей подписью подписан запрос. */
  readonly app: string | undefined;
  /** Круг с этим id, если уже есть. */
  readonly known: RoundAr | undefined;
  /** Полис открыт, и ведёт его это приложение. */
  readonly isOwner: boolean;
  readonly isClosed: boolean;
};
/** Круг, в котором уже стоит кто-то из спрошенных. */
type Fetched = { readonly taken: RoundAr | undefined };

export class OpenRoundUc extends UseCaseFromDef<
  typeof OpenRoundUcDef,
  QuestionnairesDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(OpenRoundUcDef, deps, module);
  }

  protected async load(
    { roundId, polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const app = trace.channel?.name;
    const known = await this.resolve.roundRepo.findById(roundId);
    // biome-ignore lint/plugin: API-07 — какое приложение ведёт полис, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) {
      if (!known) return polis;
      // Круг записан, и отказ сказал бы обратное. Полис пропал — задач не
      // примут; не прочесть его сейчас — недостающие откроет прогон.
      if (known.isLagging && polis.error.code !== 'POLIS_NOT_FOUND') {
        warnLagging(this.resolve.app.logger, known, polis.error);
      }
      return ok({ app, known, isOwner: false, isClosed: true });
    }
    const { ownerApp, closed } = polis.value;
    const isOwner = app !== undefined && app === ownerApp;
    return ok({ app, known, isOwner, isClosed: closed !== undefined });
  }

  /** Повтор узнаётся раньше: полис с тех пор мог перейти к другому. */
  protected override checkPolicy({ app, known, isOwner }: Loaded) {
    return isOwner || (known && known.app === app)
      ? ok()
      : CoreErrors.ACCESS_DENIED.err({
          rule: 'ownerAlone',
          denyMessage:
            'Круг открывает само приложение, которое ведёт полис: сделай это из него, со своей подписью.',
        });
  }

  protected override async fetch({ asked }: Input, { known }: Loaded) {
    if (known) return ok({ taken: undefined });
    for (const { askedId } of asked) {
      const taken = await this.resolve.roundRepo.findByAsked(askedId);
      if (taken) return ok({ taken });
    }
    return ok({ taken: undefined });
  }

  protected async execute(
    { roundId, ...input }: Input,
    { app = '', known, taken, isOwner, isClosed }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (known && !known.isSame({ app, ...input })) {
      return RoundErrors.ID_TAKEN.err({ roundId });
    }
    if (!known && isClosed) return PolisErrors.CLOSED.err();
    if (taken) return RoundErrors.ID_TAKEN.err({ roundId: taken.uuid });
    const at = this.now();
    const named = { ...input, uuid: roundId, app };
    const found = known ? ok(known) : RoundAr.create(named, at);
    if (!found.ok) return found;
    const round = found.value;
    uow.register(round, this.resolve.roundRepo);
    // Сначала круг, потом задачи: задача без круга осталась бы навсегда.
    const saved = await uow.commit();
    if (!saved.ok) return saved;

    await settleTasks(
      { round, logger: this.resolve.app.logger },
      {
        // Не ведёт или закрыт — задачу не примут, сколько ни повторяй.
        open:
          isOwner && !isClosed
            ? (task) => this.call(OpenAppTaskUcDef, task, caller, trace)
            : undefined,
        close: (task) => this.call(CloseAppTaskUcDef, task, caller, trace),
      },
      at,
    );
    return ok({ opened: !known });
  }
}
