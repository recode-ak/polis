import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { AcceptedPart } from './session.ar.types';
import { SessionErrors } from './session.errors';
import { type CutVo, SessionState, type TurnVo } from './session.state';
import {
  type PlacedTurn,
  QUIET_MS,
  type SessionPart,
  turnKey,
} from './session-part';
import type { SessionSource } from './session-part.types';
import { TextCleaning } from './text-cleaning';

export const SessionArDef = AggregateDef.define({
  name: 'session',
  label: 'Сессия',
  description:
    'Разговор человека с агентом: чей, докуда приняты его файлы и очищенные ходы проектов polis. Работа вне проектов сюда не попадает.',
  state: SessionState,
  events: {},
  errors: SessionErrors,
});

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

  /**
   * Берёт законченные ходы части. Последний закончен, если файл затих: часть
   * пришла без прибавки, а прошлая была 15 минут назад. `holders` — сессии,
   * где эти ходы, может быть, уже есть. Нового нет — ничего не меняется.
   */
  accept(
    part: SessionPart,
    holders: readonly TurnHolder[],
    at: Timestamp,
  ): Result<AcceptedPart, ErrorOf<typeof SessionErrors.WRONG_FROM>> {
    const was = this.state.files.find(({ file }) => file === part.file);
    const start = was?.kept ?? 0;
    if (part.from !== start) {
      return SessionErrors.WRONG_FROM.err({ kept: start, next: start });
    }
    const grown = !was || part.end > was.seen.to;
    const quiet = !grown && at - was.seen.at >= QUIET_MS;
    const { turns, kept, broken } = part.finished(quiet, was?.projectId);

    const held = new Set(holders.flatMap((session) => session.turnKeys()));
    const ours = turns.filter(isOurs);
    const taken = ours
      .filter(({ turn }) => !held.has(turnKey(this.state.agent, turn)))
      .map(cleaned);

    if (grown || kept !== start) {
      const file = {
        file: part.file,
        kept,
        seen: grown ? { to: part.end, at } : was.seen,
        projectId: turns.length > 0 ? turns.at(-1)?.projectId : was?.projectId,
      };
      this.change(at, (draft) => {
        draft.files = [
          ...draft.files.filter((other) => other.file !== part.file),
          file,
        ];
        draft.turns.push(...taken);
        return ok();
      });
    }
    return ok({
      kept,
      next: kept,
      turns: countByProject(taken),
      dropped: {
        outside: turns.length - ours.length,
        known: ours.length - taken.length,
        broken,
      },
      cut: sumCuts(taken),
    });
  }
}

type OurTurn = PlacedTurn & { readonly projectId: string };

const isOurs = (placed: PlacedTurn): placed is OurTurn =>
  placed.projectId !== undefined;

/** Ход, каким он ляжет на диск: слова — только через чистку. */
function cleaned({ turn, projectId, touched }: OurTurn): TurnVo {
  const cleaning = new TextCleaning();
  const { reply } = turn;
  return {
    line: turn.line,
    projectId,
    startedAt: turn.startedAt,
    endedAt: turn.endedAt,
    nextReplyAt: turn.nextReplyAt,
    touched,
    reply: reply && {
      source: reply.source,
      text: cleaning.clean(reply.text),
    },
    answers: turn.answers.map((answer) => cleaning.clean(answer)),
    cut: cleaning.cut(),
  };
}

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
