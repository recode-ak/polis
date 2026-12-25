import { PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { StageVo } from './project-stages';
import { WorkState, WorkWords } from './work.state';

const { agent, cut, hiddenAt } = WorkState.entries;
const { topic, phrase, blocker } = WorkWords;

const NO_TEXT =
  'Нет — файлов проекта в этой работе не касались или автор её скрыл: известно только время';

/** Промежуток, о котором спрашивают; когда начался день, знает клиент. */
export const PeriodFields = {
  from: v.pipe(
    v.optional(F.timestamp('начала промежутка')),
    v.description('С какого момента, включительно; нет — с первой записи'),
  ),
  to: v.pipe(
    v.optional(F.timestamp('конца промежутка')),
    v.description('До какого момента, не включая его; нет — до последней'),
  ),
};

/** Стадия с именем — в ответах чтений. */
export const workStage = v.pipe(
  v.optional(StageVo),
  v.description(
    'Стадия, которую назвал агент, а не назвал — та, что шла, когда работа началась. Нет — «без стадии»: не названа, и не шла ни одна или шло несколько',
  ),
);

/** Что о записи говорят и список, и она сама. */
export const WorkSummaryFields = {
  workId: F.uuid('записи'),
  person: v.pipe(PersonVo, v.description('Кто работал с агентом')),
  agent,
  stage: workStage,
  startedAt: F.timestamp('начала первого хода'),
  endedAt: F.timestamp('конца последнего хода'),
  text: v.pipe(
    v.optional(v.object({ topic, phrase, blocker })),
    v.description(`Что сделано, словами модели. ${NO_TEXT}`),
  ),
  cut,
  recordedAt: F.timestamp('записи'),
  hiddenAt,
};

/** Те же слова с подробностями — для самой записи. */
export const fullText = v.pipe(
  v.optional(v.object(WorkWords)),
  v.description(`Что сделано, словами модели, с подробностями. ${NO_TEXT}`),
);
