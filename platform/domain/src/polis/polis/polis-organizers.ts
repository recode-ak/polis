import type { Timestamp } from 'dmg-core';
import type { PolisRecordVo } from './polis.state';

/**
 * Организаторы компании по её записям и с какого дня каждый в группе. Первый —
 * кто зарегистрировал. Выбывает тот, кого вывели, и тот, кто перестал быть
 * членом; снятый голос и смена руководителя из группы не выводят.
 */
export class PolisOrganizers {
  private readonly days = new Map<string, Timestamp>();

  constructor(records: readonly PolisRecordVo[]) {
    for (const record of records) this.apply(record);
  }

  has(personId: string): boolean {
    return this.days.has(personId);
  }

  /** День, когда взяли последний раз; нет — не организатор. */
  since(personId: string): Timestamp | undefined {
    return this.days.get(personId);
  }

  private apply(record: PolisRecordVo): void {
    switch (record.kind) {
      case 'registered':
        this.days.set(record.by, record.at);
        break;
      case 'organizerAdded':
        this.days.set(record.personId, record.at);
        break;
      case 'organizerRemoved':
      case 'excluded':
        this.days.delete(record.personId);
        break;
      case 'left':
        this.days.delete(record.by);
        break;
    }
  }
}
