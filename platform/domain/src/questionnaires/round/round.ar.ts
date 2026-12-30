import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { RoundErrors } from './round.errors';
import {
  type Asked,
  type Closed,
  type Occasion,
  RoundState,
} from './round.state';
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

/** Чья задача больше не нужна и чем её закрыть. */
export type TaskClosing = {
  readonly asked: Asked;
  readonly outcome: 'done' | 'expired' | 'cancelled';
};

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

  get expiresAt(): Timestamp | undefined {
    return this.state.expiresAt;
  }

  /** Когда записан конец; срок мог выйти и раньше — спроси `ended`. */
  get closedAt(): Timestamp | undefined {
    return this.state.closed?.at;
  }

  /**
   * Чем круг кончился к этому мигу. Вышедший срок кончает его сам: записал ли
   * это уже прогон, ответу не важно.
   */
  ended(at: Timestamp): Closed | undefined {
    const { closed, expiresAt } = this.state;
    if (closed) return closed;
    return expiresAt !== undefined && at >= expiresAt
      ? { by: 'expired', at: expiresAt }
      : undefined;
  }

  /** Круг без спрошенных и задач — для ответов. */
  details(at: Timestamp) {
    const { uuid, app, polisId, occasion, refs } = this.state;
    const { openedAt, expiresAt } = this.state;
    return {
      ...{ roundId: uuid, app, polisId, occasion, refs },
      ...{ openedAt, expiresAt, closed: this.ended(at) },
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

  ensureOpen(at: Timestamp): Result<void, ErrorOf<typeof RoundErrors.CLOSED>> {
    const ended = this.ended(at);
    return ended
      ? RoundErrors.CLOSED.err({ by: ended.by, closedAt: ended.at })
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
    const open = this.ensureOpen(at);
    if (!open.ok) return open;
    const marked = this.change(at, (draft) => {
      for (const each of draft.asked) {
        if (each.askedId === askedId) each.finished = { at, answered };
      }
      return ok();
    });
    const isLast = this.asked.every(({ finished }) => finished);
    return marked.ok && isLast ? this.end({ by: 'all', at }, at) : marked;
  }

  /** Закрыло приложение; `false` — круг уже кончился, причина не читается. */
  close(
    reason: string,
    at: Timestamp,
  ): Result<{ readonly closed: boolean }, never> {
    if (this.ended(at)) return ok({ closed: false });
    const ended = this.end({ by: 'app', at, reason }, at);
    return ended.ok ? ok({ closed: true }) : ended;
  }

  /** Записывает конец по сроку, если он вышел, — мигом срока, а не записи. */
  expire(at: Timestamp): Result<void, never> {
    const ended = this.ended(at);
    return ended && !this.state.closed ? this.end(ended, at) : ok();
  }

  /** Конец у круга один, и весть о нём одна. */
  private end(closed: Closed, at: Timestamp): Result<void, never> {
    return this.change(at, (draft, emit) => {
      const { uuid: roundId, app, polisId } = draft;
      draft.closed = closed;
      emit(RoundNoticeEvents.closed.make({ app, roundId, polisId }));
      return ok();
    });
  }

  /** Кому задачу ещё не открыли, а отвечать надо. */
  tasksToOpen(at: Timestamp): readonly Asked[] {
    return this.ended(at) ? [] : this.unopened;
  }

  private get unopened(): readonly Asked[] {
    return this.asked.filter(
      ({ taskState, finished }) => taskState === 'waiting' && !finished,
    );
  }

  /**
   * Чья задача больше не нужна: и та, об открытии которой круг не узнал.
   * Закончивший — done, чем бы круг ни кончился.
   */
  tasksToClose(): readonly TaskClosing[] {
    const { closed } = this.state;
    const others = closed?.by === 'expired' ? 'expired' : 'cancelled';
    return this.asked
      .filter(
        ({ taskState, finished }) =>
          taskState !== 'closed' && (finished || closed),
      )
      .map((asked) => ({ asked, outcome: asked.finished ? 'done' : others }));
  }

  /** Есть ли задача, которую ещё не открыли или не закрыли. */
  get isLagging(): boolean {
    return this.unopened.length > 0 || this.tasksToClose().length > 0;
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
