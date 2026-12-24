import type { OpenTurn, SessionSource } from '@polis/domain/artifacts';

/**
 * Порт: незаконченные ходы файлов. Чей такой ход, ещё неизвестно, поэтому на
 * диск он не пишется; потерялся — клиент дошлёт его сам.
 */
export type OpenTurns = {
  /** Ход этого файла, начатый с байта `kept`; с другого — уже не он. */
  find(source: SessionSource, file: string, kept: number): OpenTurn | undefined;
  /** Запомнить вместо прежнего; `undefined` — помнить нечего. */
  keep(source: SessionSource, file: string, open: OpenTurn | undefined): void;
};
