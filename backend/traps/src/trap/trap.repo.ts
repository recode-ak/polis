import type { TrapAr } from '@polis/domain/traps';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type TrapRepo = Repository<TrapAr> & {
  /** По номеру, и устаревшую. */
  findByNo(no: string): Promise<TrapAr | undefined>;
  /** Все действующие: их сотни, а близость слов считает `TrapSearch`. */
  findActing(): Promise<TrapAr[]>;
};
