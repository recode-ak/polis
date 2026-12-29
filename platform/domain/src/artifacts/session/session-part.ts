import { type CutVo, TextCleaning } from '@polis/kernel';
import type { ProjectDirs } from './project-dirs';
import type { SessionAgent, TurnVo } from './session.state';
import type {
  PathAction,
  ReadPart,
  SaidNote,
  SaidReply,
  SessionLine,
} from './session-part.types';
import { turnPlaces } from './turn-project';

/** Дольше этого молчат — ход кончился, а файл затих. */
export const QUIET_MS = 15 * 60_000;

/** Ход, как он лежит в файле: слова не очищены, проект не назван. */
export type RawTurn = {
  /** Байт файла, с которого ход начинается. */
  readonly offset: number;
  readonly line: string;
  readonly startedAt: number;
  readonly reply?: SaidReply;
  readonly answers: string[];
  readonly actions: PathAction[];
  endedAt: number;
  nextReplyAt?: number;
  elsewhere?: true;
  /** Запись, которой ход кончился. */
  note?: SaidNote;
  /** Ход пришёл в прошлых частях: реплика и первые ответы уже очищены. */
  readonly clean?: { readonly answers: number; readonly cut: CutVo[] };
};

/**
 * Незаконченный ход файла — то, что сервер помнит между частями, чтобы его не
 * слали заново. Чей он, ещё неизвестно, поэтому слова уже очищены, а на диск
 * он не попадает.
 */
export type OpenTurn = {
  /** Байт, докуда файл записан: отсюда ход перечитают, если память потеряна. */
  readonly kept: number;
  /** Байт, докуда файл прочитан: отсюда ждём следующую часть. */
  readonly next: number;
  readonly launch?: string;
  /** Сколько битых строк между `kept` и `next`. */
  readonly broken: number;
  /** Нет — в этих строках ход ещё не начался. */
  readonly turn?: RawTurn;
};

/** Ход, его проект по каталогу и по записи агента. */
export type PlacedTurn = {
  readonly turn: RawTurn;
  /** `undefined` — ход вне открытых проектов polis. */
  readonly projectId: string | undefined;
  /** Проект записи, которой ход кончился. */
  readonly notedId: string | undefined;
  /** Трогал ли ход файлы проекта; вне проектов, но с записью — любые. */
  readonly touched: boolean;
  /** Делал ли агент и то, чего по файлам проекта не видно. */
  readonly elsewhere: boolean;
};

/**
 * Кончается ли этой репликой час человека, начатый ходом: сказана она после
 * него и раньше, чем через 15 минут.
 */
export const isHourEnd = (
  {
    reply,
    nextReplyAt,
    startedAt,
  }: Pick<RawTurn, 'nextReplyAt' | 'startedAt'> & {
    readonly reply?: unknown;
  },
  next: number,
): boolean =>
  reply !== undefined &&
  nextReplyAt === undefined &&
  startedAt <= next &&
  next - startedAt < QUIET_MS;

/** Ключ хода: у копии сессии он тот же, что у оригинала. */
export const turnKey = (
  agent: SessionAgent,
  turn: { readonly line: string; readonly startedAt: number },
) => `${agent}:${turn.line}:${turn.startedAt}`;

type PartSpec = {
  readonly agent: SessionAgent;
  readonly file: string;
  /** Байт файла, с которого часть начинается. */
  readonly from: number;
  readonly read: ReadPart;
  readonly dirs: ProjectDirs;
  /** Что сервер помнит о незаконченном ходе этого файла. */
  readonly open?: OpenTurn;
};

/**
 * Часть файла сессии, поделённая на ходы. Ход кончает следующая реплика,
 * пауза или запись агента; чем кончится последний, эта часть ещё не знает.
 * Начинается там, где кончается память сервера, — продолжает незаконченный ход.
 */
export class SessionPart {
  private readonly turns: readonly RawTurn[];
  private readonly resumed: OpenTurn | undefined;

  constructor(private readonly spec: PartSpec) {
    const { open, from, read } = spec;
    this.resumed = open?.next === from ? open : undefined;
    this.turns = split(read.lines, from, this.resumed?.turn);
  }

  get file(): string {
    return this.spec.file;
  }

