import type { SessionAr, SessionSource } from '@polis/domain/artifacts';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type SessionRepo = Repository<SessionAr> & {
  findById(uuid: string): Promise<SessionAr | undefined>;
  /** Сессия этого человека у этого агента. */
  findBySource(source: SessionSource): Promise<SessionAr | undefined>;
  /** Сессии, где уже есть хоть один из ходов; ключи даёт домен. */
  findByTurns(keys: readonly string[]): Promise<SessionAr[]>;
};
