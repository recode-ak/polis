import { daysIn } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { TrapErrors } from './trap.errors';
import { type FoundTrapVo, MAX_SYMPTOMS, TrapState } from './trap.state';

export const TrapArDef = AggregateDef.define({
  name: 'trap',
  label: 'Ловушка',
  description:
    'Ошибка, на которую агент уже налетал: симптомы, причина, решение. Записывает, правит и помечает устаревшей любой агент. Устаревшая не удаляется: из поиска уходит, по номеру открывается; поправили — снова действует. Общая: ни полису, ни проекту не принадлежит. Событий нет, прежних редакций в записи нет.',
  state: TrapState,
  events: {},
  errors: TrapErrors,
});

/** Слова ловушки, уже очищенные. */
export type TrapWords = Pick<TrapState, 'title' | 'symptoms' | 'cause' | 'fix'>;

type CreateTrap = TrapWords & { readonly uuid: string; readonly by: string };

/** Номер — день записи и конец id: `K-20261229-7f3a`. */
const numberOf = (uuid: string, at: Timestamp): string =>
  `K-${daysIn('UTC')(at).replaceAll('-', '')}-${uuid.slice(-4)}`;

export class TrapAr extends Aggregate<typeof TrapArDef> {
  private constructor(state: TrapState) {
    super(TrapArDef, state);
  }

  static create(
    { uuid, by, title, symptoms, cause, fix }: CreateTrap,
    at: Timestamp,
  ): Result<TrapAr, never> {
    return ok(
      new TrapAr({
        ...TrapAr.newState(uuid, at),
        no: numberOf(uuid, at),
        ...{ title, cause, fix },
        symptoms: [...new Set(symptoms)],
        recorded: { by, at },
        opened: { count: 0 },
      }),
    );
  }

  static restore(snapshot: TrapState): TrapAr {
    return new TrapAr(snapshot);
  }

  get no(): string {
    return this.state.no;
  }

  get title(): string {
    return this.state.title;
  }

  get symptoms(): readonly string[] {
    return this.state.symptoms;
  }

  get isOutdated(): boolean {
    return this.state.outdated !== undefined;
  }

  /** Как показать в списке. */
  get found(): FoundTrapVo {
    const { no, title, fix } = this.state;
    return { no, title, fix };
  }

  /** Всё о ловушке; люди — номерами. */
  get whole(): TrapWords &
    Pick<TrapState, 'no' | 'recorded' | 'edited' | 'outdated' | 'opened'> {
    const { no, title, symptoms, cause, fix } = this.state;
    const { recorded, edited, outdated, opened } = this.state;
    return {
      ...{ no, title, symptoms, cause, fix },
      ...{ recorded, edited, outdated, opened },
    };
  }

  /** Симптомы добавляются, остальное заменяется; устаревшая снова действует. */
  edit(
    { symptoms = [], ...words }: Partial<TrapWords>,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof TrapErrors.TOO_MANY_SYMPTOMS>> {
    const all = [...new Set([...this.state.symptoms, ...symptoms])];
    if (symptoms.length > 0 && all.length > MAX_SYMPTOMS) {
      return TrapErrors.TOO_MANY_SYMPTOMS.err();
    }
    return this.change(at, (draft) => {
      draft.title = words.title ?? draft.title;
      draft.cause = words.cause ?? draft.cause;
      draft.fix = words.fix ?? draft.fix;
      draft.symptoms = all;
      draft.edited = { by, at };
      draft.outdated = undefined;
      return ok();
    });
  }

  /** Из поиска уходит; помеченную второй раз объясняют последние слова. */
  outdate(why: string, by: string, at: Timestamp): Result<void, never> {
    return this.change(at, (draft) => {
      draft.outdated = { why, by, at };
      return ok();
    });
  }

  /** Счёт открытий — единственная мера, пользуются ли ловушкой. */
  open(at: Timestamp): Result<void, never> {
    return this.change(at, (draft) => {
      draft.opened = { count: draft.opened.count + 1, at };
      return ok();
    });
  }
}
