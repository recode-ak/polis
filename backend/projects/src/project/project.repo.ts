import type { ProjectAr } from '@polis/domain/projects';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type ProjectRepo = Repository<ProjectAr> & {
  findById(uuid: string): Promise<ProjectAr | undefined>;
  /** Проекты всех компаний. */
  findAll(): Promise<ProjectAr[]>;
  /** Все проекты компании. */
  findByPolis(polisId: string): Promise<ProjectAr[]>;
};
