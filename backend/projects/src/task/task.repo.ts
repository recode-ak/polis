import type { TaskAr } from '@polis/domain/projects';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type TaskRepo = Repository<TaskAr> & {
  findById(uuid: string): Promise<TaskAr | undefined>;
  /** Все задачи полиса, и закрытые, давние первыми. */
  findByPolis(polisId: string): Promise<TaskAr[]>;
  /** Открытые задачи человека во всех полисах, давние первыми. */
  findOpenByAssignee(personId: string): Promise<TaskAr[]>;
};
