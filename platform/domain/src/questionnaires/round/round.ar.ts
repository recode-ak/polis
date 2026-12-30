import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { NOTHING, type Told } from '../answer/answer.state';
import { isAnswered, whomOf } from '../answer/answer-people';
import { RoundErrors } from './round.errors';
import {
  type Asked,
  type Closed,
  type Occasion,
  RoundState,
  type Whom,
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

/** Один человек в ответе одного спрошенного; метки нет — сказал о себе. */
export type Mention = Pick<Whom, 'personId' | 'answered'> & {
  readonly askedId: string;
  readonly as?: Whom['as'];
};

/** О ком ищут сказанное и кем они приходятся сказавшему. */
export type WhoseAnswers = {
  readonly personIds: readonly string[];
  readonly asCodes?: readonly string[] | undefined;
};

/** Чьи это слова: имя — у записанных со слов, id — если он известен. */
export const speakerOf = ({ personId, wordsOf }: Asked) =>
  wordsOf ?? { personId };

/** Кем считать автора. Имя без id — всегда другой человек, хотя бы и тёзка. */
const authorOf = (asked: Asked): string =>
  speakerOf(asked).personId ?? asked.askedId;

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

  get occasion(): Occasion {
    return this.state.occasion;
  }

  get openedAt(): Timestamp {
    return this.state.openedAt;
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

  /**
   * О ком спросили и о ком сказали, построчно. Не закончил — спросили обо всех
   * в его списке: кого он успел отметить, черновик, и он не раскрывается.
   */
  get mentions(): readonly Mention[] {
    return this.rows.flatMap(({ asked, sheet }): Mention[] => {
      const { askedId, finished } = asked;
      const whom = finished ?? whomOf({ sheet, people: asked.people }, NOTHING);
      const people = whom.people.map((each) => ({ askedId, ...each }));
      const { personId } = speakerOf(asked);
      const isKnown = people.some(
        (each) => each.personId === personId && each.answered,
      );
      return whom.self && personId !== undefined && !isKnown
        ? [...people, { askedId, personId, answered: true }]
        : people;
    });
  }

  /** Что из сказанного — об этих людях; названы метки — кем приходятся. */
  saidAbout({ personIds, asCodes }: WhoseAnswers): readonly Mention[] {
    return this.mentions.filter(
      ({ personId, as, answered }) =>
        answered &&
        personIds.includes(personId) &&
        (!asCodes || (as && asCodes.includes(as.code))),
    );
  }

  /** О каждом: сколько авторов спросили и сколько сказало; о себе — не в счёт. */
  countAbout() {
    const mentions = this.mentions.filter(({ as }) => as);
    const authors = (list: readonly Mention[]) =>
      new Set(
        list.flatMap(({ askedId }) => {
          const row = this.askedAt(askedId);
          return row ? [authorOf(row.asked)] : [];
        }),
      ).size;
    return [...Map.groupBy(mentions, ({ personId }) => personId)].map(
      ([personId, asked]) => ({
        personId,
        asked: authors(asked),
        answered: authors(asked.filter(({ answered }) => answered)),
      }),
    );
  }

  ensureOpen(at: Timestamp): Result<void, ErrorOf<typeof RoundErrors.CLOSED>> {
    const ended = this.ended(at);
    return ended
      ? RoundErrors.CLOSED.err({ by: ended.by, closedAt: ended.at })
      : ok();
  }

  /**
   * «Готово» одного спрошенного; последнее кончает круг. О ком он сказал,
   * запоминается здесь и дальше не меняется. Второе ничего не меняет, и когда
   * круг уже закрыт: ответ мог потеряться.
   */
  finish(
    askedId: string,
    told: Told,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof RoundErrors.CLOSED>> {
    const row = this.askedAt(askedId);
    if (row?.asked.finished) return ok();
    const open = this.ensureOpen(at);
    if (!open.ok) return open;
    const answered = isAnswered(told);
    const marked = this.change(at, (draft) => {
      for (const each of draft.asked) {
        if (each.askedId !== askedId || !row) continue;
        const questions = { sheet: row.sheet, people: each.people };
        each.finished = { at, answered, ...whomOf(questions, told) };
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
