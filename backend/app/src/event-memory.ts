import { EventFile } from './event-file';

/** События в памяти процесса: тот же файл событий, строки — не на диске. */
export class EventMemory extends EventFile {
  constructor() {
    let rows: unknown;
    super({
      read: async () => rows,
      write: async (next) => {
        rows = next;
      },
    });
  }
}