  /** Названные проекты, которых среди открытых нет. */
  get unknown(): readonly string[] {
    const { dirs, read } = this.spec;
    const noted = read.lines.flatMap(({ notes = [] }) =>
      notes.map(({ project }) => project),
    );
    const lost = noted.filter((name) => !dirs.isKnown(name));
    return [...new Set([...dirs.unknown(), ...lost])];
  }

  /** Байт файла, с которого часть начинается вместе с тем, что помнит сервер. */
  get start(): number {
    return this.resumed?.kept ?? this.spec.from;
  }

  /** Байт файла, где часть кончилась. */
  get end(): number {
    return this.spec.from + this.spec.read.end;
  }

  /**
   * Чьим считать файл, записанный до `kept`, пока законченного хода в нём нет:
   * проект прошлого хода, у начала файла — каталога запуска. Ни хода, ни
   * записанного — сессию только открыли, и она ничья.
   */
  projectBefore(
    kept: number,
    lastProjectId: string | undefined,
  ): string | undefined {
    const isOpened = this.turns.length > 0 || kept > 0;
    if (this.start > 0 || !isOpened) return lastProjectId;
    return this.spec.dirs.projectOf(this.launchPlace());
  }

  /** Откуда слать дальше, если файл записан до `kept`. */
  nextAfter(kept: number): number {
    const { open } = this.spec;
    return open?.kept === kept ? open.next : kept;
  }

  /**
   * Что помнить до следующей части, если файл записан до `kept`; `undefined` —
   * записано всё.
   */
  rest(kept: number): OpenTurn | undefined {
    if (kept === this.end) return undefined;
    const turn = this.turns.at(-1);
    return {
      kept,
      next: this.end,
      launch: this.launch,
      broken: this.brokenIn(kept, this.end),
      turn: turn && remembered(turn),
    };
  }

  /** Ключи всех ходов части: по ним ищут уже принятые. */
  turnKeys(): readonly string[] {
    return this.turns.map((turn) => turnKey(this.spec.agent, turn));
  }

  /**
   * Законченные ходы. Последний закончен, если файл затих — `quiet` — или ход
   * кончился записью: её слова на диске сразу, в памяти их не потерять.
   * `kept` — докуда файл этим принят. Ходов нет вовсе — тишина принимает и
   * такие строки, но не раньше, чем назван каталог запуска: он нужен первому
   * ходу.
   */
  finished(
    quiet: boolean,
    lastProjectId: string | undefined,
  ): {
    readonly turns: readonly PlacedTurn[];
    readonly kept: number;
    readonly broken: number;
  } {
    const { start } = this;
    const isDone = quiet || this.turns.at(-1)?.note !== undefined;
    const done = isDone ? this.turns : this.turns.slice(0, -1);
    const isPlaced = start > 0 || this.launch !== undefined;
    if (done.length === 0 && !(quiet && isPlaced)) {
      return { turns: [], kept: start, broken: 0 };
    }
    const kept = this.turns[done.length]?.offset ?? this.end;
    return {
      turns: this.placed(done, lastProjectId),
      kept,
      broken: this.brokenIn(start, kept),
    };
  }

  private get launch(): string | undefined {
    return this.resumed?.launch ?? this.spec.read.launch;
  }

  /** Место каталога запуска — на миг первого хода, а нет его — сейчас. */
  private launchPlace(): string | null {
    const at = this.turns[0]?.startedAt ?? Number.POSITIVE_INFINITY;
    return this.spec.dirs.placeOf(this.launch ?? '', at);
  }

  /** Место до первого хода части; проект прошлого уже закрыли — где запустили. */
  private placeBefore(lastProjectId: string | undefined): string | null {
    if (this.start === 0) return this.launchPlace();
    if (lastProjectId === undefined) return null;
    return this.spec.dirs.projectOf(lastProjectId) ?? this.launchPlace();
  }

  /** Сколько строк не разобрать от байта `from` до `to`. */
  private brokenIn(from: number, to: number): number {
    const { read, from: base } = this.spec;
    const fresh = read.broken.filter(
      (offset) => base + offset >= from && base + offset < to,
    );
    const isOld = this.resumed?.kept === from;
    return fresh.length + (isOld ? (this.resumed?.broken ?? 0) : 0);
  }

