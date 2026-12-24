import type { ProjectAr } from '@polis/domain/projects';
import { ProjectJsonRepo } from './project.json-repo';

/** Проекты в памяти процесса: тот же репозиторий, строки — не в файле. */
export class ProjectMemoryRepo extends ProjectJsonRepo {
  constructor(projects: readonly ProjectAr[]) {
    let rows: unknown = projects.map((project) => project.snapshot());
    super({
      read: async () => rows,
      write: async (next) => {
        rows = next;
      },
    });
  }
}
