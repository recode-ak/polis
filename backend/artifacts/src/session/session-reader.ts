import type { ReadPart, SessionSource } from '@polis/domain/artifacts';

/**
 * Порт: формат файла одного агента. Разбор не бросает исключений: их текст
 * ушёл бы в лог вместе со словами сессии.
 */
export type SessionReader = {
  /** `head` — первая строка файла, если её прислали. */
  read(text: string, head?: string): ReadPart;
};

/** Читатель на каждого агента. */
export type SessionReaders = Readonly<
  Record<SessionSource['agent'], SessionReader>
>;
