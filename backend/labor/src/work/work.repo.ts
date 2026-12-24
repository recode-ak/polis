import type { WorkAr } from '@polis/domain/labor';
import type { Timestamp } from 'dmg-core';
import type { Repository } from 'dmg-core/app';

/** Промежуток: `from` входит, `to` — нет; граница не названа — её нет. */
export type Period = { readonly from?: Timestamp; readonly to?: Timestamp };

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type WorkRepo = Repository<WorkAr> & {
  findById(uuid: string): Promise<WorkAr | undefined>;
  /** Записи проекта, чья работа кончилась в промежутке; новые сверху. */
  findByProject(projectId: string, period: Period): Promise<WorkAr[]>;
};
