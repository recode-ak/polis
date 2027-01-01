import { PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { DaySummaryVo } from '../day-summary/day-summary-view';
import {
  BlockerDay,
  BlockerFields,
  DeedsField,
  OutsideField,
  ProjectRowFields,
  StepsField,
} from '../day-summary/deeds-view';
import { ReportEntryVo } from '../report/report-entry';

const days = (from: string, to: string) => ({
  from: v.pipe(F.day('Первый день'), v.description(from)),
  to: v.pipe(F.day('Последний день'), v.description(to)),
});

/** Помеха недели: как у итога дня, и ещё дни. */
const WeekBlockerVo = v.object({
  ...BlockerFields,
  day: BlockerDay,
  maybeCleared: v.pipe(
    v.optional(
      v.object({
        day: v.pipe(
          F.day('Когда сняли'),
          v.description('День, после которого помеха, возможно, снята'),
        ),
        entry: v.pipe(
          v.optional(
            v.object({
              kind: v.pipe(
                v.string(),
                v.description('Род записи, как в listReports'),
              ),
              id: F.uuid('записи'),
            }),
          ),
          v.description('По какой записи это видно в итоге дня'),
        ),
      }),
    ),
    v.description(
      'Помеха, возможно, снята: так сказано уже в итоге её дня. Бывает и не так: показывай целиком, с пометкой, не прячь. Нет поля — живая, но могли снять и позже: по другим дням недели этого не отмечаем',
    ),
  ),
});

const moreBlockers = v.pipe(
  v.optional(F.int('Сколько помех не поместилось')),
  v.description('Сколько ещё помех, и «возможно, снятых»; нет — видны все'),
);

const EDITION = {
  text: F.string('Что сделано за неделю'),
  at: F.timestamp('этой редакции'),
};

const WordsVo = v.object({
  ...EDITION,
  previous: v.pipe(
    v.optional(v.array(v.object(EDITION))),
    v.description(
      'Прежние редакции от старой к новой, у присланного; нет — слова не исправляли',
    ),
  ),
  blockers: v.pipe(
    v.optional(v.array(WeekBlockerVo)),
    v.description(
      'Помехи из итогов дней, живые раньше «возможно, снятых», — у собранного: у цели до 20, у проекта до 5. У присланного помехи — словами, в text. Нет — не названо ничего',
    ),
  ),
  moreBlockers,
});

const StandingVo = v.pipe(
  v.optional(
    v.object({
      due: v.optional(F.day('Срок, ГГГГ-ММ-ДД')),
      accepted: v.optional(F.int('Сколько принял человек')),
      done: v.optional(
        F.int('Сколько выполнило приложение, без приёмки; нет — ни одной'),
      ),
      total: v.optional(F.int('Сколько всего, без остановленных')),
    }),
  ),
  v.description(
    'Срок и счёт принятого за всё время, а не за неделю. У собранного — на миг сборки; у присланного — только срок, нынешний; об одном человеке — нет. Рядом с deeds срок цели и проекта — здесь. Нет — назвать нечего',
  ),
);

const Made = v.pipe(
  v.string(),
  v.description(
    'Чем составлен: deeds — из дел, поле deeds, а у строки — её steps и goals; app — прислало приложение, один рассказ или несколько, поле words, а у строки — brief; rows — строки о проектах и целях внутри, только у компании и подразделения. У прежних ещё list — перечень из итогов дней (их обычно пересказала модель, неточности бывают и здесь), day — на неделе был один итог дня, он и показан, model — пересказ модели, бывает неточен. Незнакомое показывай по тому, что пришло: words, deeds или rows',
  ),
);

/** Строка компании или подразделения: та же строка проекта, что в дне. */
const WeekRowVo = v.object({
  ...ProjectRowFields,
  made: v.pipe(Made, v.description('Чем составлен отчёт этого места')),
  blockers: v.pipe(
    v.optional(v.array(F.sensitive(WeekBlockerVo))),
    v.description(
      'До пяти первых помех отчёта; нет — не названо или строка из дел: там число, blockersTotal',
    ),
  ),
  moreBlockers: v.pipe(
    moreBlockers,
    v.description(
      'Сколько ещё помех, и «возможно, снятых»; нет — видны все, а у строки из дел его не бывает: смотри blockersTotal',
    ),
  ),
  standing: v.pipe(
    StandingVo,
    v.description(
      'Срок и счёт принятого за всё время, а не за неделю: у прежних недель; у присланного — только срок, нынешний. Нет — назвать нечего или строка из дел: срок там в due',
    ),
  ),
});

/** Что мимо строк. */
const OtherVo = v.object({
  count: F.int('Сколько записей недели мимо строк'),
  blockers: v.pipe(
    v.optional(v.array(F.sensitive(WeekBlockerVo))),
    v.description(
      'До пяти помех, дословно из итогов дней; нет — не названо или неделя собрана из дел',
    ),
  ),
  moreBlockers,
});

/** Отчёт за неделю: рассказ или, у компании и подразделения, строки. */
export const WeekStoryVo = v.object({
  id: v.pipe(
    F.uuid('отчёта'),
    v.description(
      'У присланного — id, что дало приложение; у собранного и строк известен заранее и от исправлений не меняется',
    ),
  ),
  ...days(
    'Первый день, ГГГГ-ММ-ДД; у присланного — как назвало приложение',
    'Последний день, включительно, ГГГГ-ММ-ДД',
  ),
  made: Made,
  at: v.pipe(
    F.timestamp('отчёта'),
    v.description(
      'Когда прислали или собрали; у строк — когда лёг последний из показанных отчётов, а строк нет — последняя запись из outside или other',
    ),
  ),
  app: v.pipe(
    v.optional(F.string('Имя приложения')),
    v.description('Какое приложение прислало; нет — собрал polis'),
  ),
  person: v.pipe(
    v.optional(PersonVo),
    v.description('О чьём труде присланный отчёт; нет — общий'),
  ),
  words: v.pipe(
    v.optional(F.sensitive(WordsVo)),
    v.description(
      'Отчёт словами: что сделано, а не принято. Нет — отчёт из дел, deeds, приложение стёрло слова или это строки, made: rows',
    ),
  ),
  deeds: DeedsField,
  quiet: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'За неделю ничего не двигалось, сообщать не о чем, хотя открытые задачи в outside и бывают; нет — двигалось, а у присланных и прежних отчётов и у компании, чью неделю не собрали, — polis этого не говорит',
    ),
  ),
  standing: StandingVo,
  rows: v.pipe(
    v.optional(v.array(WeekRowVo)),
    v.description(
      'По строке на проект или цель внутри, у которых есть отчёт: сперва с живой помехой, дальше — чей срок ближе. До 30. У made: rows есть всегда, пусто — есть только outside или other; нет — это не строки',
    ),
  ),
  steps: StepsField,
  outside: v.pipe(
    OutsideField,
    v.description(
      'Что лежит в «Текущих» самой компании или подразделения, кроме целей: записи и задачи. Приходит и без движения, когда там есть открытые задачи. Нет — ни записей, ни таких задач, неделя прежняя, тогда записи — в other, или это не строки: у проекта и цели смотри deeds',
    ),
  ),
  moreRows: v.pipe(
    v.optional(F.int('Сколько строк не поместилось')),
    v.description('Сколько ещё строк; нет — видны все'),
  ),
  other: v.pipe(
    v.optional(OtherVo),
    v.description(
      'Что мимо строк: записи об ушедшем деле и о помеченном, чью неделю не прислали. Записанное на саму компанию — в outside, сюда не входит; у прежних недель outside нет, и оно здесь. Нет — таких записей не было',
    ),
  ),
  missed: v.pipe(
    v.optional(F.int('Сколько записей не вошло')),
    v.description(
      'Сколько записей недели стоит здесь и внутри, а в собранный отчёт не вошло; нет — отчёт прислан или это строки',
    ),
  ),
});

