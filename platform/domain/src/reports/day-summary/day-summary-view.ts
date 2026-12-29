import { PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { EndingWeekField } from '../week-summary/ending-week';
import { DaySummaryState } from './day-summary.state';

const { uuid, day, from, to, timeZone } = DaySummaryState.entries;

export const PolisVo = v.object({
  polisId: F.uuid('полиса'),
  name: F.string('Имя полиса сейчас'),
});
export const GoalVo = v.object({
  projectId: F.uuid('цели'),
  name: F.string('Имя цели сейчас'),
});

/** Помеха итога дня. */
export const BlockerVo = v.object({
  text: v.pipe(
    F.string('Что мешает'),
    v.description('Что мешает, как записано; до 200 знаков'),
  ),
  topic: v.pipe(
    v.optional(F.string('Тема работы')),
    v.description('Над чем работали, когда помеха встретилась; нет — без темы'),
  ),
  polis: v.pipe(PolisVo, v.description('Чья помеха: полис, где стояло дело')),
  goal: v.pipe(
    v.optional(GoalVo),
    v.description('Чья помеха: цель; нет — самого полиса'),
  ),
  maybeCleared: v.pipe(
    v.optional(
      v.object({
        kind: v.pipe(
          v.string(),
          v.description('Род записи, как в listSummaryEntries'),
        ),
        id: F.uuid('записи'),
      }),
    ),
    v.description(
      'Запись, после которой помеха, возможно, снята: в той же теме позже записали без помехи или модель решила, что её сняли. Бывает и не так. Показывай помеху целиком, с пометкой «возможно, снята» и ходом к записи, не зачёркивай и не прячь. Записи в listSummaryEntries нет — её стёрли; нет поля — помеха живая',
    ),
  ),
});

const WordsVo = v.object({
  text: v.pipe(
    F.string('Что сделано'),
    v.description(
      'Что сделано, а не принято. До 600 знаков, а рассказало приложение — до 4000; перечень — до 10 строк и «И ещё N»',
    ),
  ),
  people: v.pipe(
    v.optional(
      v.array(
        v.object({
          person: v.pipe(PersonVo, v.description('О ком строка')),
          text: v.pipe(
            v.optional(F.string('Что сделал этот человек')),
            v.description('До 500 знаков; нет — о нём весь итог'),
          ),
        }),
      ),
    ),
    v.description('По строке на человека; нет — без них, у компании всегда'),
  ),
  blockers: v.pipe(
    v.optional(v.array(BlockerVo)),
    v.description(
      'Что мешает к концу дня, по порядку показа: живые раньше «возможно, снятых», сперва по одной от каждого места. У цели до 20, выше — до 5; нет — не названо ничего',
    ),
  ),
  moreBlockers: v.pipe(
    v.optional(F.int('Сколько помех не поместилось')),
    v.description('Сколько ещё помех, и «возможно, снятых»; нет — видны все'),
  ),
});

/** Итог дня в ответе; пределы длины держит сборка, а не схема. */
export const DaySummaryVo = v.object({
  id: uuid,
  polis: v.pipe(
    PolisVo,
    v.description('О ком итог; у цели — полис, где она стояла при сборке'),
  ),
  goal: v.pipe(
    v.optional(GoalVo),
    v.description('О какой цели итог; нет — о самом полисе'),
  ),
  ...{ day, from, to, timeZone },
  words: v.pipe(
    F.sensitive(WordsVo),
    v.description('Итог словами: текст, люди и помехи'),
  ),
  standing: DaySummaryState.entries.standing,
  minutes: v.pipe(
    DaySummaryState.entries.minutes,
    v.description(
      'Время людей в минутах, со слов приложений: сумма по их общим отчётам на миг сборки. Назвали не все — сложено названное, и сумма неполная. С часами «Труда» не складывай: те измерены. Нет — времени не назвал никто',
    ),
  ),
  made: v.pipe(
    v.string(),
    v.description(
      'Чем составлен: model — пересказ модели, он бывает неточен; record — единственная запись как есть; app — прислало приложение; list — перечень: модель не ответила или дело помечено; none — дело помечено, а приложение ничего не прислало, в тексте «Данных нет». Незнакомое показывай как model',
    ),
  ),
  week: EndingWeekField,
  missed: v.pipe(
    F.int('Сколько записей не вошло'),
    v.description(
      'Сколько записей того же промежутка сейчас стоит здесь и внутри, а в итог не вошло: опоздали или пришли с переданной целью. Сами они — в listSummaryEntries',
    ),
  ),
});
