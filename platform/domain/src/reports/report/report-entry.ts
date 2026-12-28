import { PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { ReportFields } from './report.state';

/** Одна редакция слов: люди — с именами. */
const EDITION = {
  text: F.string('Что сделано'),
  people: v.pipe(
    v.optional(
      v.array(
        v.object({
          person: v.pipe(PersonVo, v.description('О ком строка')),
          text: F.string('Что сделал этот человек'),
        }),
      ),
    ),
    v.description(
      'Строки о людях, в присланном порядке, — у общего отчёта; нет — без них',
    ),
  ),
  at: F.timestamp('этой редакции'),
};

const WordsVo = v.object({
  ...EDITION,
  previous: v.pipe(
    v.optional(v.array(v.object(EDITION))),
    v.description(
      'Прежние редакции от старой к новой; нет — слова не исправляли',
    ),
  ),
});

/** Сделанное за день: отчёт или закрытое поручение, вид один. */
export const ReportEntryVo = v.object({
  kind: v.pipe(
    v.string(),
    v.description(
      'Что за запись: report — отчёт, task — поручение, закрытое выполненным; появятся и другие: незнакомую пропускай',
    ),
  ),
  id: F.uuid('отчёта или задачи'),
  day: v.pipe(
    F.day('За какой день'),
    v.description(
      'За какой день, ГГГГ-ММ-ДД: у отчёта — названный в нём, у задачи — день закрытия в поясе timeZone',
    ),
  ),
  at: v.pipe(
    F.timestamp('записи'),
    v.description('Когда отчёт записали или задачу закрыли'),
  ),
  person: v.pipe(
    v.optional(PersonVo),
    v.description(
      'Чей это труд; у задачи — исполнитель, хотя бы закрыл её другой; нет — отчёт общий или задачу никто не взял',
    ),
  ),
  by: v.pipe(
    v.optional(PersonVo),
    v.description('Кто записал отчёт или закрыл задачу; нет — приложение, app'),
  ),
  app: v.pipe(
    v.optional(F.string('Имя приложения')),
    v.description('Какое приложение записало; нет — человек, by'),
  ),
  polis: v.pipe(
    v.object({ polisId: ReportFields.polisId, name: F.string('Имя полиса') }),
    v.description(
      'Полис, к которому запись; цель передали другому — у прежних записей он прежний',
    ),
  ),
  goal: v.pipe(
    v.optional(
      v.object({
        projectId: F.uuid('цели'),
        name: F.string('Имя цели сейчас'),
      }),
    ),
    v.description('Цель, к которой запись; нет — к самому полису'),
  ),
  task: v.pipe(
    v.optional(v.object({ text: F.string('Что нужно было сделать') })),
    v.description('Задача, у kind: task; нет — это отчёт'),
  ),
  words: v.pipe(
    v.optional(F.sensitive(WordsVo)),
    v.description(
      'Что сделано, словами записавшего, и прежние редакции; нет — слова стёрты, erasedAt, или задачу закрыли молча',
    ),
  ),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания слов')),
    v.description('Когда записавший стёр слова; нет — не стирал'),
  ),
});

export type ReportEntry = v.InferOutput<typeof ReportEntryVo>;