const WeekDayVo = v.object({
  day: F.day('Какой день, ГГГГ-ММ-ДД'),
  summaries: v.pipe(
    v.array(DaySummaryVo),
    v.description(
      'Итоги дня этого места, без целей внутри: как в listDaySummaries. Обычно один; пусто — не собран или с personId',
    ),
  ),
  count: v.pipe(
    F.int('Сколько записей'),
    v.description(
      'Сколько записей за день здесь и внутри: сами они — entries или listReports с inside',
    ),
  ),
  entries: v.pipe(
    v.optional(v.array(ReportEntryVo)),
    v.description('Сами записи, по порядку; нет — не просили entries'),
  ),
});

export const WeekVo = v.object({
  ...days(
    'Первый день недели, ГГГГ-ММ-ДД',
    'Последний день недели, включительно, ГГГГ-ММ-ДД',
  ),
  gatherAt: v.pipe(
    v.optional(F.timestamp('сборки')),
    v.description(
      'Когда polis складывает отчёт за неделю; нет — неделя обработана, больше он в неё ничего не положит',
    ),
  ),
  reports: v.pipe(
    v.array(WeekStoryVo),
    v.description(
      'Отчёты этого места: сперва присланные, поздний раньше, затем собранный или строки. Обычно один; пусто — смотри pending. Отчётов мест внутри здесь нет: каждый — у своего',
    ),
  ),
  pending: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Отчёт ещё соберут, к gatherAt или позже; поля нет, а reports пуст — отчёта не будет, если его не пришлёт приложение',
    ),
  ),
  days: v.pipe(
    v.array(WeekDayVo),
    v.description('Дни, в которых что-то есть, от ранних к поздним'),
  ),
  carried: v.pipe(
    v.optional(v.array(F.sensitive(WeekBlockerVo))),
    v.description(
      'Живые помехи последнего собранного отчёта: неделя прошла без дел, а они остались. У компании и подразделения — только у прежних недель: помехи таких проектов и целей внутри. Поздние раньше, до 20; нет — не осталось, неделя не обработана или собрана из дел, а это компания или подразделение',
    ),
  ),
});

/** Неделя в ответе. */
export type Week = v.InferOutput<typeof WeekVo>;
export type WeekStory = v.InferOutput<typeof WeekStoryVo>;
export type WeekRow = v.InferOutput<typeof WeekRowVo>;
