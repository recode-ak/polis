import type { Timestamp } from 'dmg-core';
import type { SessionState } from './session.state';
import { QUIET_MS, turnKey } from './session-part';
import type { SessionWork } from './session-works';

/** Работа проекта в одной сессии, которой в «Труде» ещё нет. */
export type LiveProject = {
  readonly projectId: string;
  readonly movedAt: Timestamp;
  /** Начало самой ранней принятой, но не записанной работы. */
  readonly waitingSince?: Timestamp;
};

/**
 * Проекты, где сессия ещё идёт или ждёт записи. Незаконченный ход — у проекта,
 * который назвал файл: `kept < seen.to`, и движется он, когда приходит часть.
 * `uncut` — работы, которых ещё нет в кусках.
 */
export function liveProjects(
  { agent, files, turns, chunks }: SessionState,
  uncut: readonly SessionWork[],
): readonly LiveProject[] {
  const byKey = new Map(turns.map((turn) => [turnKey(agent, turn), turn]));
  const cut = chunks
    .filter(({ recordedAt }) => recordedAt === undefined)
    .map((chunk) => ({
      projectId: chunk.projectId,
      turns: chunk.turns.flatMap((key) => byKey.get(key) ?? []),
    }));
  const waiting = [...cut, ...uncut].flatMap(({ projectId, turns }) =>
    turns.map(({ startedAt, endedAt }) => ({ projectId, startedAt, endedAt })),
  );
  const open = files.filter(({ kept, seen }) => kept < seen.to);
  const ids = [...waiting, ...open].flatMap(({ projectId }) => projectId ?? []);
  return [...new Set(ids)].map((projectId) => {
    const own = waiting.filter((turn) => turn.projectId === projectId);
    const moves = [
      ...own.map(({ endedAt }) => endedAt),
      ...open
        .filter((file) => file.projectId === projectId)
        .map(({ seen }) => seen.at),
    ];
    return {
      projectId,
      movedAt: Math.max(...moves),
      ...(own.length > 0 && {
        waitingSince: Math.min(...own.map(({ startedAt }) => startedAt)),
      }),
    };
  });
}

export type LiveWork = {
  readonly running: boolean;
  readonly movedAt?: Timestamp;
  readonly waiting?: { readonly sessions: number; readonly since: Timestamp };
};

/** Что по проекту идёт и ждёт — по всем сессиям. */
export function liveWork(
  sessions: readonly { inFlight(): readonly LiveProject[] }[],
  projectId: string,
  at: Timestamp,
): LiveWork {
  const own = sessions
    .flatMap((session) => session.inFlight())
    .filter((live) => live.projectId === projectId);
  if (own.length === 0) return { running: false };
  const movedAt = Math.max(...own.map((live) => live.movedAt));
  const waiting = own.flatMap(({ waitingSince }) => waitingSince ?? []);
  return {
    running: at - movedAt <= QUIET_MS,
    movedAt,
    ...(waiting.length > 0 && {
      waiting: { sessions: waiting.length, since: Math.min(...waiting) },
    }),
  };
}
