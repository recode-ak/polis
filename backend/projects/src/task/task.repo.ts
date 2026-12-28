import type { TaskAr } from '@polis/domain/projects';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type TaskRepo = Repository<TaskAr> & {
  findById(uuid: string): Promise<TaskAr | undefined>;
  // Давние первыми — по мигу, с которого задача ждёт, `waitsSince`.
  /** Все задачи полиса, и закрытые, давние первыми. */
  findByPolis(polisId: string): Promise<TaskAr[]>;
  /** То же по нескольким полисам, одним чтением. */
  findByPolises(polisIds: ReadonlySet<string>): Promise<TaskAr[]>;
  /** Названные, и закрытые, давние первыми; незнакомого id в ответе нет. */
  findByIds(uuids: ReadonlySet<string>): Promise<TaskAr[]>;
  /**
   * Все задачи этих целей, и закрытые, давние первыми. Полис не сверяется: цель
   * передали, а закрытые задачи остались за прежним.
   */
  findByGoals(goalIds: ReadonlySet<string>): Promise<TaskAr[]>;
  /** Открытые, где он исполнитель или может взять, во всех полисах, давние первыми. */
  findOpenByPerson(personId: string): Promise<TaskAr[]>;
  /** Закрытые, где он исполнитель, во всех полисах, давние первыми. */
  findClosedByAssignee(personId: string): Promise<TaskAr[]>;
  /** Все, что поставил этот человек, и закрытые, давние первыми. */
  findByAuthor(personId: string): Promise<TaskAr[]>;
  /** Открытые, которые открыло это приложение, давние первыми; вид не назван — всех видов. */
  findOpenByApp(app: string, kind?: string): Promise<TaskAr[]>;
  /**
   * Записать все разом: версия хоть одной разошлась (`VersionConflict`) или
   * запись сорвалась — не записана ни одна.
   */
  saveAll(tasks: readonly TaskAr[]): Promise<void>;
};

/**
 * Репозиторий для `UnitOfWork`, который пишет `tasks` одной записью файла.
 * `UnitOfWork` без базы модуля сохраняет по одной, и каждая заново читала бы и
 * переписывала весь файл. Поэтому первый же `save` пишет всю пачку, а
 * следующие ждут его же. Регистрировать — ровно `tasks`: незарегистрированная
 * записалась бы без событий. Не вышло — `UnitOfWork` встаёт на первой: не
 * записано ничего, и событий нет. События он отдаёт после всех, одной партией.
 */
export function inOneWrite(
  repo: TaskRepo,
  tasks: readonly TaskAr[],
): Repository<TaskAr> {
  let written: Promise<void> | undefined;
  return {
    aggregate: repo.aggregate,
    save: () => {
      written ??= repo.saveAll(tasks);
      return written;
    },
  };
}
