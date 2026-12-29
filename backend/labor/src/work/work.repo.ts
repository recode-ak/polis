import type { Period, WorkAr } from '@polis/domain/labor';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type WorkRepo = Repository<WorkAr> & {
  findById(uuid: string): Promise<WorkAr | undefined>;
  /** Записи проекта, чья работа кончилась в промежутке; новые сверху. */
  findByProject(projectId: string, period: Period): Promise<WorkAr[]>;
  /** Записи этих проектов, чья работа кончилась в промежутке; порядок любой. */
  findByProjects(
    projectIds: readonly string[],
    period: Period,
  ): Promise<WorkAr[]>;
  /** Записи человека по всем делам, чья работа кончилась в промежутке; порядок любой. */
  findByPerson(personId: string, period: Period): Promise<WorkAr[]>;
  /** Названные, чья работа кончилась в промежутке; порядок любой, незнакомого id в ответе нет. */
  findByIds(uuids: readonly string[], period: Period): Promise<WorkAr[]>;
  /** Записи этих проектов, чьё время касается промежутка; новые сверху. */
  findTouching(
    projectIds: readonly string[],
    period: Period,
  ): Promise<WorkAr[]>;
  /** Записи этих людей в остальных проектах, чьё время касается промежутка. */
  findElsewhere(
    projectIds: readonly string[],
    people: readonly string[],
    period: Period,
  ): Promise<WorkAr[]>;
  /** Запись этих проектов, чья работа кончилась последней. */
  findLast(projectIds: readonly string[]): Promise<WorkAr | undefined>;
};
