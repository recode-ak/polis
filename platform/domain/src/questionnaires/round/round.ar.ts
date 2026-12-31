import { bytesOf } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { AnswerErrors } from '../answer/answer.errors';
import { NOTHING, type Told } from '../answer/answer.state';
import { isAnswered, whomOf } from '../answer/answer-people';
import { RoundErrors } from './round.errors';
import {
  type Asked,
  type Closed,
  type Occasion,
  OWN_WORD_BYTES,
  RoundState,
  type Whom,
} from './round.state';
import { RoundNoticeEvents } from './round-notice.events';
import type { Sheet } from './round-sheet';

export const RoundArDef = AggregateDef.define({
  name: 'round',
  label: 'Круг',
  description:
    'Приложение спросило нескольких людей об одном поводе: листы вопросов, кого спросили и о ком, кто закончил и что с задачей каждого. Id даёт приложение, и повтор второго круга не заводит. Сказанное лежит в ответах, здесь — только свои слова тех, о ком сказали. Кончается один раз; наружу об этом уходит весть. Записей в «Историю» нет.',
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
  /** Есть ли что показать: `answered` — для счёта, и правка его не меняет. */
  readonly told: boolean;
  readonly as?: Whom['as'];
};

/** О ком ищут сказанное и кем они приходятся сказавшему. */
export type WhoseAnswers = {
  readonly personIds: readonly string[];
  readonly asCodes?: readonly string[] | undefined;
};

type OwnWord = RoundState['ownWords'][number];

/** Кого касаются слова: сообщение им пишет приложение. */
export type Touched = {
  readonly roundId: string;
  readonly polisId: string;
  readonly about: string[];
  readonly authorIds: string[];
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
        ownWords: [],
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

  /** Перенесён ли из приложения: его дни прежние, задачи polis не открывал. */
  get isImported(): boolean {
    return this.state.imported === true;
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
    const { openedAt, expiresAt, personal } = this.state;
    return {
      ...{ roundId: uuid, app, polisId, occasion, refs },
      ...(personal && { personal }),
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
      const people = whom.people.map((each) => ({
        ...{ askedId, told: false, ...each },
      }));
      const { personId } = speakerOf(asked);
      const isKnown = people.some(
        (each) => each.personId === personId && each.told,
      );
      return whom.self && personId !== undefined && !isKnown
        ? [...people, { askedId, personId, answered: true, told: true }]
        : people;
    });
  }

  /** Что из сказанного — об этих людях; названы метки — кем приходятся. */
  saidAbout({ personIds, asCodes }: WhoseAnswers): readonly Mention[] {
    return this.mentions.filter(
      ({ personId, as, told }) =>
        told &&
        personIds.includes(personId) &&
        (!asCodes || (as && asCodes.includes(as.code))),
    );
  }

  /** О ком этот ответ и чей он: о ком есть что показать, и о себе. */
  whoseAnswer(askedId: string): Touched {
    const about = this.mentions
      .filter((each) => each.told && each.askedId === askedId)
      .map(({ personId }) => personId);
    return this.touched(about, [askedId]);
  }

  /** О ком и кто у своего слова: он сам и другие, кто о нём сказал. */
  whoseWord(personId: string): Touched {
    return this.touched([personId], this.spokeAbout(personId));
  }

  private touched(about: string[], askedIds: readonly string[]): Touched {
    const { uuid: roundId, polisId } = this.state;
    const authorIds = this.asked
      .filter(({ askedId }) => askedIds.includes(askedId))
      .flatMap((asked) => speakerOf(asked).personId ?? []);
    return { roundId, polisId, about, authorIds: [...new Set(authorIds)] };
  }

  /** Строки, где о человеке сказал кто-то другой. */
  private spokeAbout(personId: string): string[] {
    return this.saidAbout({ personIds: [personId] }).flatMap(({ askedId }) => {
      const row = this.askedAt(askedId);
      const isOther = row && speakerOf(row.asked).personId !== personId;
      return isOther ? [askedId] : [];
    });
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
   * запоминается здесь, и счёт дальше не меняется. Второе ничего не меняет, и когда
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
        const { people, self } = whomOf(questions, told);
        const known = people.map((who) => ({ ...who, told: who.answered }));
        each.finished = { at, answered, people: known, self };
      }
      return ok();
    });
    const isLast = this.asked.every(({ finished }) => finished);
    return marked.ok && isLast ? this.end({ by: 'all', at }, at) : marked;
  }

  /**
   * Ответ поправили: о ком в нём теперь есть что показать. «Ответил» остаётся
   * каким был в «Готово»: по нему считают.
   */
  reviseAbout(askedId: string, told: Told, at: Timestamp): Result<void, never> {
    const row = this.askedAt(askedId);
    const finished = row?.asked.finished;
    if (!row || !finished) return ok();
    const questions = { sheet: row.sheet, people: row.asked.people };
    const { people, self } = whomOf(questions, told);
    const next = finished.people.map((each) => {
      const now = people.find(({ personId }) => personId === each.personId);
      return { ...each, ...(now && { as: now.as, told: now.answered }) };
    });
    if (self === finished.self && Bun.deepEquals(next, finished.people))
      return ok();
    return this.change(at, (draft) => {
      for (const each of draft.asked) {
        if (each.askedId !== askedId || !each.finished) continue;
        each.finished.people = next;
        each.finished.self = self;
      }
      return ok();
    });
  }

  /** Свои слова тех, о ком сказали; стёртое — с днём и прежним. */
  get ownWords(): readonly OwnWord[] {
    return this.state.ownWords;
  }

  /** Своё слово рядом с чужими: одно на человека, прежние остаются. */
  sayOwnWord(
    { personId, text }: { readonly personId: string; readonly text: string },
    at: Timestamp,
  ): Result<
    { readonly changed: boolean },
    | ErrorOf<typeof RoundErrors.STILL_OPEN>
    | ErrorOf<typeof RoundErrors.NOTHING_ABOUT_YOU>
    | ErrorOf<typeof AnswerErrors.TOO_LONG>
  > {
    if (!this.ended(at)) return RoundErrors.STILL_OPEN.err();
    if (this.spokeAbout(personId).length === 0)
      return RoundErrors.NOTHING_ABOUT_YOU.err();
    const known = this.ownWordOf(personId);
    if (known?.text === text) return ok({ changed: false });
    const gone =
      known?.text === undefined
        ? []
        : [{ text: known.text, at: known.at, until: at }];
    const previous = [...(known?.previous ?? []), ...gone];
    const before = previous.length > 0 && { previous };
    const next = { personId, text, at, ...before };
    if (bytesOf(next) > OWN_WORD_BYTES) return AnswerErrors.TOO_LONG.err();
    return this.change(at, (draft) => {
      const others = draft.ownWords.filter(
        (each) => each.personId !== personId,
      );
      draft.ownWords = [...others, next];
      return ok({ changed: true });
    });
  }

  /** Стирание ставит день, а слово уходит в прежние; второй раз — ничего. */
  eraseOwnWord(
    personId: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof RoundErrors.NO_OWN_WORD>> {
    const known = this.ownWordOf(personId);
    if (!known) return RoundErrors.NO_OWN_WORD.err();
    if (known.text === undefined) return ok();
    return this.change(at, (draft) => {
      for (const each of draft.ownWords) {
        if (each.personId !== personId || each.text === undefined) continue;
        const { text, at: said, previous = [] } = each;
        const gone = { text, at: said, until: at, erased: true as const };
        each.previous = [...previous, gone];
        each.erasedAt = at;
        delete each.text;
      }
      return ok();
    });
  }

  private ownWordOf(personId: string): OwnWord | undefined {
    return this.ownWords.find((each) => each.personId === personId);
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
