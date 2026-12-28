import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListPersonReportsUcDef } from '@polis/domain/reports/contract';
import { type DomainError, ok, type Result } from 'dmg-core';
import {
  type ActionSteps,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  ScreenCode,
} from 'dmg-ui';
import type { Subject } from '../../tasks-ui.types';
import { clip } from '../../words/clip';
import { DayWords } from '../../words/day-words';
import { pageOf } from '../../words/page';
import { placeWords } from '../../words/place-words';
import { shownIf } from '../../words/shown-if';
import { NewReportScreenDef } from '../new-report/new-report.screen';
import { ownReports } from '../own-reports';
import { ReportScreenDef } from '../report/report.screen';
import { Calendar } from '../words/calendar';
import { MyReportsScreenDef } from './my-reports.screen';

type Screen = typeof MyReportsScreenDef;
type Data = DataOf<Screen>;

/** За сколько дней список, вместе с сегодняшним. */
const DAYS = 30;

/** Знаков записи в строке списка. */
const MAX_LABEL = 80;

export class MyReportsScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: записей из чужих полисов здесь нет. */
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    // Id и день — в миг нажатия: список мог быть открыт со вчера.
    write: {
      done: ({ context }) =>
        NewReportScreenDef.at({
          reportId: crypto.randomUUID(),
          day: new Calendar(context).today,
        }),
    },
    open: {
      done: ({ data, input: { reportId } }) => {
        const chosen = data.reports.find((one) => one.reportId === reportId);
        if (chosen === undefined) {
          throw new Error('myReports: такой строки на экране нет');
        }
        return ReportScreenDef.at({ reportId, day: chosen.day });
      },
    },
    previous: {
      done: ({ data }) => MyReportsScreenDef.at({ page: data.page - 1 }),
    },
    next: {
      done: ({ data }) => MyReportsScreenDef.at({ page: data.page + 1 }),
    },
    leave: { done: () => MyReportsScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    open: shownIf(({ reports }: Data) => reports.length > 0),
    previous: shownIf(({ page }: Data) => page > 0),
    next: shownIf(({ page, last }: Data) => page < last),
  };

  override async load({
    params,
    read,
    context,
  }: LoadContext<Screen, Subject>): Promise<Result<Data, DomainError>> {
    const personId = context.subject?.uuid;
    if (personId === undefined) return ok({ page: 0, last: 0, reports: [] });
    const { timeZone } = context;
    const calendar = new Calendar({ timeZone });
    const [found, polises] = await Promise.all([
      read(ExternalListPersonReportsUcDef, {
        personId,
        from: calendar.ago(DAYS - 1),
        to: calendar.today,
        timeZone,
      }),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!found.ok) return found;
    if (!polises.ok) return polises;
    // polis отдаёт от давних к новым.
    const own = ownReports(found.value.entries, polises.value, {
      app: this.app,
      personId,
    }).reverse();
    const { rows, page, last } = pageOf(own, params.page);
    const days = new DayWords({ timeZone });
    return ok({
      page,
      last,
      reports: rows.map(({ id, day, words, ...where }) => {
        const label =
          words === undefined ? 'запись стёрта' : clip(words.text, MAX_LABEL);
        const line = `${days.day(day)} · ${placeWords(where)} — ${label}`;
        return { reportId: id, day, label, line };
      }),
    });
  }
}
