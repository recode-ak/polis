import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { SummaryTimeFields } from '../company-day/company-day.state';
import { DeedsField } from '../deeds/deeds.state';

/** Запись дня: чья она, видно по роду, id — свой у каждого. */
export const EntryRef = v.strictObject({
  kind: v.pipe(
    v.picklist(['report', 'task', 'work'], 'Нужен report, task или work'),
    v.description('Отчёт, закрытое поручение или работа с агентом'),
  ),
  id: F.uuid('записи'),
});

const PLACE = {
  polisId: F.uuid('полиса'),
  goalId: v.pipe(
    v.optional(F.uuid('цели')),
    v.description('Цель, стоявшая в полисе; нет — сам полис'),
  ),
};

const PersonLine = v.strictObject({
  personId: F.uuid('человека'),
  text: v.pipe(
    v.optional(F.string('Что сделал этот человек')),
    v.description('Нет — о нём весь итог'),
  ),
});

export const Blocker = v.strictObject({
  ...PLACE,
  topic: v.optional(F.string('Тема работы, где помеха записана')),
  text: F.string('Что мешает, как записано'),
  at: F.timestamp('записи с этой помехой'),
  maybeCleared: v.pipe(
    v.optional(EntryRef),
    v.description(
      'Запись, после которой помеха, возможно, снята: в той же теме позже записали без помехи. Бывает и не так. Запись потом стёрли — пометка остаётся; нет — помеха живая',
    ),
  ),
});

/** Пределы длины держит сборка: в схеме сменённый предел закрыл бы прежние итоги. */
const WordsVo = v.strictObject({
  text: F.string('Что сделано, а не принято'),
  people: v.pipe(
    v.array(PersonLine),
    v.description('По строке на человека; у компании — пусто'),
  ),
  blockers: v.pipe(
    v.array(Blocker),
    v.description(
      'Что мешает к концу дня: все, кроме повторов, по порядку показа, живые раньше помеченных',
    ),
  ),
});

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
const DaySummaryFields = v.strictObject({
  ...BaseEntityFields,
  ...PLACE,
  day: F.day('За какой день, ГГГГ-ММ-ДД'),
  from: F.timestamp('начала промежутка, включительно'),
  to: F.timestamp('конца промежутка, не включая его'),
  timeZone: SummaryTimeFields.timeZone,
  /** Слова людей в журнал операций не идут, как и у отчёта. */
  words: v.pipe(
    v.optional(F.sensitive(WordsVo)),
    v.description(
      'Итог словами: текст, люди и помехи; нет — он в deeds или сказать нечего',
    ),
  ),
  deeds: DeedsField,
  standing: v.pipe(
    v.optional(
      v.strictObject({
        due: v.optional(F.day('Срок, ГГГГ-ММ-ДД')),
        accepted: v.optional(F.int('Сколько принял человек')),
        done: v.optional(
          F.int('Сколько выполнило приложение, без приёмки; нет — ни одной'),
        ),
        total: v.optional(F.int('Сколько всего, без остановленных')),
      }),
    ),
    v.description(
      'Срок и счёт принятого у цели и проекта на миг сборки; нет — назвать нечего',
    ),
  ),
  minutes: v.pipe(
    v.optional(F.int('Время людей в минутах')),
    v.description(
      'Время людей в минутах по общим отчётам приложений, сложенное на миг сборки. Назвали не все — сложено названное; нет — не назвал никто',
    ),
  ),
  made: v.pipe(
    v.picklist(['deeds', 'app', 'none', 'model', 'record', 'list']),
    v.description(
      'Чем составлен: deeds — из дел; app — прислало приложение; none — помечено, а приложение ничего не прислало. У прежних: model — пересказ модели, record — единственная запись как есть, list — перечень',
    ),
  ),
  alone: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Рассказало приложение: итог о месте и его целях, без полисов внутри; нет — обо всём, что внутри',
    ),
  ),
  model: v.pipe(
    v.optional(F.string('Имя модели')),
    v.description('Чей это пересказ — у прежних; нет — составлен без модели'),
  ),
  entered: v.pipe(
    v.array(EntryRef),
    v.description('Записи, вошедшие и в него, и в итоги под ним'),
  ),
});

export const DaySummaryState = v.pipe(
  DaySummaryFields,
  v.check(
    ({ words, deeds, made }) => (deeds ? !words : !!words || made === 'none'),
    'Нужно одно из двух: deeds или words; ни того ни другого — только у none',
  ),
);

export type DaySummaryState = v.InferOutput<typeof DaySummaryState>;
export type EntryRef = v.InferOutput<typeof EntryRef>;
export type PersonLine = v.InferOutput<typeof PersonLine>;
export type Blocker = v.InferOutput<typeof Blocker>;
export type SummaryWords = v.InferOutput<typeof WordsVo>;

/** Итог, каким его составили: что останется, когда назовут место и день. */
export type ComposedSummary = Pick<
  DaySummaryState,
  'made' | 'alone' | 'entered' | 'minutes' | 'words' | 'deeds'
>;
