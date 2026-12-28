import { ProjectAr, ProjectArDef } from '@polis/domain/projects';
import * as v from 'valibot';
import type { ProjectRepo } from '../project/project.repo';
import { JsonRows, type RowsFile } from './rows.json-repo';

const Rows = v.array(ProjectArDef.state);

type Row = v.InferOutput<typeof Rows>[number];

/**
 * Проекты в JSON-файле: массив снапшотов, история — рядом, в событиях.
 * Разбирает схема Def: незнакомое поле — отказ, а не стирание. Замок базы
 * действует в одном процессе, поэтому действия по одному пускает корень сборки
 * (D-PL-29).
 */
export class ProjectJsonRepo implements ProjectRepo {
  readonly aggregate = ProjectArDef;
  private readonly rows: JsonRows<Row>;

  constructor(file: string | RowsFile) {
    const parse = (raw: unknown) => v.parse(Rows, raw);
    this.rows = new JsonRows(file, this.aggregate, parse);
  }

  async findById(uuid: string): Promise<ProjectAr | undefined> {
    const row = (await this.rows.read()).find((r) => r.uuid === uuid);
    return row && ProjectAr.restore(row);
  }

  async findByIds(uuids: readonly string[]): Promise<ProjectAr[]> {
    return (await this.rows.read())
      .filter((r) => uuids.includes(r.uuid))
      .map(ProjectAr.restore);
  }

  async findAll(): Promise<ProjectAr[]> {
    return (await this.rows.read()).map(ProjectAr.restore);
  }

  async findByPolis(polisId: string): Promise<ProjectAr[]> {
    return (await this.rows.read())
      .filter((r) => r.polisId === polisId)
      .map(ProjectAr.restore);
  }

  save(project: ProjectAr): Promise<void> {
    return this.saveAll([project]);
  }

  saveAll(projects: readonly ProjectAr[]): Promise<void> {
    return this.rows.saveAll(projects);
  }
}
