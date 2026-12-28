import type { ObjectRecord } from '@polis/kernel';

/** Запись объекта из событий: чей он — `polis` или `project` — и что записано. */
export type LoggedRecord = ObjectRecord & { readonly object: string };

/**
 * Порт: записи любого объекта — его события. Что значат поля, знает схема
 * «Истории», здесь — только общее у всех видов.
 */
export type RecordLog = {
  /** По порядку; id никому не принадлежит — пусто. */
  of(objectId: string): Promise<readonly LoggedRecord[]>;
};

/** Записи всех объектов одним чтением — тому, кто спросит о каждом. */
export type RecordFile = {
  /** Какими они были в миг вызова. */
  all(): Promise<RecordLog>;
};
