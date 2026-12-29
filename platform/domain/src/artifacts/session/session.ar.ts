import type { CutVo } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { type LiveProject, liveProjects } from './live-work';
import type { ToldTopic } from './past-topics';
import type { AcceptedPart, ParsedWork } from './session.ar.types';
import { SessionErrors } from './session.errors';
import {
  type ChunkVo,
  type NoteVo,
  SessionState,
  type TurnVo,
  type WorkTextVo,
} from './session.state';
import {
  cleanWords,
  type PlacedTurn,
  QUIET_MS,
  type SessionPart,
  turnKey,
} from './session-part';
import type { SaidNote, SessionSource } from './session-part.types';
import { onlyReply, takeTurns } from './session-replies';
import { eraseWords, hasWords } from './session-words';
import { type SessionWork, sessionWorks } from './session-works';
import { WorkTalk } from './work-talk';

export const SessionArDef = AggregateDef.define({
  name: 'session',
  label: 'Сессия',
  description:
    'Разговор человека с агентом: чей, докуда приняты его файлы и очищенные ходы проектов polis. Работа вне проектов сюда не попадает.',
  state: SessionState,
  events: {},
  errors: SessionErrors,
});

/** Дольше этого работа проекта тишины не ждёт. */
const LONG_MS = 4 * 60 * 60_000;
/** Пауза перед повтором: первая и самая длинная. */
const RETRY_MS = 60_000;
const MAX_RETRY_MS = 60 * 60_000;

type ChunkResult = Result<void, ErrorOf<typeof SessionErrors.CHUNK_NOT_FOUND>>;

/** Кто уже держит ходы: другая сессия или эта же. */
type TurnHolder = { turnKeys(): readonly string[] };

export type CreateSession = SessionSource & { readonly uuid: string };

export class SessionAr extends Aggregate<typeof SessionArDef> {
  private constructor(state: SessionState) {
    super(SessionArDef, state);
  }

  static create(input: CreateSession, at: Timestamp): Result<SessionAr, never> {
    const { uuid, ...source } = input;
    const state: SessionState = {
      ...SessionAr.newState(uuid, at),
      ...source,
      files: [],
      turns: [],
      chunks: [],
    };
    return ok(new SessionAr(state));
  }

  static restore(snapshot: SessionState): SessionAr {
    return new SessionAr(snapshot);
  }

  get source(): SessionSource {
    const { personId, agent, session } = this.state;
    return { personId, agent, session };
  }

  /** Ключи принятых ходов. */
  turnKeys(): readonly string[] {
    const { agent, turns } = this.state;
    return turns.map((turn) => turnKey(agent, turn));
  }

  /** Докуда файл записан; незнакомый — ни байта. */
  keptOf(file: string): number {
    return this.state.files.find((known) => known.file === file)?.kept ?? 0;
  }

  /**
   * Берёт законченные ходы части. Последний закончен, если кончился записью
   * агента или файл затих: часть дошла до прежнего конца файла и не дальше, а прошлая прибавка была 15 минут
   * назад. `holders` — сессии, где эти ходы, может быть, уже есть. Нового нет —
   * ничего не меняется. Остаток части помнит тот, кто зовёт: `part.rest`.
   */
  accept(
    part: SessionPart,
    holders: readonly TurnHolder[],
    at: Timestamp,
  ): Result<AcceptedPart, ErrorOf<typeof SessionErrors.WRONG_FROM>> {
    const was = this.state.files.find(({ file }) => file === part.file);
    const start = this.keptOf(part.file);
    if (part.start !== start) {
      const next = part.nextAfter(start);
      return SessionErrors.WRONG_FROM.err({ kept: start, next });
    }
    const grown = !was || part.end > was.seen.to;
    const quiet = part.end === was?.seen.to && at - was.seen.at >= QUIET_MS;
    const { turns, kept, broken } = part.finished(quiet, was?.projectId);

    const held = new Set(holders.flatMap((session) => session.turnKeys()));
    const own = turns.flatMap(ours);
    const taken = own
      .filter(({ placed }) => !held.has(turnKey(this.state.agent, placed.turn)))
      .map((one) => cleaned(one, at));

    if (grown || kept !== start) {
      const file = {
        file: part.file,
        kept,
        seen: grown ? { to: part.end, at } : was.seen,
        projectId:
          turns.length > 0
            ? turns.at(-1)?.projectId
            : part.projectBefore(kept, was?.projectId),
      };
      this.change(at, (draft) => {
        draft.files = [
          ...draft.files.filter((other) => other.file !== part.file),
          file,
        ];
        takeTurns(draft, turns, taken);
        return ok();
      });
    }
    return ok({
      kept,
      next: part.end,
      turns: countByProject(taken),
      dropped: {
        outside: turns.length - own.length,
        known: own.length - taken.length,
        broken,
      },
      cut: sumCuts(taken),
    });
  }

