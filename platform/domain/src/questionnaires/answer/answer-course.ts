import { type ErrorOf, F, ok, type Result, type Timestamp } from 'dmg-core';
import * as v from 'valibot';
import type { AskedPeople } from '../round/round.state';
import {
  limitsOf,
  type Part,
  type Question,
  type Sheet,
} from '../round/round-sheet';
import { AnswerErrors } from './answer.errors';
import {
  AnswerFields,
  PickedVo,
  type Place,
  type SaidAt,
  type Told,
} from './answer.state';
import { type Said, SaidVo } from './said';

/** Лист и люди спрошенного: вместе они и есть его вопросы. */
export type Questions = {
  readonly sheet: Sheet;
  readonly people?: AskedPeople | undefined;
};

/** Кого отметили в части: весь список. */
export type Marked = {
  readonly part: string;
  readonly personIds: readonly string[];
};

/** Шаг «отметь людей». */
type PickStep = {
  readonly part: string;
  readonly personId?: undefined;
  readonly question?: undefined;
  /** Есть ли в части обязательный вопрос: тогда решить надо. */
  readonly required: boolean;
};
type AskStep = Place & { readonly asks: Question };
type Step = PickStep | AskStep;

const listedIn = ({ people = {} }: Questions, part: string): string[] =>
  (people[part] ?? []).map(({ personId }) => personId);

/** Часть, где отвечающий отмечает сам, и отмечать есть кого. */
const canMark = (questions: Questions, part: Part): boolean =>
  !!part.pick && (!!part.canAdd || listedIn(questions, part.code).length > 0);

/**
 * Вопросы части об одном человеке или о поводе, сверху вниз: условие смотрит
 * только на те, что сами на пути, поэтому за снятой веткой гаснет и вложенная.
 */
function asksOf(
  part: Part,
  whom: Pick<Place, 'personId'>,
  said: readonly SaidAt[],
): AskStep[] {
  const steps: AskStep[] = [];
  const isChosen = (question: string, options: readonly string[]) => {
    const step = steps.find((each) => each.question === question);
    const found = step && said.find((at) => isAt(at, step))?.said;
    return (
      !!found &&
      'options' in found &&
      found.options.some((code) => options.includes(code))
    );
  };
  for (const asks of part.questions) {
    const { showIf } = asks;
    if (showIf?.some((on) => isChosen(on.question, on.options)) ?? true) {
      steps.push({ part: part.code, ...whom, question: asks.code, asks });
    }
  }
  return steps;
}

/**
 * Путь: что спрашивают сейчас, по порядку листа. В части о людях — все вопросы
 * о первом, потом о втором; где отмечает сам — сперва шаг «отметь людей».
 */
function pathOf(questions: Questions, { said, picked }: Told): Step[] {
  return questions.sheet.parts.flatMap((part): Step[] => {
    const { code, about, pick } = part;
    if (about !== 'people') return asksOf(part, {}, said);
    const whoms = pick ? (picked[code] ?? []) : listedIn(questions, code);
    const asked = whoms.flatMap((personId) => asksOf(part, { personId }, said));
    if (!canMark(questions, part)) return asked;
    const required = part.questions.some((each) => each.required);
    return [{ part: code, required }, ...asked];
  });
}

const isAsk = (step: Step): step is AskStep => 'asks' in step;

export const isAt = (
  a: Place,
  b: { readonly [K in keyof Place]?: Place[K] | undefined },
): boolean =>
  a.part === b.part && a.personId === b.personId && a.question === b.question;

/** Сказанное, которое на пути, в его порядке: остальное не хранится. */
export const saidOnPath = (questions: Questions, told: Told): SaidAt[] =>
  pathOf(questions, told).flatMap(
    (step) => told.said.find((at) => isAt(at, step)) ?? [],
  );

/** Отказы, когда ответ не к месту. */
export type Unfit =
  | ErrorOf<typeof AnswerErrors.OFF_PATH>
  | ErrorOf<typeof AnswerErrors.NO_SUCH_OPTION>
  | ErrorOf<typeof AnswerErrors.DOES_NOT_FIT>
  | ErrorOf<typeof AnswerErrors.REQUIRED>;

/** Спрашивают ли это место и годится ли ответ; `null` — снять, годится всегда. Отдаёт сам вопрос. */
export function checkSaid(
  questions: Questions,
  told: Told,
  { place, said }: { readonly place: Place; readonly said: Said | null },
): Result<Question, Unfit> {
  const step = pathOf(questions, told)
    .filter(isAsk)
    .find((each) => isAt(each, place));
  if (!step) return AnswerErrors.OFF_PATH.err();
  const { asks } = step;
  if (said === null) return ok(asks);
  const { kind, required } = asks;
  if ('skipped' in said)
    return required ? AnswerErrors.REQUIRED.err() : ok(asks);
  if (kind === 'words') {
    return 'words' in said ? ok(asks) : AnswerErrors.DOES_NOT_FIT.err({ kind });
  }
  if (!('options' in said)) return AnswerErrors.DOES_NOT_FIT.err({ kind });
  return checkChoice(asks, said);
}

