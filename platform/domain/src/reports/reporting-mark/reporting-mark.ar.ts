import type { Author } from '@polis/kernel';
import {
  Aggregate,
  AggregateDef,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import {
  markSaid,
  type ReportingMark,
  ReportingMarkState,
} from './reporting-mark.state';

export const ReportingMarkArDef = AggregateDef.define({
  name: 'reportingMark',
  label: 'Метка отчётности',
  description:
    'Метка на цели или полисе: внутрь за итогом дня не ходить, итог — присланное приложением. Действует на всё, что внутри; своя ближе внешней. Ставит организатор или приложение-хозяин. Id записи — id цели или полиса; снятая метка — запись без неё. Событий нет: нынешнюю отдаёт getReportingMark, прежних не храним.',
  state: ReportingMarkState,
  events: {},
  errors: {},
});

type CreateMark = {
  /** Цель или полис. */
  readonly uuid: string;
  /** Нет — снята: у проекта так снимают метку цели, которой он был. */
  readonly mark: ReportingMark | undefined;
};

export class ReportingMarkAr extends Aggregate<typeof ReportingMarkArDef> {
  private constructor(state: ReportingMarkState) {
    super(ReportingMarkArDef, state);
  }

  static create(
    { uuid, mark }: CreateMark,
    by: Author,
    at: Timestamp,
  ): Result<ReportingMarkAr, never> {
    const state = ReportingMarkAr.newState(uuid, at);
    return ok(new ReportingMarkAr({ ...state, ...markSaid(mark, by, at) }));
  }

  static restore(snapshot: ReportingMarkState): ReportingMarkAr {
    return new ReportingMarkAr(snapshot);
  }

  /** Нет — сняли. */
  get mark(): ReportingMark | undefined {
    return this.state.mark;
  }

  /** Кто и когда поставил или снял. */
  get said(): Pick<ReportingMarkState, 'by' | 'app' | 'at'> {
    const { by, app, at } = this.state;
    return { by, app, at };
  }

  /** Прежняя метка и кто её ставил не остаются. */
  set(
    mark: ReportingMark | undefined,
    by: Author,
    at: Timestamp,
  ): Result<void, never> {
    return this.change(at, (draft) => {
      Object.assign(draft, markSaid(mark, by, at));
      return ok();
    });
  }
}
