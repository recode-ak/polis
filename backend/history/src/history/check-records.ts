import type { RecordFile } from '@polis/be-app';
import { HistoryAr } from '@polis/domain/history';

const reasonOf = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

/**
 * Читаются ли записи каждого объекта; нет — исключение называет его. Зовёт
 * выкатка до перезапуска: сервис заметил бы опечатку в строке, лишь когда
 * спросят этот объект. Ни одной записи — события не вернули вместе с данными:
 * у любого объекта есть хотя бы первая. Файл читается один раз: объектов тысячи,
 * и по чтению на каждый выкатка ждала бы минуты.
 */
export async function checkRecords(
  file: RecordFile,
  objectIds: readonly string[],
): Promise<void> {
  const records = await file.all().catch((cause) => {
    throw new Error(`events.json: ${reasonOf(cause)}`, { cause });
  });
  for (const objectId of objectIds) {
    try {
      const [first, ...rest] = await records.of(objectId);
      if (!first) throw new Error('ни одной записи');
      HistoryAr.restore(objectId, [first, ...rest]);
    } catch (cause) {
      throw new Error(`events.json, объект ${objectId}: ${reasonOf(cause)}`, {
        cause,
      });
    }
  }
}
