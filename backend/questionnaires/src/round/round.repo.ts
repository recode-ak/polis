import type { RoundAr, WhoseAnswers } from '@polis/domain/questionnaires';
import type { Timestamp } from 'dmg-core';
import type { Repository } from 'dmg-core/app';

type Named = readonly string[] | undefined;

/** Какие круги нужны: не названо — не отбираем, пустой список — никакие. */
export type RoundFilter = {
  readonly app?: string | undefined;
  readonly polisIds?: Named;
  readonly aboutIds?: Named;
  readonly askedPersonId?: string | undefined;
  readonly kind?: string | undefined;
  readonly keys?: Named;
  readonly open?: boolean | undefined;
  readonly closedAfter?: Timestamp | undefined;
};

/** Где искать сказанное о людях. */
export type AboutFilter = WhoseAnswers & { readonly polisIds?: Named };

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type RoundRepo = Repository<RoundAr> & {
  findById(uuid: string): Promise<RoundAr | undefined>;
  /** Круг, где стоит эта строка спрошенного: она бывает только в одном. */
  findByAsked(askedId: string): Promise<RoundAr | undefined>;
  /**
   * Круги, которым нужен прогон: срок вышел, а конец не записан, или отстала
   * задача. Порядок не обещан.
   */
  findUnsettled(at: Timestamp): Promise<RoundAr[]>;
  /** Круги приложения, открытые в этот миг, от ранних. */
  findOpenOf(app: string, at: Timestamp): Promise<RoundAr[]>;
  /**
   * Круги по отбору, новые сверху: закрытые к этому мигу — по концу, открытые —
   * по открытию.
   */
  findListed(filter: RoundFilter, at: Timestamp): Promise<RoundAr[]>;
  /** Закрытые круги, где об этих людях что-то сказано; новые сверху. */
  findWithAnswers(filter: AboutFilter, at: Timestamp): Promise<RoundAr[]>;
};
