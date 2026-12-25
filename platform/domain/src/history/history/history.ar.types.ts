import type { Words } from '@polis/kernel';
import type { HistoryState, StoredRecord } from './history.state';

/** Какие записи показать; не названо — все. */
export type HistoryFilter = {
  readonly personId?: string;
  /** С какого мига, включая его. */
  readonly since?: number;
};

/** Поля записи, где слова: их исправляет автор. */
export type WordsField = 'basis' | 'reason' | 'ready' | 'where' | 'words';

/** Запись для чтения: слова — нынешние, с прежними рядом. */
export type SaidRecord<R extends StoredRecord> = {
  [K in keyof R]: K extends WordsField
    ? Words | Extract<R[K], undefined>
    : R[K];
};

/** Записи объекта для чтения: какие они бывают, говорит `object`. */
export type HistoryList = {
  [O in HistoryState['object']]: {
    readonly object: O;
    readonly records: SaidRecord<
      Extract<HistoryState, { object: O }>['records'][number]
    >[];
  };
}[HistoryState['object']];
