import type { AnswerAr } from '@polis/domain/questionnaires';
import type { Repository } from 'dmg-core/app';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type AnswerRepo = Repository<AnswerAr> & {
  /** Id ответа — askedId; ничего не сказано — его нет. */
  findById(uuid: string): Promise<AnswerAr | undefined>;
  /** Ответы круга; порядок не обещан. */
  findByRound(roundId: string): Promise<AnswerAr[]>;
};
