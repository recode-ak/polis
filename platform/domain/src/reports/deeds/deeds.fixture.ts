import { expectOk, testUuid } from 'dmg-core/testing';
import type { DayRecord, Place } from '../day-summary/summary-place';
import { NearestMark } from '../reporting-mark/nearest-mark';
import { ReportingMarkAr } from '../reporting-mark/reporting-mark.ar';
import type { DealSteps, DealTask } from './deal-state';
import type { PlaceDeeds } from './deeds.state';
import { type DeedsScope, placeDeeds, type Told } from './place-deeds';

/** Миг дня по Уральску: там час итога, 5:00. */
const local = (day: number, hour: number, minute = 0) =>
  Date.UTC(2027, 0, day, hour - 5, minute);
/** Итог дня 11 января 2027 года, понедельника. */
export const DAY = {
  ...{ from: local(11, 5), to: local(12, 5) },
  ...{ hour: 5, timeZone: 'Asia/Oral' },
};
export const WEEK = { ...DAY, to: local(18, 5) };
/** Час дня 11 января. */
export const at = (hour: number, minute = 0) => local(11, hour, minute);
/** День января и час. */
export const on = (day: number, hour = 12) => local(day, hour);

export const ANN = testUuid('ann');
export const BORIS = testUuid('boris');
export const VERA = testUuid('vera');

type Goal = Partial<Omit<DealSteps, 'since'>> & {
  /** Полис, где стоит; нет — сайт. */
  readonly in?: string;
  readonly since?: number;
};

/**
 * Мастерская: в ней проект «Сайт» со своим полисом. Дела, задачи и записи
 * каждый тест называет сам.
 */
export class DeedsStand {
  private readonly places: Place[] = [];
  private readonly deals: DealSteps[] = [];
  private readonly tasks: DealTask[] = [];
  private readonly records: DayRecord[] = [];
  readonly company = this.polis('company', 'Мастерская');
  readonly site = this.polis('project', 'Сайт', this.company);
  private window = DAY;
  private scope: DeedsScope = 'moved';
  private readonly told = new Map<string, Told>();
  private readonly marked: string[] = [];

  /**
   * У проекта есть и дело; `unknown` — «Проекты» его не знают, `over` — и сам
   * полис закрыт.
   */
  polis(
    kind: Exclude<Place['kind'], 'goal'>,
    name: string,
    parentId?: string,
    deal: Partial<DealSteps> | 'unknown' | 'over' = {},
  ): string {
    const polisId = testUuid(name);
    const known = typeof deal === 'string' ? undefined : deal;
    const closed = deal === 'over' || known?.closed !== undefined;
    this.places.push({ polisId, kind, name, parentId, closed });
    if (kind === 'project' && known) this.ownDeal(polisId, name, known);
    return polisId;
  }

  /** Дело проекта; бывает и второе: прежнее закрыто, полис живёт. */
  ownDeal(polisId: string, name: string, deal: Partial<DealSteps> = {}): void {
    const projectId = testUuid(`дело ${name}`);
    const own = { projectId, name, polisId, ownPolisId: polisId };
    this.deals.push({ ...own, since: { at: on(1) }, ...deal });
  }

  /** Заведена 1 января, ведёт Борис; есть внешняя, `goalId`, — примет Вера. */
  goal(name: string, said: Goal = {}): string {
    const { in: polisId = this.site, since = on(1), ...deal } = said;
    const projectId = testUuid(name);
    const { goalId, closed } = deal;
    const nested = goalId && { acceptorIds: [VERA] };
    this.deals.push({
      ...{ projectId, name, polisId, managerId: BORIS, since: { at: since } },
      ...nested,
      ...deal,
    });
    this.places.push({
      ...{ polisId, goalId: projectId, kind: 'goal', name },
      ...{ parentId: goalId ?? polisId, closed: closed !== undefined },
    });
    return projectId;
  }

  /** Задача Анны; `place` — цель, а полис — в «Текущих». */
  task(place: string, text: string, said: Partial<DealTask> = {}): string {
    const taskId = testUuid(text);
    const goal = this.places.find(({ goalId }) => goalId === place);
    this.tasks.push({
      ...{ taskId, text, polisId: goal?.polisId ?? place, state: 'active' },
      ...(goal && { goalId: place }),
      ...(!said.agent && { assigneeId: ANN }),
      since: { at: on(2) },
      ...said,
    });
    return taskId;
  }

  /** Сделанная: закрыла Вера; запись о ней — та, что даёт «Отчётность». */
  done(
    place: string,
    text: string,
    when: number,
    said: Partial<DealTask> = {},
  ): void {
    const closed = { at: when, by: VERA };
    const id = this.task(place, text, { state: 'done', closed, ...said });
    const { from, to } = this.window;
    if (when < from || when >= to) return;
    this.note(place, text, when, { kind: 'task', id, personId: ANN });
  }

  /** Запись о работе Анны. */
  note(
    place: string,
    text: string,
    when: number,
    said: Partial<DayRecord> = {},
  ): void {
    const goal = this.places.find(({ goalId }) => goalId === place);
    const { polisId = place, goalId } = goal ?? {};
    const id = testUuid(`${text} ${when}`);
    const about = { kind: 'work', personId: ANN } as const;
    this.records.push({
      ...about,
      id,
      polisId,
      goalId,
      at: when,
      text,
      ...said,
    });
  }

  /** Отчёт приложения о месте, общий; назван человек — о нём. */
  send(place: string, text: string, said: Partial<DayRecord> = {}): void {
    const from = {
      kind: 'report',
      app: 'school',
      personId: undefined,
    } as const;
    this.note(place, text, at(12), { ...from, ...said });
  }

  mark(...places: readonly string[]): void {
    this.marked.push(...places);
  }

  /** Рассказ приложения о месте. */
  tell(place: string, text: string, said: Partial<Told> = {}): void {
    this.told.set(place, { text, made: 'app', alone: true, ...said });
  }

  week(): this {
    this.window = WEEK;
    this.scope = 'open';
    return this;
  }

  /** Из чего складывают: без рассказов и без того, что в структуру попадёт. */
  standing() {
    const { places, deals, tasks, records, window } = this;
    const marks = new NearestMark(
      places.filter(({ kind }) => kind !== 'goal'),
      deals,
      this.marked.map((uuid) =>
        expectOk(ReportingMarkAr.create({ uuid, mark: 'auto' }, ANN, 0)),
      ),
    );
    return { places, deals, tasks, records, marks, window };
  }

  /** Все места, о которых есть что сказать. */
  all() {
    const { told, scope } = this;
    return placeDeeds({ ...this.standing(), told, scope });
  }

  /** Структура места; сказать нечего — ошибка теста. */
  of(place: string): PlaceDeeds {
    const found = this.all().get(place);
    if (!found) throw new Error(`Итога нет: ${place}`);
    return found.deeds;
  }

  has(place: string): boolean {
    return this.all().has(place);
  }

  /** Строка проекта у компании. */
  row(place: string, above = this.company) {
    return this.of(above).projects?.find(
      ({ polisId, goalId }) => (goalId ?? polisId) === place,
    );
  }

  /** Имена целей по порядку строк. */
  goalsOf(place: string): (string | undefined)[] {
    return this.names(this.of(place).goals?.map(({ goalId }) => goalId));
  }

  names(ids: readonly string[] = []): (string | undefined)[] {
    const named = new Map(
      this.places.map(({ goalId, polisId, name }) => [goalId ?? polisId, name]),
    );
    return ids.map((id) => named.get(id));
  }
}
