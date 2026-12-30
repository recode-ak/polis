import { type ErrorOf, F, ok, type Result, type Timestamp } from 'dmg-core';
import * as v from 'valibot';
import type { Asked, AskedPeople } from '../round/round.state';
import type { Question, Sheet } from '../round/round-sheet';
import { AnswerErrors } from './answer.errors';
import { AnswerFields, type Place, type SaidAt } from './answer.state';
import { type Said, SaidVo } from './said';

/** Лист и люди спрошенного: вместе они и есть его вопросы. */
export type Questions = {
  readonly sheet: Sheet;
  readonly people?: AskedPeople | undefined;
};

type Step = Place & { readonly asks: Question };

/** Вопросы по порядку листа; в части о людях — все о первом, потом о втором. */
function pathOf({ sheet, people = {} }: Questions): Step[] {
  return sheet.parts.flatMap(({ code: part, about, questions }) => {
    const whoms =
      about === 'people'
        ? (people[part] ?? []).map(({ personId }) => ({ personId }))
        : [{}];
    return whoms.flatMap((whom) =>
      questions.map((asks) => ({
        ...{ part, ...whom, question: asks.code },
        asks,
      })),
    );
  });
}

export const isAt = (a: Place, b: Place): boolean =>
  a.part === b.part && a.personId === b.personId && a.question === b.question;

/** Отказы, когда ответ не к месту. */
export type Unfit =
  | ErrorOf<typeof AnswerErrors.OFF_PATH>
  | ErrorOf<typeof AnswerErrors.NO_SUCH_OPTION>
  | ErrorOf<typeof AnswerErrors.DOES_NOT_FIT>;

/** Сколько можно выбрать, если вопрос не сказал. */
const MAX = 1;

/** Спрашивают ли это место и годится ли ответ; `null` — снять, годится всегда. */
export function checkSaid(
  questions: Questions,
  place: Place,
  said: Said | null,
): Result<void, Unfit> {
  const step = pathOf(questions).find((each) => isAt(each, place));
  if (!step) return AnswerErrors.OFF_PATH.err();
  if (said === null) return ok();
  const { kind, options = [] } = step.asks;
  if (kind === 'words') {
    return 'words' in said ? ok() : AnswerErrors.DOES_NOT_FIT.err({ kind });
  }
  if (!('options' in said)) return AnswerErrors.DOES_NOT_FIT.err({ kind });
  const option = said.options.find(
    (code) => !options.some((known) => known.code === code),
  );
  if (option !== undefined) return AnswerErrors.NO_SUCH_OPTION.err({ option });
  return said.options.length > MAX
    ? AnswerErrors.DOES_NOT_FIT.err({ kind, max: MAX })
    : ok();
}

/** Ход ответа — в ответах операций. */
export const CourseVo = v.object({
  state: F.picklist(
    ['new', 'started', 'finished'],
    'Не начат, начат, закончен',
  ),
  lastSavedAt: v.pipe(
    v.optional(AnswerFields.lastSavedAt),
    v.description('Когда сохранял последний раз; нет — ещё не отвечал'),
  ),
  finishedAt: v.pipe(
    v.optional(F.timestamp('«Готово»')),
    v.description('Когда закончил; нет — не закончил'),
  ),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания')),
    v.description('Когда стёр ответ; нет — не стирал'),
  ),
  picked: v.pipe(
    F.sensitive(v.record(v.string(), v.array(F.uuid('человека')))),
    v.description(
      'О ком решил говорить: код части — люди. Только части, где отвечающий отмечает сам; части нет — ещё не решил',
    ),
  ),
  steps: v.pipe(
    F.sensitive(
      v.array(
        v.object({
          part: AnswerFields.part,
          personId: AnswerFields.personId,
          question: v.pipe(
            v.optional(AnswerFields.question),
            v.description('Код вопроса; нет — шаг «отметь людей»'),
          ),
          state: F.picklist(
            ['empty', 'partial', 'answered', 'skipped'],
            'Пуст, выбрано меньше нужного, отвечен, пропущен',
          ),
          said: v.pipe(
            v.optional(SaidVo),
            v.description('Что сказано; нет — ничего'),
          ),
        }),
      ),
    ),
    v.description('Вопросы, которые спрашивают сейчас, по порядку'),
  ),
  left: F.int('Сколько шагов ещё не закрыто'),
});

export type Course = v.InferOutput<typeof CourseVo>;

/** Что уже сказано и когда закончено. */
type Progress = {
  readonly said: readonly SaidAt[];
  readonly lastSavedAt?: Timestamp | undefined;
  readonly finished?: Asked['finished'];
};

/** Сказанное в порядке вопросов. */
export const saidInOrder = (
  questions: Questions,
  said: readonly SaidAt[],
): SaidAt[] =>
  pathOf(questions).flatMap((step) => said.find((at) => isAt(at, step)) ?? []);

export function courseOf(
  questions: Questions,
  { said, lastSavedAt, finished }: Progress,
): Course {
  const steps = pathOf(questions).map(({ asks: _, ...place }) => {
    const found = said.find((at) => isAt(at, place));
    return found
      ? { ...place, state: 'answered' as const, said: found.said }
      : { ...place, state: 'empty' as const };
  });
  const begun = lastSavedAt === undefined ? 'new' : 'started';
  return {
    state: finished ? 'finished' : begun,
    ...(lastSavedAt !== undefined && { lastSavedAt }),
    ...(finished && { finishedAt: finished.at }),
    ...{ picked: {}, steps },
    left: steps.filter(({ state }) => state === 'empty').length,
  };
}
