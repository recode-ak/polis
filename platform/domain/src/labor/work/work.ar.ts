import { ComparedName } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type BaseEntityFields,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { WorkState } from './work.state';

export const WorkArDef = AggregateDef.define({
  name: 'work',
  label: 'Запись работы',
  description:
    'Что сделал человек с агентом за один кусок сессии: когда, по какому проекту, тема, что изменилось и что мешает — словами модели. Появляется сама, когда сессия затихла; второй записи о том же куске не бывает.',
  state: WorkState,
  events: {},
  errors: {},
});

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

  /** Конец последнего хода: по нему запись относят к промежутку. */
  get endedAt(): Timestamp {
    return Math.max(...this.state.turns.map(({ endedAt }) => endedAt));
  }

  /** Тема та же; у записи без текста темы нет. */
  isAbout(topic: string): boolean {
    const { text } = this.state;
    return text !== undefined && new ComparedName(topic).isSame(text.topic);
  }

  /** Строка списка: без ходов и подробностей. */
  summary() {
    const { uuid, personId, agent, turns, text, cut, createdAt } = this.state;
    return {
      workId: uuid,
      personId,
      agent,
      startedAt: Math.min(...turns.map(({ startedAt }) => startedAt)),
      endedAt: this.endedAt,
      text: text && {
        topic: text.topic,
        phrase: text.phrase,
        blocker: text.blocker,
      },
      cut: [...cut],
      recordedAt: createdAt,
    };
  }
}
