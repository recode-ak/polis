import type { ReportingMarkAr } from '@polis/domain/reports';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03); id — id цели или полиса. */
export type ReportingMarkRepo = Repository<ReportingMarkAr> & {
  /** Все, и снятые: их десятки, а метка снаружи бывает на любом уровне. */
  findAll(): Promise<ReportingMarkAr[]>;
};
