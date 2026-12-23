import type { PolisAr } from '@polis/domain/polis';
import { PolisJsonRepo } from './polis.json-repo';

/** Компании в памяти процесса: тот же репозиторий, строки — не в файле. */
export class PolisMemoryRepo extends PolisJsonRepo {
  constructor(companies: readonly PolisAr[]) {
    let rows: unknown = companies.map((polis) => polis.snapshot());
    super({
      read: async () => rows,
      write: async (next) => {
        rows = next;
      },
    });
  }
}
