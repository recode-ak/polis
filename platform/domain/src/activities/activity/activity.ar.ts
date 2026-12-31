import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type * as v from 'valibot';
import { ActivityErrors } from './activity.errors';
import {
  ActivityState,
  type Closed,
  type EditActivityInput,
  type MarkActivityInput,
  PEOPLE_MAX,
  type Person,
  type PersonView,
} from './activity.state';

export const ActivityArDef = AggregateDef.define({
  name: 'activity',
  label: 'Мероприятие',
  description:
    'Занятие, смена, проверка работы — всё, куда позвали людей: кого и в какой роли, кто взялся, сделал или отказался, чем кончилось. Id даёт приложение, и повтор второго не заводит. Прежние отметки не стираются. Кончается один раз. Событий и вестей нет: каждую перемену делает само приложение.',
  state: ActivityState,
  events: {},
  errors: ActivityErrors,
});

/** Новое мероприятие, как его назвало приложение; пределы сверил вход операции. */
export type OpenActivity = Pick<
  ActivityState,
  | 'uuid'
  | 'app'
  | 'about'
  | 'polisId'
  | 'kind'
  | 'title'
  | 'text'
  | 'link'
  | 'dueAt'
  | 'refs'
> & { readonly people: readonly Invited[] };

/** Кого зовут и в какой роли. */
type Invited = Pick<Person, 'personId' | 'as'>;
/** Когда и чьими руками; `by` нет — само приложение. */
type Signed = { readonly at: Timestamp; readonly by?: string | undefined };
export type Marking = Omit<
  v.InferOutput<typeof MarkActivityInput>,
  'activityId'
>;
export type Editing = Omit<
  v.InferOutput<typeof EditActivityInput>,
  'activityId'
>;
/** Что стало; человека в списке нет — сказать о нём нечего. */
export type Marked = Partial<Pick<PersonView, 'state' | 'since' | 'answer'>> & {
  readonly changed: boolean;
};
type Marks = Person['marks'];

const signed = ({ at, by }: Signed) => ({ at, ...(by && { by }) });

export class ActivityAr extends Aggregate<typeof ActivityArDef> {
  private constructor(state: ActivityState) {
    super(ActivityArDef, state);
  }

  /** Вправе ли приложение и открыт ли полис, сверила операция. */
  static create(
    { uuid, people, ...said }: OpenActivity,
    { at, by }: Signed,
  ): Result<ActivityAr, never> {
    return ok(
      new ActivityAr({
        ...ActivityAr.newState(uuid, at),
        ...said,
        openedAt: at,
        ...(by && { openedBy: by }),
        people: people.map((each) => invitedNow(each, { at, by })),
      }),
    );
  }

  static restore(snapshot: ActivityState): ActivityAr {
    return new ActivityAr(snapshot);
  }

  get app(): string {
    return this.state.app;
  }

  get polisId(): string {
    return this.state.polisId;
  }

  get about(): ActivityState['about'] {
    return this.state.about;
  }

  get kind(): string {
    return this.state.kind;
  }

  get openedAt(): Timestamp {
    return this.state.openedAt;
  }

  get openedBy(): string | undefined {
    return this.state.openedBy;
  }

  /** Чем кончилось; нет — открыто. */
  get closed(): Closed | undefined {
    return this.state.closed;
  }

  /** Люди вместе с тем, где каждый сейчас. */
  get people(): readonly PersonView[] {
    return this.state.people.map(viewOf);
  }

  /** Мероприятие целиком — для ответов. */
  details() {
    const { uuid, app, about, polisId, kind, title } = this.state;
    const { text, link, dueAt, refs } = this.state;
    const { openedAt, openedBy, previous, closed } = this.state;
    return {
      ...{ activityId: uuid, app, about, polisId, kind, title },
      ...{ text, link, dueAt, refs, openedAt, openedBy },
      ...{ people: [...this.people], previous, closed },
    };
  }