  private placed(
    turns: readonly RawTurn[],
    lastProjectId: string | undefined,
  ): readonly PlacedTurn[] {
    const { dirs } = this.spec;
    const actions = turns.map((turn) =>
      turn.actions.map(({ path, kind }) => ({
        place: dirs.placeOf(path, turn.startedAt),
        kind,
      })),
    );
    const before = this.placeBefore(lastProjectId);
    const isProject = (place: string) => dirs.projectOf(place) !== undefined;
    return turnPlaces(actions, before, isProject).map((place, i) => {
      const turn = turns[i] as RawTurn;
      const places = (actions[i] ?? []).map((action) => action.place);
      const projectId = dirs.projectOf(place);
      const notedId =
        turn.note && dirs.projectNamed(turn.note.project, turn.startedAt);
      return {
        turn: notedId ? turn : withoutNote(turn),
        projectId,
        notedId,
        touched: projectId
          ? places.includes(projectId)
          : places.some((one) => one !== null),
        elsewhere: turn.elsewhere === true || places.includes(null),
      };
    });
  }
}

/** Проекта записи нет среди открытых: её слова — просто слова агента. */
function withoutNote({ note, ...turn }: RawTurn): RawTurn {
  if (!note) return turn;
  const { text, blocker } = note;
  return {
    ...turn,
    answers: [...turn.answers, text, ...(blocker ? [blocker] : [])],
  };
}

/** Слова хода, какими они лягут на диск, и сколько чего вырезано. */
export function cleanWords(
  turn: RawTurn,
): Pick<TurnVo, 'reply' | 'answers' | 'cut'> & { readonly note?: SaidNote } {
  const { reply, answers, note, clean } = turn;
  const cleaning = new TextCleaning(clean?.cut);
  return {
    reply:
      reply && !clean
        ? { source: reply.source, text: cleaning.clean(reply.text) }
        : reply,
    answers: answers.map((answer, i) =>
      i < (clean?.answers ?? 0) ? answer : cleaning.clean(answer),
    ),
    note: note && {
      ...note,
      text: cleaning.clean(note.text),
      ...(note.blocker && { blocker: cleaning.clean(note.blocker) }),
    },
    cut: cleaning.cut(),
  };
}

/**
 * Ход, каким его помнит сервер: сырых слов в нём нет. Записи тоже: ход с ней
 * закончен, и помнить его незачем.
 */
function remembered(turn: RawTurn): RawTurn {
  const { reply, answers, cut } = cleanWords(turn);
  return { ...turn, reply, answers, clean: { answers: answers.length, cut } };
}

/** `open` — ход, начатый в прошлых частях; `from` — байт, где часть начата. */
function split(
  lines: readonly SessionLine[],
  from: number,
  open: RawTurn | undefined,
): readonly RawTurn[] {
  // Копией: часть могут не принять, и помнить надо прежнее.
  const turns: RawTurn[] = open
    ? [{ ...open, answers: [...open.answers], actions: [...open.actions] }]
    : [];
  for (const line of lines.flatMap(byNote)) {
    const last = turns.at(-1);
    const paused = !last || line.at - last.endedAt > QUIET_MS;
    const isEnded = paused || last.note !== undefined;
    if (!isEnded && !line.reply) {
      last.endedAt = Math.max(last.endedAt, line.at);
      last.answers.push(...line.answers);
      last.actions.push(...line.actions);
      if (line.elsewhere) last.elsewhere = true;
      last.note = line.note;
      continue;
    }
    if (!isEnded) last.nextReplyAt = line.at;
    // Между репликами бывают записи: час — у хода с репликой, а не у последнего.
    const asked = line.reply && turns.findLast(({ reply }) => reply);
    if (asked && isHourEnd(asked, line.at)) asked.nextReplyAt = line.at;
    turns.push({
      offset: from + line.offset,
      line: line.line,
      startedAt: line.at,
      endedAt: line.at,
      reply: line.reply,
      answers: [...line.answers],
      actions: [...line.actions],
      elsewhere: line.elsewhere,
      note: line.note,
    });
  }
  return turns;
}

/** Каждая запись кончает свой ход, поэтому вторая в той же строке — отдельно. */
function byNote({
  notes = [],
  ...line
}: SessionLine): (Omit<SessionLine, 'notes'> & { readonly note?: SaidNote })[] {
  const [note, ...rest] = notes;
  return [
    { ...line, note },
    ...rest.map((other, i) => ({
      offset: line.offset,
      line: `${line.line}+${i + 1}`,
      at: line.at,
      answers: [],
      actions: [],
      note: other,
    })),
  ];
}
