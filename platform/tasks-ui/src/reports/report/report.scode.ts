import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ExternalListPersonReportsUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
import { CoreErrors, type DomainError, err, ok, type Result } from 'dmg-core';
import {
  type ActionSteps,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  type ParamsOf,
  ScreenCode,
  type ScreenNote,
} from 'dmg-ui';
import type { Subject } from '../../tasks-ui.types';
import { clip } from '../../words/clip';
import { placeWords } from '../../words/place-words';
import { shownIf } from '../../words/shown-if';
import { stillRunning } from '../../words/task-refusals';
import { MAX_REASON } from '../../words/task-words';
import { UnreadErrors, unreadAs } from '../../words/unread';
import { MyReportsScreenDef } from '../my-reports/my-reports.screen';
import { ownReports } from '../own-reports';
import { Calendar } from '../words/calendar';
import { ReportScreenDef } from './report.screen';

type Screen = typeof ReportScreenDef;
type Data = DataOf<Screen>;
type At = { readonly params: ParamsOf<Screen> };

const { notes } = ReportScreenDef;

/** Не прошло: что сказать над свежей записью. */
const LATE: Readonly<Record<string, ScreenNote>> = {
  [ReportErrors.ERASED.code]: notes.erased,
  [ReportErrors.NOTHING_CHANGED.code]: notes.same,
  [CoreErrors.ACCESS_DENIED.code]: notes.notYours,
  [CoreErrors.REQUEST_CONFLICT.code]: notes.recorded,
  [CoreErrors.SERVICE_UNAVAILABLE.code]: notes.lost,
};

/** Экран остаётся и перечитывается; иной отказ скажет само перечитывание. */
const after = {
  done: ({ params }: At) => ReportScreenDef.at(params),
  caught: ({ params }: At, error: DomainError) => {
    const to = ReportScreenDef.at(params);
    const note = stillRunning(error) ? notes.running : LATE[error.code];
    return note === undefined ? to : { to, note: note.with() };
  },
};

const written = shownIf(({ words }: Data) => words !== undefined);

const unread = (error: DomainError) =>
  err(unreadAs(error, UnreadErrors.REPORT_UNREAD));

export class ReportScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: запись из чужого полиса для него — «такой нет». */
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    revise: {
      command: ({ params: { reportId }, input }) => ({ reportId, ...input }),
      ...after,
    },
    erase: {
      command: ({ params: { reportId } }) => ({ reportId }),
      ...after,
    },
    list: { done: () => MyReportsScreenDef.at({}) },
    leave: { done: () => ReportScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    revise: written,
    erase: written,
  };

  override async load({
    params: { reportId, day },
    read,
    context,
  }: LoadContext<Screen, Subject>): Promise<Result<Data, DomainError>> {
    const { timeZone, subject } = context;
    if (subject === undefined) return ReportErrors.NOT_FOUND.err({ reportId });
    const personId = subject.uuid;
    const [found, polises] = await Promise.all([
      read(ExternalListPersonReportsUcDef, {
        personId,
        from: day,
        to: day,
        timeZone,
      }),
      read(ExternalListPolisesUcDef, {}),
    ]);
    if (!found.ok) return unread(found.error);
    if (!polises.ok) return unread(polises.error);
    const own = { app: this.app, personId };
    const report = ownReports(found.value.entries, polises.value, own).find(
      ({ id }) => id === reportId,
    );
    if (report === undefined) return ReportErrors.NOT_FOUND.err({ reportId });
    const { words } = report;
    return ok({
      when: new Calendar({ timeZone }).words(day),
      where: placeWords(report),
      ...(words === undefined ? {} : { words: clip(words.text, MAX_REASON) }),
    });
  }
}
