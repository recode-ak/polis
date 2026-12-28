import type { Repository } from 'dmg-core/app';

/** Репозиторий, который пишет и пачкой. */
export type BatchRepository<Ar> = Repository<Ar> & {
  /**
   * Записать все разом: версия хоть одной разошлась (`VersionConflict`) или
   * запись сорвалась — не записана ни одна.
   */
  saveAll(all: readonly Ar[]): Promise<void>;
};

/**
 * Репозиторий для `UnitOfWork`, который пишет `all` одной записью файла.
 * `UnitOfWork` без базы модуля сохраняет по одной, и каждая заново читала бы и
 * переписывала весь файл. Поэтому первый же `save` пишет всю пачку, а
 * следующие ждут его же. Регистрировать — ровно `all`: незарегистрированная
 * записалась бы без событий. Не вышло — `UnitOfWork` встаёт на первой: не
 * записано ничего, и событий нет. События он отдаёт после всех, одной партией.
 */
export function inOneWrite<Ar>(
  repo: BatchRepository<Ar>,
  all: readonly Ar[],
): Repository<Ar> {
  let written: Promise<void> | undefined;
  return {
    aggregate: repo.aggregate,
    save: () => {
      written ??= repo.saveAll(all);
      return written;
    },
  };
}