function checkChoice(
  asks: Question,
  { options: chosen, clarify = {} }: Extract<Said, { options: string[] }>,
): Result<Question, Unfit> {
  const { kind, options = [] } = asks;
  const clarified = Object.keys(clarify);
  const option = [...chosen, ...clarified].find(
    (code) => !options.some((known) => known.code === code),
  );
  if (option !== undefined) return AnswerErrors.NO_SUCH_OPTION.err({ option });
  const { max } = limitsOf(asks);
  if (chosen.length > max) return AnswerErrors.DOES_NOT_FIT.err({ kind, max });
  const isAsked = (code: string) =>
    chosen.includes(code) &&
    options.some((known) => known.code === code && known.clarify);
  return clarified.every(isAsked)
    ? ok(asks)
    : AnswerErrors.DOES_NOT_FIT.err({ kind });
}

/**
 * Кого из отмеченных нет в списке части: добавленные. Отказ — отмечать здесь
 * нельзя или добавлять не разрешено.
 */
export function addedTo(
  questions: Questions,
  { part: code, personIds }: Marked,
): Result<
  string[],
  | ErrorOf<typeof AnswerErrors.OFF_PATH>
  | ErrorOf<typeof AnswerErrors.CANNOT_ADD>
> {
  const part = questions.sheet.parts.find((each) => each.code === code);
  if (!part || !canMark(questions, part)) return AnswerErrors.OFF_PATH.err();
  const listed = listedIn(questions, code);
  const added = personIds.filter((personId) => !listed.includes(personId));
  const [personId] = added;
  return personId !== undefined && !part.canAdd
    ? AnswerErrors.CANNOT_ADD.err({ personId })
    : ok(added);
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
  erasedAt: AnswerFields.erasedAt,
  picked: PickedVo,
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

/** Что уже решено и когда закончено. */
type Progress = Told & {
  readonly lastSavedAt?: Timestamp | undefined;
  readonly finished?: { readonly at: Timestamp } | undefined;
  readonly erasedAt?: Timestamp | undefined;
};

type StepState = Course['steps'][number]['state'];

function stateOf(step: Step, { said, picked }: Told): StepState {
  if (!isAsk(step)) return picked[step.part] ? 'answered' : 'empty';
  const found = said.find((at) => isAt(at, step))?.said;
  if (!found) return 'empty';
  if ('skipped' in found) return 'skipped';
  const { min } = limitsOf(step.asks);
  const isShort = 'options' in found && found.options.length < min;
  return isShort ? 'partial' : 'answered';
}

export function courseOf(questions: Questions, told: Progress): Course {
  const { said, picked, lastSavedAt, finished, erasedAt } = told;
  const steps = pathOf(questions, told).map((step) => {
    const { part, personId, question } = step;
    const found = said.find((at) => isAt(at, step));
    return {
      part,
      ...(personId !== undefined && { personId }),
      ...(question !== undefined && { question }),
      state: stateOf(step, told),
      ...(found && { said: found.said }),
    };
  });
  const begun = lastSavedAt === undefined ? 'new' : 'started';
  const isOpen = ({ state }: { readonly state: StepState }) =>
    state === 'empty' || state === 'partial';
  return {
    state: finished ? 'finished' : begun,
    ...(lastSavedAt !== undefined && { lastSavedAt }),
    ...(finished && { finishedAt: finished.at }),
    ...(erasedAt !== undefined && { erasedAt }),
    ...{ picked, steps },
    left: steps.filter(isOpen).length,
  };
}

/**
 * Можно ли закончить: обязательные на пути отвечены, а где они о людях —
 * решено, о ком. Отказ называет первый шаг, который мешает.
 */
export function checkWhole(
  questions: Questions,
  told: Told,
): Result<void, ErrorOf<typeof AnswerErrors.NOT_WHOLE>> {
  const lack = pathOf(questions, told).find((step) => {
    const required = isAsk(step) ? step.asks.required : step.required;
    return required && stateOf(step, told) !== 'answered';
  });
  if (!lack) return ok();
  const { part, personId, question } = lack;
  return AnswerErrors.NOT_WHOLE.err({
    part,
    ...(personId !== undefined && { personId }),
    ...(question !== undefined && { question }),
  });
}
