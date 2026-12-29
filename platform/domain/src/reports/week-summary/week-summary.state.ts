import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import {
  Blocker,
  DaySummaryState,
  EntryRef,
} from '../day-summary/day-summary.state';

const { polisId, goalId, timeZone, standing, model } = DaySummaryState.entries;

/** Помеха недели: как у итога дня, и ещё дни. */
const WeekBlocker = v.strictObject({
  ...Blocker.entries,
  day: F.day('Когда о ней сказали в последний раз, ГГГГ-ММ-ДД'),
  maybeCleared: v.pipe(
    v.optional(
      v.strictObject({
        day: F.day('После какого дня она, возможно, снята, ГГГГ-ММ-ДД'),
        entry: v.pipe(
          v.optional(EntryRef),
          v.description(
            'По какой записи это видно в итоге дня; нет — решил пересказ недели',
          ),
        ),
      }),
    ),
    v.description(
      'Помеха, возможно, снята: бывает и не так; нет поля — помеха живая',
    ),
  ),
});

/** Пределы длины держит сборка, как у итога дня. */
const WordsVo = v.strictObject({
  text: F.string('Что сделано за неделю, а не принято'),
  blockers: v.pipe(
    v.array(WeekBlocker),
    v.description(
      'Что мешает к концу недели: все, кроме повторов, по порядку показа, живые раньше помеченных',
    ),
  ),
});

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const WeekSummaryState = v.strictObject({
  ...BaseEntityFields,
  ...{ polisId, goalId },
  from: F.day('Первый день недели, ГГГГ-ММ-ДД'),
  to: F.day('Последний день недели, включительно, ГГГГ-ММ-ДД'),
  startsAt: F.timestamp('начала недели, включительно'),
  endsAt: F.timestamp('конца недели, не включая его'),
  timeZone,
  /** Слова людей в журнал операций не идут, как и у итога дня. */
  words: v.pipe(
    F.sensitive(WordsVo),
    v.description('Отчёт словами: текст и помехи'),
  ),
  standing,
  made: v.pipe(
    v.picklist(['model', 'day', 'list']),
    v.description(
      'Чем составлен: model — пересказ модели; day — единственный итог дня как есть; list — перечень итогов дней: пересказ выключен или модель не ответила',
    ),
  ),
  model,
  days: v.pipe(
    v.array(F.uuid('итога дня')),
    v.description('Итоги дней этого места, из которых он составлен'),
  ),
  weeks: v.pipe(
    v.array(F.uuid('присланной недели')),
    v.description('Вошедшие недели мест внутри, присланные приложением'),
  ),
});

export type WeekSummaryState = v.InferOutput<typeof WeekSummaryState>;
export type WeekBlocker = v.InferOutput<typeof WeekBlocker>;
