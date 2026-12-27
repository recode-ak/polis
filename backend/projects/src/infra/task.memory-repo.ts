import { TaskJsonRepo } from './task.json-repo';

/** Задачи в памяти процесса, сначала пусто: строки — не в файле. */
export class TaskMemoryRepo extends TaskJsonRepo {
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
