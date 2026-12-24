import type { RepoPaths } from './repo-paths';
import type { SessionAgent } from './session.state';
import type {
  PathAction,
  ReadPart,
  SaidReply,
  SessionLine,
} from './session-part.types';
import { turnPlaces } from './turn-project';

/** Дольше этого молчат — ход кончился, а файл затих. */
export const QUIET_MS = 15 * 60_000;

/** Ход, как он лежит в файле: слова не очищены, проект не назван. */
export type RawTurn = {
  readonly offset: number;
  readonly line: string;
  readonly startedAt: number;
  readonly reply?: SaidReply;
  readonly answers: string[];
  readonly actions: PathAction[];
  endedAt: number;
  nextReplyAt?: number;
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
};

/**
 * Часть файла сессии, поделённая на ходы. Ход кончает следующая реплика или
 * пауза; чем кончится последний, эта часть ещё не знает.
 */
export class SessionPart {
  private readonly turns: readonly RawTurn[];

  constructor(private readonly spec: PartSpec) {
    this.turns = split(spec.read.lines);
  }

  get file(): string {
    return this.spec.file;
  }

  get from(): number {
    return this.spec.from;
  }

  /** Байт файла, где часть кончилась. */
  get end(): number {
    return this.spec.from + this.spec.read.end;
  }

  /**
   * Чьей считать часть, пока её первый ход не закончен: проект прошлого хода,
   * у начала файла — каталога запуска. Ходов нет — сессию только открыли.
   */
  projectBefore(lastProjectId: string | undefined): string | undefined {
    const { from, paths, read } = this.spec;
    if (from > 0 || this.turns.length === 0) return lastProjectId;
    return paths.projectOf(paths.placeOf(read.launch ?? ''));
  }

  /** Ключи всех ходов части: по ним ищут уже принятые. */
  turnKeys(): readonly string[] {
    return this.turns.map((turn) => turnKey(this.spec.agent, turn));
  }

  /**
   * Законченные ходы; `quiet` — файл затих, и последний закончен тоже.
   * `kept` — докуда файл этим принят: нет законченных — он на месте, чтобы
   * каталог запуска пришёл вместе с первым ходом.
   */
  finished(
    quiet: boolean,
    lastProjectId: string | undefined,
  ): {
    readonly turns: readonly PlacedTurn[];
    readonly kept: number;
    readonly broken: number;
  } {
    const count = quiet ? this.turns.length : this.turns.length - 1;
    const done = this.turns.slice(0, Math.max(count, 0));
    if (done.length === 0) return { turns: [], kept: this.from, broken: 0 };
    const { read } = this.spec;
    const left = this.turns[done.length]?.offset ?? read.end;
    return {
      turns: this.placed(done, lastProjectId),
      kept: this.from + left,
      broken: read.broken.filter((offset) => offset < left).length,
    };
  }

  private placed(
    turns: readonly RawTurn[],
    lastProjectId: string | undefined,
  ): readonly PlacedTurn[] {
    const { from, paths, read } = this.spec;
    const actions = turns.map((turn) =>
      turn.actions.map(({ path, kind }) => ({
        place: paths.placeOf(path),
        kind,
      })),
    );
    const before =
      from === 0 ? paths.placeOf(read.launch ?? '') : (lastProjectId ?? null);
    const isProject = (place: string) => paths.projectOf(place) !== undefined;
    return turnPlaces(actions, before, isProject).map((place, i) => ({
      turn: turns[i] as RawTurn,
      projectId: paths.projectOf(place),
      touched: (actions[i] ?? []).some((action) => action.place === place),
    }));
  }
}

function split(lines: readonly SessionLine[]): readonly RawTurn[] {
  const turns: RawTurn[] = [];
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
      offset: line.offset,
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
