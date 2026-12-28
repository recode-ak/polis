import { isOpenState, TaskAr, TaskArDef } from '@polis/domain/projects';
import { JsonFile, Lock, VersionConflict } from 'dmg-core/app';
import * as v from 'valibot';
import type { TaskRepo } from '../task/task.repo';

const Rows = v.array(TaskArDef.state);

type Row = v.InferOutput<typeof Rows>[number];

/** Где лежат строки: файл или, без сервиса, память. */
type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/**
 * Задачи в JSON-файле: массив снапшотов, история — рядом, в событиях.
 * Разбирает схема Def: незнакомое поле — отказ, а не стирание. Замок базы
 * действует в одном процессе, поэтому действия по одному пускает корень сборки
 * (D-PL-29).
 */
export class TaskJsonRepo implements TaskRepo {
  readonly aggregate = TaskArDef;
  /** Прочесть, сверить версии и записать — без чужой записи посередине. */
  private readonly lock = new Lock();
  private readonly file: RowsFile;

  constructor(file: string | RowsFile) {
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
    const open = await this.byDay(({ state }) => isOpenState(state));
    return open.filter((task) => task.doerIds.includes(personId));
  }

  async findClosedByAssignee(personId: string): Promise<TaskAr[]> {
    return this.byDay(
      ({ state, assignee }) =>
        !isOpenState(state) && assignee?.personId === personId,
    );
  }

  async findOpenByApp(app: string, kind?: string): Promise<TaskAr[]> {
    return this.byDay(
      (row) =>
        isOpenState(row.state) &&
        row.app?.name === app &&
        (kind === undefined || row.app.kind === kind),
    );
  }

  async findByAuthor(personId: string): Promise<TaskAr[]> {
    return this.byDay(({ authorId }) => authorId === personId);
  }

  async findByPolis(polisId: string): Promise<TaskAr[]> {
    return this.byDay((row) => row.polisId === polisId);
  }

  async findByPolises(polisIds: ReadonlySet<string>): Promise<TaskAr[]> {
    return this.byDay(({ polisId }) => polisIds.has(polisId));
  }

  async findByIds(uuids: ReadonlySet<string>): Promise<TaskAr[]> {
    return this.byDay(({ uuid }) => uuids.has(uuid));
  }

  async findByGoals(goalIds: ReadonlySet<string>): Promise<TaskAr[]> {
    return this.byDay(
      ({ goalId }) => goalId !== undefined && goalIds.has(goalId),
    );
  }

  /**
   * Изменённую строку запись ставит последней, поэтому порядок — по дню, с
   * которого ждёт. Отбирают строки до сборки: она ещё раз сверяет схему, а
   * задач тысячи.
   */
  private async byDay(isWanted: (row: Row) => boolean): Promise<TaskAr[]> {
    return (await this.rows())
      .filter(isWanted)
      .map(TaskAr.restore)
      .toSorted((a, b) => a.waitsSince - b.waitsSince);
  }

  save(task: TaskAr): Promise<void> {
    return this.saveAll([task]);
  }

  /** Сверяет все версии до записи; файл читает и пишет один раз. */
  saveAll(tasks: readonly TaskAr[]): Promise<void> {
    return this.lock.run(async () => {
      const rows = new Map((await this.rows()).map((r) => [r.uuid, r]));
      for (const task of tasks) {
        const { uuid, storedVersion } = task;
        // У новой нет ни строки, ни версии.
        if (rows.get(uuid)?.version !== storedVersion) {
          throw new VersionConflict(this.aggregate, uuid);
        }
        // Изменённая встаёт последней.
        rows.delete(uuid);
        rows.set(uuid, task.snapshot());
      }
      await this.file.write([...rows.values()]);
    });
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
