import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

const WeekdayField = (about: string) =>
  v.pipe(
    F.int(`${about}, 1–7, понедельник — 1`),
    v.minValue(1, 'Нужен день недели от 1 до 7'),
    v.maxValue(7, 'Нужен день недели от 1 до 7'),
  );

/** День недели и час отчёта — для хранения, операций и ответов. */
export const WeekTimeFields = {
  weekday: WeekdayField('День недели, когда складывают отчёт за неделю'),
  hour: v.pipe(
    F.int('Час, когда складывают отчёт за неделю, 0–23'),
    v.minValue(0, 'Нужен час от 0 до 23'),
    v.maxValue(23, 'Нужен час от 0 до 23'),
  ),
};

export const WeekDaysFields = {
  from: F.day('Первый день недели, ГГГГ-ММ-ДД'),
  to: F.day('Последний день недели, включительно, ГГГГ-ММ-ДД'),
};

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const CompanyWeekState = v.strictObject({
  ...BaseEntityFields,
  rules: v.pipe(
    v.array(
      v.strictObject({
        since: F.day('С какого дня действует, ГГГГ-ММ-ДД'),
        last: WeekdayField('Каким днём кончается неделя'),
      }),
    ),
    v.description(
      'Как дни делятся на недели, от ранних к поздним; до первого правила и без правил — с понедельника по воскресенье',
    ),
  ),
  named: v.pipe(
    v.optional(
      v.strictObject({
        ...WeekTimeFields,
        by: F.uuid('организатора, который назвал'),
        at: F.timestamp('когда назвал'),
      }),
    ),
    v.description(
      'День и час, названные последними, прежних не храним; нет — обычные',
    ),
  ),
  upTo: F.day(
    'По какой день недели обработаны, ГГГГ-ММ-ДД: в них больше ничего не положат',
  ),
  started: v.pipe(
    v.optional(
      v.strictObject({
        ...WeekDaysFields,
        gatherAt: F.timestamp('когда неделю положено было собрать'),
        at: F.timestamp('когда сборку начали'),
      }),
    ),
    v.description(
      'Неделя, которую собирают: смена расписания её не касается; нет — ничего не собирают',
    ),
  ),
  deedsFrom: v.pipe(
    v.optional(F.day('С какого дня отчёты складываются из дел, ГГГГ-ММ-ДД')),
    v.description(
      'Первый день первой недели, сложенной из дел: прежние — словами, и строки у них прежние; нет — таких ещё не было',
    ),
  ),
});

export type CompanyWeekState = v.InferOutput<typeof CompanyWeekState>;

/** Ближайшая необработанная неделя — для ответов. */
export const NextWeekVo = v.pipe(
  v.object({
    ...WeekDaysFields,
    gatherAt: v.pipe(
      F.timestamp('когда сложат отчёт за неё'),
      v.description(
        'Миг, когда начнут складывать отчёт; прошёл — его складывают сейчас или в ближайший час.',
      ),
    ),
  }),
  v.description(
    'Ближайшая неделя, отчёт за которую ещё не сложен. Первая после смены дня короче семи дней',
  ),
);
