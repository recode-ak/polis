import { TaskAr, TaskArDef } from '@polis/domain/projects';
import { JsonFile, type StoredRecord, VersionedRepository } from 'dmg-core/app';
import * as v from 'valibot';
import type { TaskRepo } from '../task/task.repo';

const Rows = v.array(TaskArDef.state);

/** Где лежат строки: файл или, без сервиса, память. */
type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/**
 * Задачи в JSON-файле: массив снапшотов, история — рядом, в событиях.
 * Разбирает схема Def: незнакомое поле — отказ, а не стирание. Замок базы
 * действует в одном процессе, поэтому действия по одному пускает корень сборки
 * (D-PL-29).
 */
export class TaskJsonRepo
  extends VersionedRepository<TaskAr>
  implements TaskRepo
{
  readonly aggregate = TaskArDef;
  private readonly file: RowsFile;

  constructor(file: string | RowsFile) {
    super();
    this.file = typeof file === 'string' ? new JsonFile(file) : file;
  }

  async findById(uuid: string): Promise<TaskAr | undefined> {
    const row = (await this.rows()).find((r) => r.uuid === uuid);
    return row && TaskAr.restore(row);
  }

  /** Все, и закрытые: так выкатка сверяет, читается ли история каждой. */
  async findAll(): Promise<TaskAr[]> {
    return (await this.rows()).map(TaskAr.restore);
  }

  async findOpenByPerson(personId: string): Promise<TaskAr[]> {
    return (await this.byDay()).filter((task) =>
      task.doerIds.includes(personId),
    );
  }

  async findOpenByApp(app: string, kind?: string): Promise<TaskAr[]> {
    return (await this.byDay())
      .filter((task) => task.isOpen && task.app?.name === app)
      .filter((task) => kind === undefined || task.app?.kind === kind);
  }

  async findByAuthor(personId: string): Promise<TaskAr[]> {
    return (await this.byDay()).filter((task) => task.authorId === personId);
  }

  async findByPolis(polisId: string): Promise<TaskAr[]> {
    return (await this.byDay()).filter((task) => task.polisId === polisId);
  }

  /** Изменённую строку запись ставит последней, поэтому порядок — по дню, с которого ждёт. */
  private async byDay(): Promise<TaskAr[]> {
    return (await this.rows())
      .map(TaskAr.restore)
      .toSorted((a, b) => a.waitsSince - b.waitsSince);
  }

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    return (await this.rows()).find((r) => r.uuid === uuid);
  }

  protected async write(ar: TaskAr): Promise<void> {
    const next = (await this.rows()).filter((r) => r.uuid !== ar.uuid);
    next.push(ar.snapshot());
    await this.file.write(next);
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
