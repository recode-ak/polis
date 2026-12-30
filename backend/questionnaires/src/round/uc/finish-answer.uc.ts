import { CloseAppTaskUcDef } from '@polis/domain/projects/contract';
import {
  type AnswerAr,
  checkWhole,
  FinishAnswerUcDef,
  NOTHING,
  type QuestionnairesModuleDef,
} from '@polis/domain/questionnaires';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';
import {
  type AskedAccess,
  askedAccess,
  checkAsked,
  checkRoundApp,
} from '../asked-access';
import { settleTasks } from '../round-tasks';

type Input = ParsedInputOf<typeof FinishAnswerUcDef>;
type Fetched = { readonly answer: AnswerAr | undefined };

export class FinishAnswerUc extends UseCaseFromDef<
  typeof FinishAnswerUcDef,
  QuestionnairesDeps,
  AskedAccess,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(FinishAnswerUcDef, deps, module);
  }

  protected async load({ askedId }: Input) {
    return askedAccess(this.resolve.roundRepo, askedId);
  }

  protected override async fetch(
    { askedId }: Input,
    loaded: AskedAccess,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const fromHere = checkRoundApp(loaded, trace);
    if (!fromHere.ok) return fromHere;
    const mine = checkAsked(loaded, caller);
    if (!mine.ok) return mine;
    return ok({ answer: await this.resolve.answerRepo.findById(askedId) });
  }

  protected async execute(
    { askedId }: Input,
    { round, asked, sheet, answer }: AskedAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // Своё «Готово» отвечает прежним; остальному — круг, потом полнота.
    if (!asked.finished) {
      const open = round.ensureOpen();
      if (!open.ok) return open;
      const questions = { sheet, people: asked.people };
      const whole = checkWhole(questions, answer ?? NOTHING);
      if (!whole.ok) return whole;
    }
    const at = this.now();
    const said = { answered: answer?.isAnswered ?? false };
    const finished = round.finish(askedId, said, at);
    if (!finished.ok) return finished;
    uow.register(round, this.resolve.roundRepo);
    // Сначала «Готово», потом задача: закрытая без него не вернулась бы.
    const saved = await uow.commit();
    if (!saved.ok) return saved;

    const settled = await settleTasks(
      { round, uow },
      {
        close: ({ askedId: key, task: { kind } }) => {
          const close = { kind, key, outcome: 'done' as const };
          return this.call(CloseAppTaskUcDef, close, caller, trace);
        },
      },
      at,
    );
    if (!settled.ok) return settled;
    const mine = round.askedAt(askedId)?.asked.finished;
    return ok({
      roundClosed: round.closed !== undefined,
      answered: mine?.answered ?? said.answered,
    });
  }
}
