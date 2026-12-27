import type { TaskAr } from '@polis/domain/projects';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type TaskRepo = Repository<TaskAr> & {
  findById(uuid: string): Promise<TaskAr | undefined>;
  // Давние первыми — по мигу, с которого задача ждёт, `waitsSince`.
  /** Все задачи полиса, и закрытые, давние первыми. */
  findByPolis(polisId: string): Promise<TaskAr[]>;
  /** Открытые, где он исполнитель или может взять, во всех полисах, давние первыми. */
  findOpenByPerson(personId: string): Promise<TaskAr[]>;
  /** Все, что поставил этот человек, и закрытые, давние первыми. */
  findByAuthor(personId: string): Promise<TaskAr[]>;
  /** Открытые, которые открыло это приложение, давние первыми; вид не назван — всех видов. */
  findOpenByApp(app: string, kind?: string): Promise<TaskAr[]>;
};
