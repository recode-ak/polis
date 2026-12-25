import type { RecordLog } from '@polis/be-app';
import { HistoryAr } from '@polis/domain/history';

/**
 * Читаются ли записи каждого объекта; нет — исключение называет его. Зовёт
 * выкатка до перезапуска: сервис заметил бы опечатку в строке, лишь когда
 * спросят этот объект. Ни одной записи — события не вернули вместе с данными:
 * у любого объекта есть хотя бы первая.
 */
export async function checkRecords(
  records: RecordLog,
  objectIds: readonly string[],
): Promise<void> {
  for (const objectId of objectIds) {
    try {
      const [first, ...rest] = await records.of(objectId);
      if (!first) throw new Error('ни одной записи');
      HistoryAr.restore(objectId, [first, ...rest]);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new Error(`events.json, объект ${objectId}: ${reason}`, { cause });
    }
  }
}
