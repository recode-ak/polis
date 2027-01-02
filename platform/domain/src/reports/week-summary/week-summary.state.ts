import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import {
  Blocker,
  DaySummaryState,
  EntryRef,
} from '../day-summary/day-summary.state';
import { DeedsField } from '../deeds/deeds.state';

const { polisId, goalId, timeZone, standing, model } = DaySummaryState.entries;

/** Помеха прежней недели: как у итога дня, и ещё дни. */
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

/**
 * Схема строгая: незнакомое поле останавливает чтение, а не стирается. Словами,
 * из итогов дней, собраны прежние недели: они лежат как есть.
 */
export const WeekSummaryState = v.pipe(
  v.strictObject({
    ...BaseEntityFields,
    ...{ polisId, goalId },
    from: F.day('Первый день недели, ГГГГ-ММ-ДД'),
    to: F.day('Последний день недели, включительно, ГГГГ-ММ-ДД'),
    startsAt: F.timestamp('начала недели, включительно'),
    endsAt: F.timestamp('конца недели, не включая его'),
    timeZone,
    deeds: v.pipe(
      DeedsField,
      v.description('Отчёт структурой дел; нет — неделя прежняя, словами'),
    ),
    quiet: v.pipe(
      v.optional(v.literal(true)),
      v.description(
        'За неделю ничего не двигалось; нет — двигалось или неделя прежняя',
      ),
    ),
    entered: v.pipe(
      v.optional(v.array(EntryRef)),
      v.description(
        'Записи недели здесь и внутри, какими их застала сборка; нет — неделя прежняя, их помнят итоги дней',
      ),
    ),
    /** Слова людей в журнал операций не идут, как и у итога дня. */
    words: v.pipe(
      v.optional(F.sensitive(WordsVo)),
      v.description('Отчёт словами: текст и помехи; нет — он в deeds'),
    ),
    standing,
    made: v.pipe(
      v.picklist(['deeds', 'model', 'day', 'list']),
      v.description(
        'Чем составлен: deeds — из дел. У прежних: model — пересказ модели, day — единственный итог дня как есть, list — перечень итогов дней',
      ),
    ),
    model,
    days: v.pipe(
      v.array(F.uuid('итога дня')),
      v.description(
        'Итоги дней этого места, из которых составлена прежняя; у недели из дел — пусто',
      ),
    ),
    weeks: v.pipe(
      v.array(F.uuid('присланной недели')),
      v.description(
        'Вошедшие в прежнюю недели мест внутри, присланные приложением; у недели из дел — пусто',
      ),
    ),
  }),
  v.check(
    ({ words, deeds }) => !words !== !deeds,
    'Нужно одно из двух: deeds или words',
  ),
);

export type WeekSummaryState = v.InferOutput<typeof WeekSummaryState>;
export type WeekBlocker = v.InferOutput<typeof WeekBlocker>;