  /** То же ли это мероприятие, что заводят ещё раз; прочее не сверяется. */
  isSame({
    app,
    about,
    kind,
  }: {
    readonly app: string | undefined;
    readonly about: ActivityState['about'];
    readonly kind: string;
  }): boolean {
    const mine = this.state;
    return (
      mine.app === app &&
      mine.about.kind === about.kind &&
      mine.about.id === about.id &&
      mine.kind === kind
    );
  }

  /** `false` — всё уже так; иначе прежнее уходит в `previous`. */
  edit(
    said: Editing,
    now: Signed,
  ): Result<boolean, ErrorOf<typeof ActivityErrors.CLOSED>> {
    const open = this.ensureOpen();
    if (!open.ok) return open;
    const was = editedOf(this.state);
    const next = editedOf({
      title: said.title ?? was.title,
      text: said.text === undefined ? was.text : said.text,
      dueAt: said.dueAt === undefined ? was.dueAt : said.dueAt,
    });
    const isSame =
      next.title === was.title &&
      next.text === was.text &&
      next.dueAt === was.dueAt;
    if (isSame) return ok(false);
    return this.change(now.at, (draft) => {
      const { at: until, by } = now;
      const before = { ...was, until, ...(by && { by }) };
      draft.previous = [...(draft.previous ?? []), before];
      delete draft.text;
      delete draft.dueAt;
      Object.assign(draft, next);
      return ok(true);
    });
  }

  /** Зовёт тех, кого в списке нет, и возвращает их; прочих не трогает. */
  invite(
    people: readonly Invited[],
    now: Signed,
  ): Result<
    string[],
    | ErrorOf<typeof ActivityErrors.CLOSED>
    | ErrorOf<typeof ActivityErrors.TOO_MANY>
  > {
    const open = this.ensureOpen();
    if (!open.ok) return open;
    const added = people.filter(({ personId }) => !this.personOf(personId));
    if (added.length === 0) return ok([]);
    if (!this.hasRoomFor(added.length)) return ActivityErrors.TOO_MANY.err();
    return this.change(now.at, (draft) => {
      draft.people.push(...added.map((each) => invitedNow(each, now)));
      return ok(added.map(({ personId }) => personId));
    });
  }

  /**
   * Отметка человека. Когда она что-то меняет, говорит `isNews`; не меняет —
   * ответ о том, что есть. Взявшего или сделавшего незваного добавляет в список.
   */
  mark(
    { personId, as, ...said }: Marking,
    now: Signed,
  ): Result<
    Marked,
    | ErrorOf<typeof ActivityErrors.CLOSED>
    | ErrorOf<typeof ActivityErrors.ROLE_NEEDED>
    | ErrorOf<typeof ActivityErrors.TOO_MANY>
  > {
    const open = this.ensureOpen();
    if (!open.ok) return open;
    const { state, answer } = said;
    const { by } = now;
    const at = Math.min(said.at ?? now.at, now.at);
    const known = this.personOf(personId);
    if (known) {
      // Сказал «меня не было» — дальше отмечает себя только он сам.
      const isHis = known.marks.at(-1)?.state !== 'absent' || by === personId;
      if (!isHis || !isNews(known.marks, { state, answer, at })) {
        return ok({ changed: false, ...standing(known) });
      }
    }
    if (!known) {
      if (state === 'again' || state === 'declined') {
        return ok({ changed: false });
      }
      if (!as) return ActivityErrors.ROLE_NEEDED.err({ personId });
      if (!this.hasRoomFor(1)) return ActivityErrors.TOO_MANY.err();
    }
    return this.change(now.at, (draft) => {
      if (as && !known) draft.people.push({ personId, as, marks: [] });
      const person = draft.people.find((each) => each.personId === personId);
      if (!person) return ok({ changed: false });
      const last = person.marks.at(-1);
      if (last && isLateAnswer(last, state)) {
        // Ответ дочитали после «Сделано»: отметка та же, и чья была, та и есть.
        Object.assign(last, { at, answer });
      } else {
        const mark = { state, ...(answer && { answer }) };
        person.marks.push({ ...mark, ...signed({ at, by }) });
      }
      return ok({ changed: true, ...standing(person) });
    });
  }

