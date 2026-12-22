import type { PolisAr } from '@polis/domain/polis';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type PolisRepo = Repository<PolisAr> & {
  findById(uuid: string): Promise<PolisAr | undefined>;
  findAll(): Promise<PolisAr[]>;
  /** Компания, которая называется так сейчас; регистр и пробелы не в счёт. */
  findByName(name: string): Promise<PolisAr | undefined>;
};
