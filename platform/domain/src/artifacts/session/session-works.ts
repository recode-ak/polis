import type { ChunkNoteVo, NoteVo, TurnVo } from './session.state';

/** Работа сессии, которой ещё нет в кусках: станет одним куском. */
export type SessionWork = {
  readonly projectId: string;
  readonly turns: readonly TurnVo[];
  /** Запись агента, которой эта работа кончилась; нет — проект по каталогу. */
  readonly note?: ChunkNoteVo;
  /** С какого времени ждёт: у записей подряд оно общее, режут их вместе. */
  readonly from: number;
  /** Когда polis взял последнюю из записей подряд. */
  readonly takenAt?: number;
};

/** Короче этого работа после записи — её хвост: коммит, отправка. */
const TAIL_MS = 5 * 60_000;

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
    } else if (last?.isTail(free, turn)) {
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
  /** По проекту, в порядке первых записей; у проекта их бывает несколько. */
  private notes = new Map<string, readonly NoteVo[]>();
  /** Проект, названный по ошибке, → верный. */
  private readonly moved = new Map<string, string>();
  private readonly turns: TurnVo[] = [];
  /** Что было уже после записей. */
  private readonly closing: TurnVo[] = [];
  private last: NotedTurn;

  constructor(
    before: readonly TurnVo[],
    private readonly opening: NotedTurn,
  ) {
    this.last = opening;
    this.add(before, opening);
  }

  /**
   * Продолжает ли запись эту пачку. Того же проекта — если между ними агент
   * ничего не делал: поправка это или второе дело, он не говорит. Другого —
   * если не было ни реплики, ни работы с файлами.
   */
  goesOn(before: readonly TurnVo[], turn: NotedTurn): boolean {
    const between = [...before, turn];
    return this.notes.has(turn.note.projectId)
      ? between.every(isIdle)
      : between.every(({ reply, touched }) => !reply && !touched);
  }

  add(before: readonly TurnVo[], turn: NotedTurn): void {
    const { note } = turn;
    const { note: prev } = this.last;
    const isSame = prev.text === note.text && prev.projectId !== note.projectId;
    const isMove =
      isSame && [...before, turn].every((one) => !one.reply && isIdle(one));
    if (isMove) this.move(prev, note);
    else this.say(note);
    this.turns.push(...before, turn);
    this.last = turn;
  }

  private say(note: NoteVo): void {
    const said = this.notes.get(note.projectId) ?? [];
    this.notes.set(note.projectId, [...said, note]);
    this.moved.delete(note.projectId);
  }

  /**
   * Та же фраза с другим проектом — прежний назвали по ошибке: запись переходит
   * вместе с работой и помехой, а стадия была того проекта.
   */
  private move(wrong: NoteVo, note: NoteVo): void {
    const rest = this.notes.get(wrong.projectId)?.slice(0, -1) ?? [];
    this.say({ ...note, blocker: note.blocker ?? wrong.blocker });
    if (rest.length > 0) {
      this.notes.set(wrong.projectId, rest);
      return;
    }
    // Место прежней — новой: первой записи достаётся ничьё.
    const { projectId: id } = note;
    const own = this.notes.get(id) ?? [];
    this.notes = new Map(
      [...this.notes].map(([key, said]) =>
        key === wrong.projectId ? [id, own] : [key, said],
      ),
    );
    this.moved.set(wrong.projectId, id);
  }

  /** Проект, а названный по ошибке — тот, что назвали вместо него. */
  private actual(projectId: string): string {
    const next = this.moved.get(projectId);
    return next === undefined ? projectId : this.actual(next);
  }

  /**
   * Хвост записи: без новой реплики агент договаривал — «готово, записал» — или
   * недолго работал. Файлы другого проекта — уже не хвост. `free` — ходы между
   * ними: бывают у помощника, который начал раньше записи.
   */
  isTail(free: readonly TurnVo[], turn: TurnVo): boolean {
    if ([...free, turn].some(({ reply }) => reply)) return false;
    if (isIdle(turn)) return free.length === 0;
    const { endedAt: at } = this.last;
    const isShort = turn.startedAt >= at && turn.endedAt - at < TAIL_MS;
    return isShort && (!turn.touched || this.ownerOf(turn) !== undefined);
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
    const [first, ...others] = owned.values();
    if (first?.length === 0) {
      const spare = others.find((own) => own.includes(this.opening))?.pop();
      if (spare) first.push(spare);
    }
    for (const turn of this.closing) {
      const own = turn.touched
        ? owned.get(this.actual(turn.projectId))
        : undefined;
      (own ?? owned.get(this.last.note.projectId))?.push(turn);
    }
    const from = startOf(this.turns);
    const { takenAt } = this.last.note;
    const works = [...this.notes].map(([projectId, notes]) => ({
      ...{ projectId, note: summed(notes), from, takenAt },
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
    const { reply, touched, note } = turn;
    const projectId = this.actual(turn.projectId);
    const notedId = note && this.actual(note.projectId);
    // Запись вслед за другой: своей работы в ходе нет, он только её.
    if (notedId && turn !== this.opening && !reply && !touched) return notedId;
    if (this.notes.has(projectId)) return projectId;
    if (notedId) return notedId;
    const [first] = this.notes;
    return first?.[1].some(({ explicit }) => explicit) ? first[0] : undefined;
  }
}

/**
 * Записи одного проекта — одной: фразы все, стадия — названная последней,
 * помеха — из последней фразы. Повтор слово в слово — та же фраза: место у неё
 * последнее, а о чём он молчит, остаётся прежним.
 */
function summed(notes: readonly NoteVo[]): ChunkNoteVo {
  const phrases = new Map<string, string | undefined>();
  let stage: number | undefined;
  for (const { text, blocker = phrases.get(text), ...note } of notes) {
    phrases.delete(text);
    phrases.set(text, blocker);
    stage = note.stage ?? stage;
  }
  const blocker = [...phrases.values()].at(-1);
  return {
    texts: [...phrases.keys()],
    ...(stage !== undefined && { stage }),
    ...(blocker && { blocker }),
  };
}
