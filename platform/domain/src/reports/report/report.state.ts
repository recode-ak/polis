import { actionInput, TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Больше минут за день у одного человека не бывает. */
export const DAY_MINUTES = 1440;

/** Поля отчёта — для хранения, операций и ответов. */
export const ReportFields = {
  polisId: F.uuid('полиса, к которому отчёт'),
  goalId: v.pipe(
    v.optional(F.uuid('цели')),
    v.description('Цель этого полиса; нет — отчёт к самому полису'),
  ),
  day: F.day('За какой день, ГГГГ-ММ-ДД'),
  text: TextFields.block('Что сделано'),
  personId: F.uuid('человека, чей это труд'),
  line: TextFields.line('Что сделал этот человек'),
  minutes: F.int('Время людей в минутах, со слов приложения'),
};

/** Строка общего отчёта: человек и его часть. */
const lineOf = <S extends v.GenericSchema<string>>(text: S) =>
  v.strictObject({ personId: ReportFields.personId, text });

/** Одна редакция слов: строки людей меняются вместе с текстом. */
const EDITION = {
  text: ReportFields.text,
  people: v.pipe(
    v.optional(v.array(lineOf(ReportFields.line))),
    v.description('Строки о людях, в присланном порядке; нет — без них'),
  ),
  /** Пределы держит вход: сменённый предел закрыл бы прежние отчёты. */
  minutes: v.pipe(
    v.optional(ReportFields.minutes),
    v.description(
      'Время людей в минутах, со слов приложения; разных людей — складывается, в отчёте о человеке — его время. Нет — не назвали',
    ),
  ),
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
const ReportRow = v.strictObject({
  ...BaseEntityFields,
  polisId: ReportFields.polisId,
  goalId: ReportFields.goalId,
  day: ReportFields.day,
  personId: v.pipe(
    v.optional(ReportFields.personId),
    v.description('Чей это труд; нет — общий отчёт'),
  ),
  by: v.pipe(
    v.optional(F.uuid('того, кто записал')),
    v.description('Кто записал; нет — записало приложение, app'),
  ),
  app: v.pipe(
    v.optional(F.string('Имя приложения')),
    v.description('Какое приложение записало; нет — записал человек, by'),
  ),
  at: F.timestamp('записи; правка его не меняет'),
  /**
   * Записавший может их стереть, поэтому в журнал операций они не идут: скрыт
   * весь объект, иначе прежние редакции легли бы туда открыто.
   */
  words: v.pipe(
    v.optional(F.sensitive(WordsVo)),
    v.description('Слова отчёта и прежние редакции; нет — стёрты'),
  ),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания слов')),
    v.description('Когда записавший стёр слова, все редакции; нет — не стирал'),
  ),
});

/** Записал кто-то один; строки людей — у общего, минуты — от приложения; слова либо есть, либо стёрты. */
export const ReportState = v.pipe(
  ReportRow,
  v.check(
    ({ by, app }) => (by === undefined) !== (app === undefined),
    'Отчёт записывает либо человек, либо приложение',
  ),
  v.check(
    ({ personId, words }) =>
      personId === undefined ||
      (words?.people === undefined &&
        !words?.previous?.some(({ people }) => people !== undefined)),
    'Строки о людях бывают только у общего отчёта',
  ),
  v.check(
    ({ app, words }) =>
      app !== undefined ||
      (words?.minutes === undefined &&
        !words?.previous?.some(({ minutes }) => minutes !== undefined)),
    'Минуты бывают только у отчёта приложения',
  ),
  v.check(
    ({ words, erasedAt }) => (words === undefined) !== (erasedAt === undefined),
    'У отчёта либо слова, либо след стёртых',
  ),
);

export type ReportState = v.InferOutput<typeof ReportState>;

/** Слова на входе действий: с пределом длины и мимо журнала операций. */
export const ReportInputFields = {
  text: v.pipe(
    F.sensitive(TextLimits.block(ReportFields.text)),
    v.description('Что сделано, до 4000 знаков'),
  ),
  people: v.pipe(
    v.optional(
      F.sensitive(
        v.pipe(
          v.array(lineOf(TextLimits.line(ReportFields.line))),
          v.minLength(1, 'Нужна хотя бы одна строка'),
          v.check(
            (lines) =>
              new Set(lines.map(({ personId }) => personId)).size ===
              lines.length,
            'Человек в списке — один раз',
          ),
        ),
      ),
    ),
    v.description(
      'Строки о людях в общем отчёте: по одной на человека, до 500 знаков, без переносов и табуляций, порядок сохраняется; состоят ли они в полисе, не проверяется; нет — без строк',
    ),
  ),
  minutes: v.pipe(
    v.optional(
      F.sensitive(
        v.pipe(
          ReportFields.minutes,
          v.minValue(1, 'Нужна хотя бы минута; не знаешь — не присылай'),
          // Ловит миллисекунды вместо минут и держит сумму числом.
          v.maxValue(1_000_000, 'Нужно не больше 1 000 000 минут'),
        ),
      ),
    ),
    v.description(
      'Время людей в минутах, только в отчёте приложения. В общем — от 1 до 1 000 000, время разных людей складывается: двое по часу — 120. В отчёте о человеке, personId, — его время, до 1440. Это слова приложения, их никто не проверяет; нет — времени не знаешь',
    ),
  ),
};

/** Куда и за какой день — одинаково у приложения и у человека. */
export const NewReportInput = {
  reportId: v.pipe(
    ReportState.entries.uuid,
    v.description(
      'Id нового отчёта от клиента: по нему узнаётся повтор, поэтому второй раз шли тот же',
    ),
  ),
  polisId: ReportFields.polisId,
  goalId: ReportFields.goalId,
  day: ReportFields.day,
  text: ReportInputFields.text,
};

/** Отчёт приложения: об одном человеке или общий, со строками или без. */
export const AppReportInput = v.pipe(
  actionInput({
    ...NewReportInput,
    personId: ReportState.entries.personId,
    people: ReportInputFields.people,
    minutes: ReportInputFields.minutes,
  }),
  v.check(
    ({ personId, people }) => personId === undefined || people === undefined,
    'Одно из двух: personId — отчёт об одном человеке; people — строки общего отчёта',
  ),
  v.check(
    ({ personId, minutes = 0 }) =>
      personId === undefined || minutes <= DAY_MINUTES,
    'О человеке — не больше 1440 минут: больше в сутках нет',
  ),
);