  /**
   * С какого момента с сессией есть что делать: резать накопленное или
   * спрашивать модель. Нет — ждать нечего.
   */
  nextParseAt(): Timestamp | undefined {
    const moments = [
      ...this.uncut().map((part) => this.ripeAt(part)),
      ...this.state.chunks.filter(isWaiting).map(({ retry }) => retry?.at ?? 0),
    ];
    return moments.length > 0 ? Math.min(...moments) : undefined;
  }

  /**
   * Режет накопленное на куски, по одному на запись агента, а без неё — на
   * проект: сессия затихла или работа тянется дольше четырёх часов. Записи нет
   * и файлов проекта не касались — разбирать нечего, кусок готов сразу.
   * `newId` даёт номера.
   */
  cutChunks(newId: () => string, at: Timestamp): Result<void, never> {
    const ripe = this.uncut().filter((part) => this.ripeAt(part) <= at);
    if (ripe.length === 0) return ok();
    return this.change(at, (draft) => {
      const cut = ripe.map(({ projectId, turns, note }) => ({
        uuid: newId(),
        projectId,
        turns: turns.map((turn) => turnKey(draft.agent, turn)),
        ...(note
          ? { note }
          : !turns.some(({ touched }) => touched) && { parsed: { at } }),
      }));
      draft.chunks.push(...cut);
      // Запись теперь у куска: второй раз она работы не заберёт.
      const taken = new Set(cut.flatMap(({ turns }) => turns));
      for (const turn of draft.turns) {
        if (taken.has(turnKey(draft.agent, turn))) delete turn.note;
      }
      return ok();
    });
  }

  /** Куски, о которых пора спросить модель. */
  waiting(at: Timestamp): readonly string[] {
    return this.state.chunks
      .filter((chunk) => isWaiting(chunk) && (chunk.retry?.at ?? 0) <= at)
      .map(({ uuid }) => uuid);
  }

  /** Слова куска для модели. */
  talkOf(chunkId: string): WorkTalk | undefined {
    const chunk = this.state.chunks.find(({ uuid }) => uuid === chunkId);
    if (!chunk) return undefined;
    return new WorkTalk(chunk.projectId, this.turnsOf(chunk), chunk.note);
  }

  /** Модель ответила. Кусок уже разобран — остаётся первый ответ. */
  parsed(
    chunkId: string,
    text: WorkTextVo,
    model: string,
    at: Timestamp,
  ): ChunkResult {
    return this.changeChunk(chunkId, at, isWaiting, (chunk) => {
      chunk.parsed = { at, model, text };
      delete chunk.retry;
    });
  }

  /** Модель не разобрала: спросить снова через минуту, две, четыре… час. */
  postponed(chunkId: string, at: Timestamp): ChunkResult {
    return this.changeChunk(chunkId, at, isWaiting, (chunk) => {
      const tries = (chunk.retry?.tries ?? 0) + 1;
      const pause = Math.min(RETRY_MS * 2 ** (tries - 1), MAX_RETRY_MS);
      chunk.retry = { tries, at: at + pause };
    });
  }

  /** Темы, которые назвала модель, и когда. */
  told(): readonly ToldTopic[] {
    return this.state.chunks.flatMap(({ projectId, parsed }) =>
      parsed?.text
        ? [{ projectId, topic: parsed.text.topic, at: parsed.at }]
        : [],
    );
  }

  /** Где работа ещё идёт или ждёт записи. */
  inFlight(): readonly LiveProject[] {
    return liveProjects(this.state, this.uncut());
  }

  /** Стирает слова куска: реплики, ответы, итог разбора. Время остаётся. */
  erased(chunkId: string, at: Timestamp): ChunkResult {
    const chunk = this.state.chunks.find(({ uuid }) => uuid === chunkId);
    if (!chunk) return SessionErrors.CHUNK_NOT_FOUND.err({ workId: chunkId });
    if (!hasWords(this.state, chunk)) return ok();
    return this.change(at, (draft) => {
      eraseWords(draft, chunkId);
      return ok();
    });
  }

  /** Разобранное, которого «Труд» ещё не записал. */
  unrecorded(): readonly ParsedWork[] {
    const { uuid: sessionId, personId, agent, chunks } = this.state;
    const only = onlyReply(this.state);
    return chunks.flatMap((chunk) => {
      const { uuid: workId, projectId, note, parsed, recordedAt } = chunk;
      if (!parsed || recordedAt !== undefined) return [];
      const turns = this.turnsOf(chunk);
      const { at: parsedAt, ...result } = parsed;
      return [
        {
          ...{ sessionId, workId, personId, projectId, agent },
          turns: turns.map((turn) => ({
            startedAt: turn.startedAt,
            endedAt: turn.endedAt,
            nextReplyAt: turn.nextReplyAt,
            reply: turn.reply?.source,
            ...(turn === only && { onlyReply: true as const }),
          })),
          ...(note?.stage !== undefined && { stage: note.stage }),
          parsedAt,
          ...result,
          cut: sumCuts(turns),
        },
      ];
    });
  }

