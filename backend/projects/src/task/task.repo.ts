import type { TaskAr } from '@polis/domain/projects';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type TaskRepo = Repository<TaskAr> & {
  findById(uuid: string): Promise<TaskAr | undefined>;
  /** Все задачи полиса, и закрытые, давние первыми. */
  findByPolis(polisId: string): Promise<TaskAr[]>;
  /** Открытые, где он исполнитель или может взять, во всех полисах, давние первыми. */
  findOpenByPerson(personId: string): Promise<TaskAr[]>;
  /** Открытые этого вида, которые открыло это приложение, давние первыми. */
  findOpenByApp(app: string, kind: string): Promise<TaskAr[]>;
};
