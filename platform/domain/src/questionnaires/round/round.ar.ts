import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { RoundErrors } from './round.errors';
import { type Asked, type Occasion, RoundState } from './round.state';
import { RoundNoticeEvents } from './round-notice.events';
import type { Sheet } from './round-sheet';

export const RoundArDef = AggregateDef.define({
  name: 'round',
  label: 'Круг',
  description:
    'Приложение спросило нескольких людей об одном поводе: листы вопросов, кого спросили и о ком, кто закончил и что с задачей каждого. Id даёт приложение, и повтор второго круга не заводит. Слов здесь нет — они в ответах. Кончается один раз; наружу об этом уходит весть. Записей в «Историю» нет.',
  state: RoundState,
  events: RoundNoticeEvents,
  errors: RoundErrors,
});

/** Новый круг, как его назвало приложение; пределы сверил вход операции. */
export type OpenRound = Pick<
  RoundState,
  'uuid' | 'app' | 'polisId' | 'occasion' | 'refs' | 'expiresAt' | 'sheets'
> & {
  readonly asked: readonly Omit<Asked, 'taskState' | 'finished'>[];
};

/** Чей это круг и о чём: по ним узнаётся повтор. */
type Identity = {
  readonly app: string;
  readonly polisId: string;
  readonly occasion: Occasion;
};

/** Спрошенный вместе с листом, на который отвечает. */
export type AskedSheet = { readonly asked: Asked; readonly sheet: Sheet };

/** Чьи это слова. Имя без id — всегда другой человек, хотя бы и тёзка. */
const authorOf = ({ askedId, personId, wordsOf }: Asked): string =>
  wordsOf ? (wordsOf.personId ?? askedId) : personId;

export class RoundAr extends Aggregate<typeof RoundArDef> {
  private constructor(state: RoundState) {
    super(RoundArDef, state);
  }

  /** Вправе ли приложение и открыт ли полис, сверила операция. */
  static create(
    { uuid, asked, ...round }: OpenRound,
    at: Timestamp,
  ): Result<RoundAr, never> {
    return ok(
      new RoundAr({
        ...RoundAr.newState(uuid, at),
        ...round,
        openedAt: at,
        asked: asked.map((each) => ({ ...each, taskState: 'waiting' })),
      }),
    );
  }

  static restore(snapshot: RoundState): RoundAr {
    return new RoundAr(snapshot);
  }

  get app(): string {
    return this.state.app;
  }

  get polisId(): string {
    return this.state.polisId;
  }

  get asked(): readonly Asked[] {
    return this.state.asked;
  }

  get closed(): RoundState['closed'] {
    return this.state.closed;
  }

  /** Круг без спрошенных и задач — для ответов. */
  details() {
    const { uuid, app, polisId, occasion, refs } = this.state;
    const { openedAt, expiresAt, closed } = this.state;
    return {
      ...{ roundId: uuid, app, polisId, occasion, refs },
      ...{ openedAt, expiresAt, closed },
    };
  }

  get sheets(): readonly Sheet[] {
    return this.state.sheets;
  }

  /** Спрошенные, каждый со своим листом; порядок — как назвало приложение. */
  get rows(): readonly AskedSheet[] {
    return this.asked.flatMap((asked) =>
      this.sheets
        .filter(({ code }) => code === asked.sheet)
        .map((sheet) => ({ asked, sheet })),
    );
  }

  askedAt(askedId: string): AskedSheet | undefined {
    return this.rows.find(({ asked }) => asked.askedId === askedId);
  }

  /** Тот же ли это круг, что открывают ещё раз; прочее не сверяется. */
  isSame({ app, polisId, occasion }: Identity): boolean {
    const mine = this.state;
    return (
      mine.app === app &&
      mine.polisId === polisId &&
      mine.occasion.kind === occasion.kind &&
      mine.occasion.key === occasion.key
    );
  }

  /** Сколько людей спросили и сколько сказало хоть что-то. */
  count(): { readonly asked: number; readonly answered: number } {
    const answered = this.asked.filter(({ finished }) => finished?.answered);
    return {
      asked: new Set(this.asked.map(authorOf)).size,
      answered: new Set(answered.map(authorOf)).size,
    };
  }

  ensureOpen(): Result<void, ErrorOf<typeof RoundErrors.CLOSED>> {
    const { closed } = this.state;
    return closed
      ? RoundErrors.CLOSED.err({ by: closed.by, closedAt: closed.at })
      : ok();
  }

  /**
   * «Готово» одного спрошенного; последнее кончает круг. Второе ничего не
   * меняет, и когда круг уже закрыт: ответ мог потеряться.
   */
  finish(
    askedId: string,
    { answered }: { readonly answered: boolean },
    at: Timestamp,
  ): Result<void, ErrorOf<typeof RoundErrors.CLOSED>> {
    if (this.askedAt(askedId)?.asked.finished) return ok();
    const open = this.ensureOpen();
    if (!open.ok) return open;
    return this.change(at, (draft, emit) => {
      for (const each of draft.asked) {
        if (each.askedId === askedId) each.finished = { at, answered };
      }
      if (draft.asked.every(({ finished }) => finished)) {
        const { uuid: roundId, app, polisId } = draft;
        draft.closed = { by: 'all', at };
        emit(RoundNoticeEvents.closed.make({ app, roundId, polisId }));
      }
      return ok();
    });
  }

  /** Кому задачу ещё не открыли, а отвечать надо. */
  tasksToOpen(): readonly Asked[] {
    if (this.closed) return [];
    return this.asked.filter(
      ({ taskState, finished }) => taskState === 'waiting' && !finished,
    );
  }

  /** Чья задача больше не нужна: и та, об открытии которой круг не узнал. */
  tasksToClose(): readonly Asked[] {
    return this.asked.filter(
      ({ taskState, finished }) => taskState !== 'closed' && finished,
    );
  }

  /** Задачи этих спрошенных теперь такие. */
  markTasks(
    askedIds: readonly string[],
    taskState: 'open' | 'closed',
    at: Timestamp,
  ): Result<void, never> {
    if (askedIds.length === 0) return ok();
    return this.change(at, (draft) => {
      for (const each of draft.asked) {
        if (askedIds.includes(each.askedId)) each.taskState = taskState;
      }
      return ok();
    });
  }
}
