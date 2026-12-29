import {
  SessionAr,
  SessionArDef,
  type SessionSource,
} from '@polis/domain/artifacts';
import type { StateOf, Timestamp } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import type { SessionRepo } from './session.repo';

/** Фейк порта `SessionRepo`; выборки сверяет тест настоящего хранилища. */
export class SessionRepoFake
  extends MemoryRepo<SessionAr, StateOf<typeof SessionArDef>>
  implements SessionRepo
{
  constructor() {
    super(SessionArDef, SessionAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);

  findBySource = async ({ personId, agent, session }: SessionSource) =>
    this.where(
      (row) =>
        row.personId === personId &&
        row.agent === agent &&
        row.session === session,
    )[0];

  findByTurns = async (keys: readonly string[]) =>
    this.where(() => true).filter((session) =>
      session.turnKeys().some((key) => keys.includes(key)),
    );

  findToParse = async (at: Timestamp) =>
    this.where(() => true).filter((session) => {
      const next = session.nextParseAt();
      return next !== undefined && next <= at;
    });

  findUnrecorded = async () =>
    this.where(() => true).filter((session) => session.unrecorded().length > 0);

  findInFlight = async (projectIds: readonly string[]) =>
    this.where(() => true).filter((session) =>
      session.inFlight().some((work) => projectIds.includes(work.projectId)),
    );

  findTold = async (projectId: string, since: Timestamp) =>
    this.where(() => true).filter((session) =>
      session
        .told()
        .some((topic) => topic.projectId === projectId && topic.at >= since),
    );
}
