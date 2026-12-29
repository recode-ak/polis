import { isOpenState, TaskAr, TaskArDef } from '@polis/domain/projects';
import * as v from 'valibot';
import type { TaskRepo } from '../task/task.repo';
import { JsonRows, type RowsFile } from './rows.json-repo';

const Rows = v.array(TaskArDef.state);

type Row = v.InferOutput<typeof Rows>[number];

/**
 * Задачи в JSON-файле: массив снапшотов, история — рядом, в событиях.
 * Разбирает схема Def: незнакомое поле — отказ, а не стирание. Замок базы
 * действует в одном процессе, поэтому действия по одному пускает корень сборки
 * (D-PL-29).
 */
export class TaskJsonRepo implements TaskRepo {
  readonly aggregate = TaskArDef;
  private readonly rows: JsonRows<Row>;

  constructor(file: string | RowsFile) {
    const parse = (raw: unknown) => v.parse(Rows, raw);
    this.rows = new JsonRows(file, this.aggregate, parse);
  }

  async findById(uuid: string): Promise<TaskAr | undefined> {
    const row = (await this.rows.read()).find((r) => r.uuid === uuid);
    return row && TaskAr.restore(row);
  }

  /** Все, и закрытые: так выкатка сверяет, читается ли история каждой. */
  async findAll(): Promise<TaskAr[]> {
    return (await this.rows.read()).map(TaskAr.restore);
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
    return (await this.rows.read())
      .filter(isWanted)
      .map(TaskAr.restore)
      .toSorted((a, b) => a.waitsSince - b.waitsSince);
  }

  save(task: TaskAr): Promise<void> {
    return this.saveAll([task]);
  }

  saveAll(tasks: readonly TaskAr[]): Promise<void> {
    return this.rows.saveAll(tasks);
  }
}
