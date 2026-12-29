import { PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { ListDealsUcDef } from '../../projects/contract';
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
  minutes: v.pipe(
    v.optional(ReportFields.minutes),
    v.description(
      'Время людей в минутах, со слов приложения: у отчёта о человеке — его, у общего — всех вместе. Не складывай одно с другим: выйдет вдвое. С часами «Труда» не складывай: те измерены. Нет — приложение времени не назвало',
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

/** Работа с агентом: без часов, их говорит «Труд». */
const WorkVo = v.object({
  recordedAt: v.pipe(
    F.timestamp('появления записи'),
    v.description(
      'Когда запись появилась: позже конца работы, at, — бывает, и в другой день; есть и у скрытой',
    ),
  ),
  topic: v.pipe(
    v.optional(F.sensitive(F.string('Тема'))),
    v.description('Короткое имя того, над чем работали; нет — запись скрыта'),
  ),
  blocker: v.pipe(
    v.optional(F.sensitive(F.string('Что мешает'))),
    v.description(
      'Помеха, названная в этой работе; нет — не названа или запись скрыта',
    ),
  ),
  stage: v.pipe(
    v.optional(ListDealsUcDef.output.item.entries.stages.pipe[0].item),
    v.description(
      'Стадия дела, к которой отнесена работа, под нынешним именем, хотя бы её убрали из плана; нет — без стадии',
    ),
  ),
});

/** Сделанное за день: отчёт, закрытое поручение или работа — вид один. */
export const ReportEntryVo = v.object({
  kind: v.pipe(
    v.string(),
    v.description(
      'Что за запись: report — отчёт, task — поручение, закрытое выполненным, work — работа с агентом, записанная по сессии; появятся и другие: незнакомую пропускай',
    ),
  ),
  id: F.uuid('отчёта, задачи или записи работы'),
  day: v.pipe(
    F.day('За какой день'),
    v.description(
      'За какой день, ГГГГ-ММ-ДД: у отчёта — названный в нём, у задачи — день закрытия, у работы — день её конца, оба в поясе timeZone',
    ),
  ),
  at: v.pipe(
    F.timestamp('записи'),
    v.description(
      'Когда отчёт записали, задачу закрыли или работа кончилась; когда появилась запись о работе — work.recordedAt',
    ),
  ),
  person: v.pipe(
    v.optional(PersonVo),
    v.description(
      'Чей это труд; у задачи — исполнитель, хотя бы закрыл её другой, у работы — кто работал с агентом; нет — отчёт общий или задачу никто не взял',
    ),
  ),
  by: v.pipe(
    v.optional(PersonVo),
    v.description(
      'Кто записал отчёт или закрыл задачу; нет — приложение, app, а у работы нет обоих: слова составила модель',
    ),
  ),
  app: v.pipe(
    v.optional(F.string('Имя приложения')),
    v.description(
      'Какое приложение записало; нет — человек, by, а у работы нет обоих',
    ),
  ),
  polis: v.pipe(
    v.object({ polisId: ReportFields.polisId, name: F.string('Имя полиса') }),
    v.description(
      'Полис, к которому запись. Цель передали другому — у прежних отчётов и задач он прежний, а у работы всегда нынешний: тот, что управляет делом сейчас',
    ),
  ),
  goal: v.pipe(
    v.optional(
      v.object({
        projectId: F.uuid('цели'),
        name: F.string('Имя цели сейчас'),
      }),
    ),
    v.description(
      'Цель, к которой запись; у работы есть всегда — дело, по которому работали, и проект со своим полисом тоже; нет — к самому полису',
    ),
  ),
  task: v.pipe(
    v.optional(v.object({ text: F.string('Что нужно было сделать') })),
    v.description('Задача, у kind: task; нет — не поручение, смотри kind'),
  ),
  work: v.pipe(
    v.optional(WorkVo),
    v.description('О работе, у kind: work; нет — не работа, смотри kind'),
  ),
  words: v.pipe(
    v.optional(F.sensitive(WordsVo)),
    v.description(
      'Что сделано, словами записавшего, и прежние редакции; у работы — пересказ модели, без редакций: сделано, а не принято. Нет — слова стёрты, erasedAt, или задачу закрыли молча',
    ),
  ),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания слов')),
    v.description(
      'Когда записавший стёр слова или автор работы скрыл её; нет — слова не убирали',
    ),
  ),
});

export type ReportEntry = v.InferOutput<typeof ReportEntryVo>;
