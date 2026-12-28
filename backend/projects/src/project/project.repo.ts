import type { ProjectAr } from '@polis/domain/projects';
import type { BatchRepository } from '../one-write';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type ProjectRepo = BatchRepository<ProjectAr> & {
  findById(uuid: string): Promise<ProjectAr | undefined>;
  /** Названные, одним чтением; незнакомого id в ответе нет. */
  findByIds(uuids: readonly string[]): Promise<ProjectAr[]>;
  /** Проекты всех компаний. */
  findAll(): Promise<ProjectAr[]>;
  /** Все проекты компании. */
  findByPolis(polisId: string): Promise<ProjectAr[]>;
};
