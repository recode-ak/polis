import type { NoteVo, TurnVo } from './session.state';

/** Работа сессии, которой ещё нет в кусках: станет одним куском. */
export type SessionWork = {
  readonly projectId: string;
  readonly turns: readonly TurnVo[];
  /** Запись агента, которой эта работа кончилась; нет — проект по каталогу. */
  readonly note?: NoteVo;
  /** С какого времени ждёт: у записей подряд оно общее, режут их вместе. */
  readonly from: number;
};

type NotedTurn = TurnVo & { readonly note: NoteVo };

const isNoted = (turn: TurnVo): turn is NotedTurn => turn.note !== undefined;

/** Агент ничего не делал — только говорил или записывал. */
const isIdle = ({ touched, elsewhere }: TurnVo) => !touched && !elsewhere;

/**
 * Делит ходы на работы. Запись агента забирает всё от прошлой записи до себя, и
 * у помощников; остальное — по каталогу. Порядок — по концу хода: помощник,
 * который ещё работал, в запись не вошёл.
 */
export function sessionWorks(turns: readonly TurnVo[]): readonly SessionWork[] {
  const batches: NotedBatch[] = [];
  /** Ходы после последней записи. */
  let free: TurnVo[] = [];
  for (const turn of turns.toSorted((a, b) => a.endedAt - b.endedAt)) {
    const last = batches.at(-1);
    if (isNoted(turn)) {
      if (last?.goesOn(free, turn)) last.add(free, turn);
      else batches.push(new NotedBatch(free, turn));
      free = [];
    } else if (last && free.length === 0 && !turn.reply && isIdle(turn)) {
      // «Готово, записал» — слова о той же работе, а не начало новой.
      last.close(turn);
    } else {
      free.push(turn);
    }
  }
  // «Спасибо», «ок» после последней записи — тоже к ней, до новой работы.
  const talk = free.findIndex(({ touched }) => touched);
  const last = batches.at(-1);
  if (last) {
    const closing = free.splice(0, talk < 0 ? free.length : talk);
    for (const turn of closing) last.close(turn);
  }

  const shared = batches.map((batch) => batch.share());
  const left = [...shared.flatMap(({ left }) => left), ...free];
  return [
    ...shared.flatMap(({ works }) => works),
    ...[...Map.groupBy(left, ({ projectId }) => projectId)].map(
      ([projectId, own]) => ({ projectId, turns: own, from: startOf(own) }),
    ),
  ];
}

const startOf = (turns: readonly TurnVo[]) =>
  Math.min(...turns.map(({ startedAt }) => startedAt));

/** Записи подряд и ходы, которые они забрали; одна запись — тоже пачка. */
class NotedBatch {
  /** По проекту, в порядке записей; у проекта верна последняя. */
  private readonly notes = new Map<string, NoteVo>();
  private readonly turns: TurnVo[] = [];
  /** Что сказано уже после записей. */
  private readonly closing: TurnVo[] = [];

  constructor(
    before: readonly TurnVo[],
    private readonly opening: NotedTurn,
  ) {
    this.add(before, opening);
  }

  /**
   * Продолжает ли запись эту пачку. Того же проекта — поправка: между ними
   * агент ничего не делал. Другого — ни реплики, ни работы с файлами.
   */
  goesOn(before: readonly TurnVo[], turn: NotedTurn): boolean {
    const between = [...before, turn];
    return this.notes.has(turn.note.projectId)
      ? between.every(isIdle)
      : between.every(({ reply, touched }) => !reply && !touched);
  }

  add(before: readonly TurnVo[], turn: NotedTurn): void {
    this.notes.set(turn.note.projectId, turn.note);
    this.turns.push(...before, turn);
  }

  close(turn: TurnVo): void {
    this.closing.push(turn);
  }

  /** Работы по записям и ходы, которые остались своим проектам. */
  share(): { works: readonly SessionWork[]; left: readonly TurnVo[] } {
    const owned = new Map<string, TurnVo[]>(
      [...this.notes.keys()].map((id) => [id, []]),
    );
    const left: TurnVo[] = [];
    for (const turn of this.turns) {
      const owner = this.ownerOf(turn);
      (owner === undefined ? left : (owned.get(owner) ?? left)).push(turn);
    }
    // Первая без ходов: её ход каталог отдал другой записи — у той есть и свой.
    const own = [...owned.values()];
    if (own[0]?.length === 0) {
      const spare = own.find((turns) => turns.includes(this.opening))?.pop();
      if (spare) own[0].push(spare);
    }
    own.at(-1)?.push(...this.closing);
    const from = startOf(this.turns);
    const works = [...this.notes].map(([projectId, note]) => ({
      ...{ projectId, note, from },
      turns: owned.get(projectId) ?? [],
    }));
    return { works, left };
  }

  /**
   * Ход — той записи, чей проект назвал каталог; остальное — первой, если
   * проект она назвала сама. Иначе ход остаётся проекту каталога, кроме хода с
   * записью: без него она пропала бы.
   */
  private ownerOf(turn: TurnVo): string | undefined {
    const { reply, touched, note, projectId } = turn;
    // Запись вслед за другой: своей работы в ходе нет, он только её.
    if (note && turn !== this.opening && !reply && !touched) {
      return note.projectId;
    }
    if (this.notes.has(projectId)) return projectId;
    if (note) return note.projectId;
    const [first] = this.notes;
    return first?.[1].explicit ? first[0] : undefined;
  }
}
