import { TextFields, TextLimits } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';

export type Text = (label: string) => v.GenericSchema<string>;

/** Предел листов круга вместе, байт. */
export const SHEETS_BYTES = 200 * 1024;

/** Метка: код и подпись. */
export const markOf = (line: Text) =>
  v.strictObject({
    code: line('Код: по нему узнаёт приложение'),
    label: line('Подпись: её видят люди'),
  });

const yes = () => v.optional(v.literal(true));

/** О каком признаке говорит вопрос или вариант. */
export const traitOf = (line: Text) =>
  v.pipe(
    v.optional(
      v.strictObject({
        axis: v.pipe(markOf(line), v.description('Ось')),
        category: v.pipe(
          v.optional(markOf(line)),
          v.description('Раздел оси; нет — без разделов'),
        ),
        subcategory: v.pipe(markOf(line), v.description('Признак')),
      }),
    ),
    v.description('О каком признаке человека это говорит; нет — ни о каком'),
  );

export const optionOf = (line: Text) =>
  v.strictObject({
    code: line('Код варианта, один в вопросе'),
    label: line('Подпись варианта'),
    value: v.pipe(
      v.optional(v.number()),
      v.description('Ступень числом; нет — вариант вне шкалы'),
    ),
    clarify: v.pipe(
      yes(),
      v.description('К варианту просят уточнение словами; нет — не просят'),
    ),
    trait: traitOf(line),
  });

const questionOf = <O extends v.GenericSchema>(
  line: Text,
  block: Text,
  option: O,
) =>
  v.strictObject({
    code: line('Код вопроса, один в части'),
    text: block('Вопрос'),
    required: v.pipe(
      yes(),
      v.description(
        'Не пропустить, и без ответа не закончить; нет — можно оставить',
      ),
    ),
    kind: F.picklist(['words', 'choice'], 'Как отвечают: словами или выбором'),
    options: v.pipe(
      v.optional(v.array(option)),
      v.description('Варианты; только у выбора'),
    ),
    min: v.pipe(
      v.optional(F.int('Меньше не выбирают')),
      v.description(
        'Сколько выбрать самое малое; нет — один. Меньше — сохраняется, но вопрос не закрыт',
      ),
    ),
    max: v.pipe(
      v.optional(F.int('Больше не выбирают')),
      v.description('Сколько можно выбрать; нет — один'),
    ),
    trait: traitOf(line),
    showIf: v.pipe(
      v.optional(
        v.array(
          v.strictObject({
            question: line('Код вопроса выше в той же части'),
            options: v.pipe(
              v.array(line('Код варианта')),
              v.description('Выбран хотя бы один из них'),
            ),
          }),
        ),
      ),
      v.description(
        'Когда показан: выполнено хотя бы одно условие; нет — всегда. Ответ, чей вопрос скрылся, снимается',
      ),
    ),
  });

const partOf = <Q extends v.GenericSchema>(line: Text, question: Q) =>
  v.strictObject({
    code: line('Код части, один в листе'),
    label: v.pipe(
      v.optional(line('Подпись части')),
      v.description('Подпись части; нет — без неё'),
    ),
    about: F.picklist(
      ['people', 'occasion', 'self'],
      'О ком часть: о людях по списку, о поводе или о себе',
    ),
    pick: v.pipe(
      yes(),
      v.description(
        'Отвечающий сам отмечает, о ком скажет: markPeople; нет — обо всех. Только у части о людях',
      ),
    ),
    canAdd: v.pipe(
      v.optional(
        v.strictObject({
          as: v.pipe(markOf(line), v.description('Метка добавленного')),
        }),
      ),
      v.description(
        'Вместе с pick: можно отметить и человека не из списка, с этой меткой; нет — нельзя',
      ),
    ),
    questions: v.pipe(v.array(question), v.description('Вопросы по порядку')),
  });

const sheetOf = <P extends v.GenericSchema>(line: Text, part: P) =>
  v.strictObject({
    code: line('Код листа, один в круге'),
    parts: v.pipe(v.array(part), v.description('Части по порядку')),
  });

