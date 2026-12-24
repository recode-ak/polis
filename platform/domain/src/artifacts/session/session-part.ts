import type { RepoPaths } from './repo-paths';
import type { CutVo, SessionAgent, TurnVo } from './session.state';
import type {
  PathAction,
  ReadPart,
  SaidReply,
  SessionLine,
} from './session-part.types';
import { TextCleaning } from './text-cleaning';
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

/** Ход и его проект; `undefined` — он вне открытых проектов polis. */
export type PlacedTurn = {
  readonly turn: RawTurn;
  readonly projectId: string | undefined;
  /** Действовал ли ход там, где его поместили. */
  readonly touched: boolean;
};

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
  readonly paths: RepoPaths;
  /** Что сервер помнит о незаконченном ходе этого файла. */
  readonly open?: OpenTurn;
};

/**
 * Часть файла сессии, поделённая на ходы. Ход кончает следующая реплика или
 * пауза; чем кончится последний, эта часть ещё не знает. Начинается там, где
 * кончается память сервера, — продолжает незаконченный ход.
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
    return this.spec.paths.projectOf(this.launchPlace());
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
   * Законченные ходы; `quiet` — файл затих, и последний закончен тоже.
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
    const done = quiet ? this.turns : this.turns.slice(0, -1);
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

  private launchPlace(): string | null {
    return this.spec.paths.placeOf(this.launch ?? '');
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
    const { paths } = this.spec;
    const actions = turns.map((turn) =>
      turn.actions.map(({ path, kind }) => ({
        place: paths.placeOf(path),
        kind,
      })),
    );
    const before =
      this.start === 0 ? this.launchPlace() : (lastProjectId ?? null);
    const isProject = (place: string) => paths.projectOf(place) !== undefined;
    return turnPlaces(actions, before, isProject).map((place, i) => ({
      turn: turns[i] as RawTurn,
      projectId: paths.projectOf(place),
      touched: (actions[i] ?? []).some((action) => action.place === place),
    }));
  }
}

/** Слова хода, какими они лягут на диск, и сколько чего вырезано. */
export function cleanWords(
  turn: RawTurn,
): Pick<TurnVo, 'reply' | 'answers' | 'cut'> {
  const { reply, answers, clean } = turn;
  const cleaning = new TextCleaning(clean?.cut);
  return {
    reply:
      reply && !clean
        ? { source: reply.source, text: cleaning.clean(reply.text) }
        : reply,
    answers: answers.map((answer, i) =>
      i < (clean?.answers ?? 0) ? answer : cleaning.clean(answer),
    ),
    cut: cleaning.cut(),
  };
}

/** Ход, каким его помнит сервер: сырых слов в нём нет. */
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
  for (const line of lines) {
    const last = turns.at(-1);
    const paused = !last || line.at - last.endedAt > QUIET_MS;
    if (last && !paused && !line.reply) {
      last.endedAt = Math.max(last.endedAt, line.at);
      last.answers.push(...line.answers);
      last.actions.push(...line.actions);
      continue;
    }
    if (last && !paused) last.nextReplyAt = line.at;
    turns.push({
      offset: from + line.offset,
      line: line.line,
      startedAt: line.at,
      endedAt: line.at,
      reply: line.reply,
      answers: [...line.answers],
      actions: [...line.actions],
    });
  }
  return turns;
}
