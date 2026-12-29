import { actionInput } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { NewReportInput, ReportFields } from '../report/report.state';

/** Поля присланной недели — для хранения и операции. */
const WeekFields = {
  personId: v.pipe(
    v.optional(ReportFields.personId),
    v.description('О чьём труде; только вместе с целью. Нет — общий отчёт'),
  ),
  from: F.day('Первый день недели, ГГГГ-ММ-ДД'),
  to: F.day('Последний день недели, включительно, ГГГГ-ММ-ДД'),
};

type Week = {
  readonly goalId?: string | undefined;
  readonly personId?: string | undefined;
  readonly from: string;
  readonly to: string;
};

const personHasGoal = ({ goalId, personId }: Week): boolean =>
  personId === undefined || goalId !== undefined;
const PERSON_HAS_GOAL = 'О человеке — только к цели: назови goalId';
const isInOrder = ({ from, to }: Week): boolean => from <= to;
const IN_ORDER = 'Последний день недели — не раньше первого';

/** Одна редакция слов. */
const EDITION = {
  text: ReportFields.text,
  at: F.timestamp('этой редакции'),
};

const WordsVo = v.strictObject({
  ...EDITION,
  previous: v.pipe(
    v.optional(v.array(v.strictObject(EDITION))),
    v.description(
      'Прежние редакции от старой к новой; нет — слова не исправляли',
    ),
  ),
});

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
const WeekReportRow = v.strictObject({
  ...BaseEntityFields,
  polisId: ReportFields.polisId,
  goalId: ReportFields.goalId,
  ...WeekFields,
  app: F.string('Какое приложение записало'),
  at: F.timestamp('записи; правка его не меняет'),
  /** Скрыт весь объект, как у отчёта о дне: в журнал операций слова не идут. */
  words: v.pipe(
    v.optional(F.sensitive(WordsVo)),
    v.description('Слова отчёта и прежние редакции; нет — стёрты'),
  ),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания слов')),
    v.description('Когда приложение стёрло слова, все редакции; нет — есть'),
  ),
});

/** О человеке — только в цели; слова либо есть, либо стёрты. */
export const WeekReportState = v.pipe(
  WeekReportRow,
  v.check((week) => personHasGoal(week), PERSON_HAS_GOAL),
  v.check((week) => isInOrder(week), IN_ORDER),
  v.check(
    ({ words, erasedAt }) => (words === undefined) !== (erasedAt === undefined),
    'У отчёта либо слова, либо след стёртых',
  ),
);

export type WeekReportState = v.InferOutput<typeof WeekReportState>;

const { day: _day, ...PLACE_AND_TEXT } = NewReportInput;

/** Отчёт приложения за неделю: общий или, у цели, об одном человеке. */
export const AppWeekInput = v.pipe(
  actionInput({ ...PLACE_AND_TEXT, ...WeekFields }),
  v.check((week) => personHasGoal(week), PERSON_HAS_GOAL),
  v.check((week) => isInOrder(week), IN_ORDER),
);
