import { ProjectAr, ProjectArDef } from '@polis/domain/projects';
import { JsonFile, type StoredRecord, VersionedRepository } from 'dmg-core/app';
import * as v from 'valibot';
import type { ProjectRepo } from '../project/project.repo';

const Rows = v.array(ProjectArDef.state);

/** Где лежат строки: файл или, без сервиса, память. */
type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/**
 * Проекты в JSON-файле: массив снапшотов, история — рядом, в событиях.
 * Разбирает схема Def: незнакомое поле — отказ, а не стирание. Замок базы
 * действует в одном процессе, поэтому действия по одному пускает корень сборки
 * (D-PL-29).
 */
export class ProjectJsonRepo
  extends VersionedRepository<ProjectAr>
  implements ProjectRepo
{
  readonly aggregate = ProjectArDef;
  private readonly file: RowsFile;

  constructor(file: string | RowsFile) {
    super();
    this.file = typeof file === 'string' ? new JsonFile(file) : file;
  }

  async findById(uuid: string): Promise<ProjectAr | undefined> {
    const row = (await this.rows()).find((r) => r.uuid === uuid);
    return row && ProjectAr.restore(row);
  }

  async findByIds(uuids: readonly string[]): Promise<ProjectAr[]> {
    return (await this.rows())
      .filter((r) => uuids.includes(r.uuid))
      .map(ProjectAr.restore);
  }

  async findAll(): Promise<ProjectAr[]> {
    return (await this.rows()).map(ProjectAr.restore);
  }

  async findByPolis(polisId: string): Promise<ProjectAr[]> {
    return (await this.rows())
      .filter((r) => r.polisId === polisId)
      .map(ProjectAr.restore);
  }

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    return (await this.rows()).find((r) => r.uuid === uuid);
  }

  protected async write(ar: ProjectAr): Promise<void> {
    const next = (await this.rows()).filter((r) => r.uuid !== ar.uuid);
    next.push(ar.snapshot());
    await this.file.write(next);
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
