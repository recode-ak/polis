import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type DomainError, ErrorDef, type Result } from 'dmg-core';

/** Отказ замка: от `SERVICE_UNAVAILABLE` отличается тем, что исход известен. */
export const DataErrors = ErrorDef.define('DATA', {
  BUSY: {
    kind: 'conflict',
    label: 'Данные заняты',
    description:
      'Другое действие слишком долго держит данные. Это действие не исполнялось — повторите его.',
  },
});

export type DataBusy = ReturnType<typeof DataErrors.BUSY.make>;

/** Сколько ждать соседнее действие, мс: само оно ждёт людей до 3 с. */
const PATIENCE = 10_000;
/** Пауза между попытками, мс. */
const PAUSE = 10;

/**
 * Действия над каталогом данных — по одному, сколько бы ни было процессов.
 * Держит блокировка ОС на файле `.lock`: её снимает любое завершение процесса.
 * Данных в файле нет.
 */
export class DataLock {
  constructor(
    private readonly dir: string,
    private readonly patience = PATIENCE,
  ) {}

  /**
   * Исполняет `work`, когда каталог свободен; каталога нет — создаёт. Занят
   * дольше срока — отказ, `work` не звана.
   */
  async run<T, E extends DomainError>(
    work: () => Promise<Result<T, E>>,
  ): Promise<Result<T, E | DataBusy>> {
    mkdirSync(this.dir, { recursive: true });
    const db = this.open();
    try {
      if (!(await this.taken(db))) return DataErrors.BUSY.err();
      return await work();
    } finally {
      db.close();
    }
  }

  private open(): Database {
    try {
      return new Database(join(this.dir, '.lock'), { create: true });
    } catch (error) {
      throw this.broken(error);
    }
  }

  /**
   * Ждёт опросом: ожидание средствами SQLite остановило бы цикл событий, и два
   * действия одного процесса ждали бы сами себя.
   */
  private async taken(db: Database): Promise<boolean> {
    const until = performance.now() + this.patience;
    for (;;) {
      if (this.take(db)) return true;
      if (performance.now() >= until) return false;
      await Bun.sleep(PAUSE);
    }
  }

  private take(db: Database): boolean {
    try {
      db.run('BEGIN EXCLUSIVE');
      return true;
    } catch (error) {
      if (isBusy(error)) return false;
      throw this.broken(error);
    }
  }

  private broken(cause: unknown): Error {
    return new Error(`Каталог данных не занять: ${this.dir}`, { cause });
  }
}

const isBusy = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY';