  /**
   * «Меня не было»: последнее «сделал» поставил не он сам, и в счёт оно не
   * пойдёт. Можно и после конца. `false` — уже сказал.
   */
  sayAbsent({
    at,
    by,
  }: Signed & { readonly by: string }): Result<
    boolean,
    ErrorOf<typeof ActivityErrors.NOT_MARKED>
  > {
    const marks = this.personOf(by)?.marks ?? [];
    if (marks.at(-1)?.state === 'absent') return ok(false);
    const done = marks.findLast((each) => each.state === 'done');
    if (!done || done.by === by) return ActivityErrors.NOT_MARKED.err();
    return this.change(at, (draft) => {
      const person = draft.people.find((each) => each.personId === by);
      person?.marks.push({ state: 'absent', at, by });
      return ok(true);
    });
  }

  /** `false` — уже кончилось: верен первый исход. */
  close(
    { outcome, reason }: Pick<Closed, 'outcome' | 'reason'>,
    now: Signed,
  ): Result<boolean, never> {
    if (this.closed) return ok(false);
    return this.change(now.at, (draft) => {
      draft.closed = { outcome, ...signed(now), ...(reason && { reason }) };
      return ok(true);
    });
  }

  private ensureOpen(): Result<void, ErrorOf<typeof ActivityErrors.CLOSED>> {
    const { closed } = this;
    return closed
      ? ActivityErrors.CLOSED.err({ outcome: closed.outcome, at: closed.at })
      : ok();
  }

  private personOf(personId: string): Person | undefined {
    return this.state.people.find((each) => each.personId === personId);
  }

  private hasRoomFor(count: number): boolean {
    return this.state.people.length + count <= PEOPLE_MAX;
  }
}

/** То, что правят; снятого поля в записи нет вовсе. */
const editedOf = ({
  title,
  text,
  dueAt,
}: {
  readonly title: string;
  readonly text?: string | null | undefined;
  readonly dueAt?: Timestamp | null | undefined;
}): Pick<ActivityState, 'title' | 'text' | 'dueAt'> => ({
  title,
  ...(typeof text === 'string' && { text }),
  ...(typeof dueAt === 'number' && { dueAt }),
});

const invitedNow = ({ personId, as }: Invited, now: Signed): Person => ({
  ...{ personId, as, invited: signed(now), marks: [] },
});

/** Где человек сейчас: последняя отметка, а нет её — приглашение. */
function standing({ invited, marks }: Person) {
  const last = marks.at(-1);
  // Без приглашения в список попадают только с отметкой.
  if (!last) return { state: 'invited' as const, since: invited?.at ?? 0 };
  const { state, at: since, answer } = last;
  return { state, since, ...(answer && { answer }) };
}

function viewOf(person: Person): PersonView {
  const { personId, as, invited, marks } = person;
  return {
    ...{ personId, as },
    ...(invited && { invitedAt: invited.at }),
    ...(invited?.by && { invitedBy: invited.by }),
    ...standing(person),
    marks: [...marks],
  };
}

/** «Сделано» уже стоит без ответа: пришедший ответ — его. */
const isLateAnswer = (last: Marks[number], state: Marking['state']) =>
  state === 'done' && last.state === 'done' && !last.answer;

/** Меняет ли что-то такая отметка: таблица — в договоре `markActivity`. */
function isNews(
  marks: Marks,
  { state, answer, at }: Pick<Marking, 'state' | 'answer'> & { at: Timestamp },
): boolean {
  const last = marks.at(-1);
  const now = last?.state ?? 'invited';
  switch (state) {
    case 'taken':
      return now === 'invited' || now === 'declined';
    case 'declined':
      return now === 'invited' || now === 'taken' || now === 'again';
    case 'again':
      return last?.state === 'done' && at >= last.at;
    case 'done': {
      const isStale = marks.some(
        (each) =>
          at < each.at &&
          (each.state === 'again' || (each.state === 'done' && each.answer)),
      );
      if (isStale) return false;
      if (last?.state !== 'done') return true;
      return answer !== undefined && answer.code !== last.answer?.code;
    }
  }
}
