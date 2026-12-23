import type { ProjectNow } from './project.ar.types';
import type { ProjectRecordVo, ProjectState, RecordOf } from './project.state';
import { ProjectTexts } from './project-texts';

/** Новое, если его назвали; `null` — снять. */
const renewed = (
  said: string | null | undefined,
  now: string | undefined,
): string | undefined => (said === undefined ? now : (said ?? undefined));

/** Проект по его записям, кроме плана: каким его завели и что меняли. */
export class ProjectProfile {
  private current: ProjectNow;

  /** Проект, каким его завели; `texts` — слова тех записей, что применят. */
  constructor(
    { name, result, customer, managerId, due }: RecordOf<'created'>,
    private readonly texts: ProjectTexts,
  ) {
    this.current = {
      name,
      result,
      resultChangedAt: undefined,
      customer,
      managerId,
      due,
      firstDue: due,
      dueMoves: 0,
      repos: [],
      state: 'open',
      closed: undefined,
    };
  }

  /** Проект после всех записей. */
  static of(records: ProjectState['records']): ProjectNow {
    const profile = new ProjectProfile(records[0], new ProjectTexts(records));
    for (const record of records) profile.apply(record);
    return profile.now();
  }

  now(): ProjectNow {
    return this.current;
  }

  /** Следующая запись по порядку; записи о стадиях проекта не меняют. */
  apply(record: ProjectRecordVo): void {
    const { by, at } = record;
    switch (record.kind) {
      case 'changed':
        this.change(record);
        break;
      case 'managerAssigned':
        this.update({ managerId: record.managerId });
        break;
      case 'repoConnected': {
        const connected = { repo: record.repo, by, at };
        this.update({ repos: [...this.current.repos, connected] });
        break;
      }
      case 'repoDisconnected': {
        const { repos } = this.current;
        this.update({
          repos: repos.filter(({ repo }) => repo !== record.repo),
        });
        break;
      }
      case 'completed':
        this.update({ state: 'completed', closed: { by, at } });
        break;
      case 'stopped': {
        const reason = this.texts.words(record, 'reason');
        this.update({ state: 'stopped', closed: { by, at, reason } });
        break;
      }
    }
  }

  /** Назвать срок впервые — не перенос; снять названный — перенос. */
  private change(record: RecordOf<'changed'>): void {
    const { name, result, resultChangedAt, customer, due, firstDue, dueMoves } =
      this.current;
    const isDueMoved = record.due !== undefined && firstDue !== undefined;
    this.update({
      name: record.name ?? name,
      result: record.result ?? result,
      resultChangedAt:
        record.result === undefined ? resultChangedAt : record.at,
      customer: renewed(record.customer, customer),
      due: renewed(record.due, due),
      firstDue: firstDue ?? record.due ?? undefined,
      dueMoves: isDueMoved ? dueMoves + 1 : dueMoves,
    });
  }

  private update(change: Partial<ProjectNow>): void {
    this.current = { ...this.current, ...change };
  }
}