  /** «Труд» записал кусок: больше его не отдавать. */
  recorded(chunkId: string, at: Timestamp): ChunkResult {
    const isNew = ({ recordedAt }: ChunkVo) => recordedAt === undefined;
    return this.changeChunk(chunkId, at, isNew, (chunk) => {
      chunk.recordedAt = at;
    });
  }

  /** Работы из ходов, которых нет ни в одном куске. */
  private uncut(): readonly SessionWork[] {
    const { agent, turns, chunks } = this.state;
    const taken = new Set(chunks.flatMap((chunk) => chunk.turns));
    return sessionWorks(
      turns.filter((turn) => !taken.has(turnKey(agent, turn))),
    );
  }

  /**
   * Когда накопленное пора резать. Последний ход ещё не принят — ждём вдвое
   * дольше: клиент закроет его пустой частью, и он не ляжет отдельно. Столько же
   * после записи ждут её хвоста, когда работе больше четырёх часов, а сессия всё
   * идёт; без записи такая работа не ждёт.
   */
  private ripeAt({ turns, from, takenAt }: SessionWork): Timestamp {
    const { files, turns: all } = this.state;
    const quiet = Math.max(
      ...files.map(
        ({ kept, seen }) => seen.at + (kept < seen.to ? 2 : 1) * QUIET_MS,
      ),
    );
    const isNoted = takenAt !== undefined;
    const to = Math.max(...(isNoted ? all : turns).map((turn) => turn.endedAt));
    if (to - from <= LONG_MS) return quiet;
    return isNoted ? Math.min(quiet, takenAt + 2 * QUIET_MS) : to;
  }

  private turnsOf(chunk: ChunkVo): readonly TurnVo[] {
    const { agent, turns } = this.state;
    const keys = new Set(chunk.turns);
    return turns
      .filter((turn) => keys.has(turnKey(agent, turn)))
      .toSorted((a, b) => a.startedAt - b.startedAt);
  }

  /** Меняет кусок, если он ещё `open`; иначе это повтор — всё как было. */
  private changeChunk(
    chunkId: string,
    at: Timestamp,
    open: (chunk: ChunkVo) => boolean,
    edit: (draft: ChunkVo) => void,
  ): ChunkResult {
    const index = this.state.chunks.findIndex(({ uuid }) => uuid === chunkId);
    const chunk = this.state.chunks[index];
    if (!chunk) return SessionErrors.CHUNK_NOT_FOUND.err({ workId: chunkId });
    if (!open(chunk)) return ok();
    return this.change(at, (draft) => {
      const changed = draft.chunks[index];
      if (changed) edit(changed);
      return ok();
    });
  }
}

const isWaiting = ({ parsed }: ChunkVo) => parsed === undefined;

type OurTurn = { readonly placed: PlacedTurn; readonly projectId: string };

/** Ход проекта polis — по каталогу, а вне проектов — по записи агента. */
function ours(placed: PlacedTurn): readonly OurTurn[] {
  const projectId = placed.projectId ?? placed.notedId;
  return projectId === undefined ? [] : [{ placed, projectId }];
}

/** Ход, каким он ляжет на диск: слова — только через чистку. */
function cleaned({ placed, projectId }: OurTurn, at: Timestamp): TurnVo {
  const { turn, notedId, touched, elsewhere } = placed;
  const { note, ...words } = cleanWords(turn);
  return {
    line: turn.line,
    projectId,
    startedAt: turn.startedAt,
    endedAt: turn.endedAt,
    nextReplyAt: turn.nextReplyAt,
    touched,
    ...(elsewhere && { elsewhere }),
    ...words,
    ...(note && notedId && { note: noteOf(note, notedId, at) }),
  };
}

const noteOf = (
  { explicit, stage, text, blocker }: SaidNote,
  projectId: string,
  takenAt: Timestamp,
): NoteVo => ({
  projectId,
  text,
  takenAt,
  ...(explicit && { explicit }),
  ...(stage !== undefined && { stage }),
  ...(blocker && { blocker }),
});

function countByProject(turns: readonly TurnVo[]): AcceptedPart['turns'] {
  const counts = new Map<string, number>();
  for (const { projectId } of turns) {
    counts.set(projectId, (counts.get(projectId) ?? 0) + 1);
  }
  return [...counts].map(([projectId, count]) => ({ projectId, count }));
}

function sumCuts(turns: readonly TurnVo[]): CutVo[] {
  const sums = new Map<CutVo['what'], number>();
  for (const { what, count } of turns.flatMap(({ cut }) => cut)) {
    sums.set(what, (sums.get(what) ?? 0) + count);
  }
  return [...sums].map(([what, count]) => ({ what, count }));
}