/** Лист, как он хранится: пределы и правила держит вход. */
export const SheetVo = sheetOf(
  TextFields.line,
  partOf(
    TextFields.line,
    questionOf(TextFields.line, TextFields.block, optionOf(TextFields.line)),
  ),
);

export type Sheet = v.InferOutput<typeof SheetVo>;
export type Part = Sheet['parts'][number];
export type Question = Part['questions'][number];

/** Коды в списке разные. */
export const areUnique = (codes: readonly string[]): boolean =>
  new Set(codes).size === codes.length;

const codesOf = (list: readonly { readonly code: string }[]) =>
  list.map(({ code }) => code);

const line = (label: string) => TextLimits.line(TextFields.line(label));
const block = (label: string) => TextLimits.block(TextFields.block(label));

/** Сколько выбирают, если вопрос не сказал. */
const ONE = 1;

/** От скольких и до скольких вариантов выбирают. */
export const limitsOf = ({
  min = ONE,
  max = ONE,
}: Pick<Question, 'min' | 'max'>) => ({
  min,
  max,
});

const QuestionInput = v.pipe(
  questionOf(line, block, optionOf(line)),
  v.check(
    ({ kind, options }) =>
      kind === 'choice' ? !!options?.length : options === undefined,
    'У выбора нужен хотя бы один вариант, у вопроса словами вариантов нет',
  ),
  v.check(
    ({ options = [] }) => areUnique(codesOf(options)),
    'Коды вариантов в вопросе — разные',
  ),
  v.check(
    ({ kind, min, max }) =>
      kind === 'choice' || (min === undefined && max === undefined),
    'min и max — только у выбора',
  ),
  v.check(({ kind, options = [], ...asks }) => {
    const { min, max } = limitsOf(asks);
    const fits = min >= 1 && min <= max && min <= options.length;
    return kind === 'words' || fits;
  }, 'min — от одного, не больше max и числа вариантов. Не назван max — выбирают один: назови max, чтобы можно было больше'),
);

type QuestionIn = v.InferOutput<typeof QuestionInput>;

/** Условия смотрят на варианты вопроса-выбора, который стоит выше. */
const looksUp = (
  { showIf }: QuestionIn,
  above: readonly QuestionIn[],
): boolean =>
  showIf === undefined ||
  (showIf.length > 0 &&
    showIf.every(({ question, options }) => {
      const known = above.find(({ code }) => code === question)?.options ?? [];
      const codes = codesOf(known);
      return (
        options.length > 0 && options.every((code) => codes.includes(code))
      );
    }));

const PartInput = v.pipe(
  partOf(line, QuestionInput),
  v.check(
    ({ about, pick }) => !pick || about === 'people',
    'pick — только у части с about: people',
  ),
  v.check(
    ({ pick, canAdd }) => !canAdd || !!pick,
    'canAdd — только вместе с pick',
  ),
  v.check(({ questions }) => questions.length > 0, 'Нужен хотя бы один вопрос'),
  v.check(
    ({ questions }) => areUnique(codesOf(questions)),
    'Коды вопросов в части — разные',
  ),
  v.check(
    ({ questions }) =>
      questions.every((each, at) => looksUp(each, questions.slice(0, at))),
    'showIf — хотя бы одно условие; каждое называет вопрос с выбором выше в той же части и его варианты',
  ),
);

const SheetInput = v.pipe(
  sheetOf(line, PartInput),
  v.check(({ parts }) => parts.length > 0, 'Нужна хотя бы одна часть'),
  v.check(
    ({ parts }) => areUnique(codesOf(parts)),
    'Коды частей в листе — разные',
  ),
);

/** Сколько это занимает байт, если записать. */
export const bytesOf = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).length;

/** Листы на входе: с пределами и правилами. */
export const SheetsInput = v.pipe(
  v.array(SheetInput),
  v.description('Листы вопросов, все вместе — до 200 КБ'),
  v.minLength(1, 'Нужен хотя бы один лист'),
  v.check((sheets) => areUnique(codesOf(sheets)), 'Коды листов — разные'),
  v.check(
    (sheets) => bytesOf(sheets) <= SHEETS_BYTES,
    'Листы вместе больше 200 КБ',
  ),
);
