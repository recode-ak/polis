import type { SessionAr, SessionSource } from '@polis/domain/artifacts';
import type { Timestamp } from 'dmg-core';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type SessionRepo = Repository<SessionAr> & {
  findById(uuid: string): Promise<SessionAr | undefined>;
  /** Сессия этого человека у этого агента. */
  findBySource(source: SessionSource): Promise<SessionAr | undefined>;
  /** Сессии, где уже есть хоть один из ходов; ключи даёт домен. */
  findByTurns(keys: readonly string[]): Promise<SessionAr[]>;
  /** Сессии, с которыми в этот момент есть что делать разбору. */
  findToParse(at: Timestamp): Promise<SessionAr[]>;
  /** Сессии, где есть разобранное, но не записанное «Трудом». */
  findUnrecorded(): Promise<SessionAr[]>;
  /** Сессии, где работа этих проектов ещё идёт или ждёт записи. */
  findInFlight(projectIds: readonly string[]): Promise<SessionAr[]>;
  /** Сессии, где модель назвала тему проекта в этот момент или позже. */
  findTold(projectId: string, since: Timestamp): Promise<SessionAr[]>;
};
