import { ComparedName } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type BaseEntityFields,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { Span } from './spans';
import { WorkErrors } from './work.errors';
import { WorkState } from './work.state';

export const WorkArDef = AggregateDef.define({
  name: 'work',
  label: 'Запись работы',
  description:
    'Что сделал человек с агентом за один кусок сессии: когда, по какому проекту, тема, что изменилось и что мешает — словами модели. Появляется сама, когда сессия затихла; второй записи о том же куске не бывает. Автор может скрыть её: текст стирается, время остаётся. Текст после записи не меняется, время — только если нашлась следующая реплика сессии.',
  state: WorkState,
  events: {},
  errors: WorkErrors,
});

/** Дольше этого после реплики человеком не считаем. */
const REPLY_MS = 15 * 60_000;

/** Время человека от одной реплики. */
export type ReplySpan = Span & {
  /** Ответил через канал связи, а не с клавиатуры. */
  readonly remote: boolean;
};

type Turn = WorkState['turns'][number];

export type CreateWork = { readonly uuid: string } & Omit<
  WorkState,
  keyof typeof BaseEntityFields
>;

export class WorkAr extends Aggregate<typeof WorkArDef> {
  private constructor(state: WorkState) {
    super(WorkArDef, state);
  }

  static create(input: CreateWork, at: Timestamp): Result<WorkAr, never> {
    const { uuid, ...work } = input;
    return ok(new WorkAr({ ...WorkAr.newState(uuid, at), ...work }));
  }

  static restore(snapshot: WorkState): WorkAr {
    return new WorkAr(snapshot);
  }

  get projectId(): string {
    return this.state.projectId;
  }

  /** Сессия «Артефактов», из которой эта запись. */
  get sessionId(): string {
    return this.state.sessionId;
  }

  get personId(): string {
    return this.state.personId;
  }

  /** Работал ли этот человек; он же — автор записи. */
  isBy(personId: string): boolean {
    return this.state.personId === personId;
  }

  get isHidden(): boolean {
    return this.state.hiddenAt !== undefined;
  }

  /** Записано или поправлено в этот момент или позже. */
  isRecordedSince(at: Timestamp): boolean {
    const { createdAt, retimedAt = createdAt } = this.state;
    return Math.max(createdAt, retimedAt) >= at;
  }

  /** Когда шла работа — человека или агента. */
  turns(): readonly Span[] {
    return this.state.turns.map(({ startedAt, endedAt }) => ({
      from: startedAt,
      to: endedAt,
    }));
  }

  /**
   * Время человека по репликам: до следующей в той же сессии, но не дольше 15
   * минут. Единственная реплика сессии времени не даёт.
   */
  replies(): readonly ReplySpan[] {
    return this.state.turns.flatMap(
      ({ startedAt: from, nextReplyAt, reply, onlyReply }) => {
        if (!reply || onlyReply) return [];
        const limit = from + REPLY_MS;
        const to = Math.min(nextReplyAt ?? limit, limit);
        return [{ from, to, remote: reply === 'channel' }];
      },
    );
  }

  /** Время, которое запись занимает: по нему её находят для сводки. */
  get busy(): Span {
    const spans = [...this.turns(), ...this.replies()];
    return {
      from: Math.min(...spans.map(({ from }) => from)),
      to: Math.max(...spans.map(({ to }) => to)),
    };
  }

  /** Стирает текст; время, след и счёт вырезанного остаются. */
  hide(at: Timestamp): Result<void, never> {
    if (this.isHidden) return ok();
    return this.change(at, (draft) => {
      delete draft.text;
      draft.hiddenAt = at;
      return ok();
    });
  }

  /** «Артефакты» поправили время ходов; то же время — ничего не меняется. */
  retimed(turns: readonly Turn[], at: Timestamp): Result<void, never> {
    if (timeOf(turns) === timeOf(this.state.turns)) return ok();
    return this.change(at, (draft) => {
      draft.turns = [...turns];
      draft.retimedAt = at;
      return ok();
    });
  }

  /** Конец последнего хода: по нему запись относят к промежутку. */
  get endedAt(): Timestamp {
    return Math.max(...this.state.turns.map(({ endedAt }) => endedAt));
  }

  get startedAt(): Timestamp {
    return Math.min(...this.state.turns.map(({ startedAt }) => startedAt));
  }

  /** Тема та же; у записи без текста темы нет. */
  isAbout(topic: string): boolean {
    const { text } = this.state;
    return text !== undefined && new ComparedName(topic).isSame(text.topic);
  }

  /** Что запись говорит в теме; без текста — ничего. */
  told() {
    const { uuid: workId, projectId, text, stage } = this.state;
    if (!text) return undefined;
    const { topic, phrase, blocker } = text;
    const { endedAt } = this;
    const work = { workId, projectId, endedAt, phrase, stage };
    return { topic, blocker, work };
  }

  /** Строка списка: без ходов и подробностей. */
  summary() {
    const { uuid, personId, agent, stage, text, cut, createdAt, hiddenAt } =
      this.state;
    return {
      workId: uuid,
      personId,
      agent,
      stage,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      text: text && {
        topic: text.topic,
        phrase: text.phrase,
        blocker: text.blocker,
      },
      cut: [...cut],
      recordedAt: createdAt,
      hiddenAt,
    };
  }

  /** Вся запись — без ходов: их время считает `WorkTime`. */
  details() {
    const { projectId, text, model, parsedAt, retimedAt } = this.state;
    return {
      ...this.summary(),
      projectId,
      text,
      model,
      parsedAt,
      retimedAt,
    };
  }
}

const timeOf = (turns: readonly Turn[]) =>
  turns
    .map((turn) =>
      [
        turn.startedAt,
        turn.endedAt,
        turn.nextReplyAt,
        turn.reply,
        turn.onlyReply,
      ].join(),
    )
    .join(';');
