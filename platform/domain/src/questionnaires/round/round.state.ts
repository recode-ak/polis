import {
  actionInput,
  PersonalField,
  TextFields,
  TextLimits,
} from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { GoneFields } from '../gone';
import {
  areUnique,
  markOf,
  SheetsInput,
  SheetVo,
  type Text,
} from './round-sheet';

/** Больше спрошенных в круге не бывает. */
export const ASKED_MAX = 30;

/** Задачи «Полиса» о приёмке: их открывает и закрывает он сам. */
const RESERVED_KINDS = ['projects.acceptGoal', 'projects.reworkGoal'];

const occasionOf = (line: Text) =>
  v.pipe(
    v.strictObject({
      kind: line('Вид повода; какие бывают, решает приложение'),
      key: line('Ключ повода в этом виде'),
      label: line('Повод: его видят люди'),
      goalId: v.pipe(
        v.optional(F.uuid('цели')),
        v.description('Цель, о которой повод; нет — ни о какой'),
      ),
    }),
    v.description('По какому поводу круг'),
  );

const personOf = (line: Text) =>
  v.strictObject({
    personId: F.uuid('человека'),
    as: v.pipe(markOf(line), v.description('Кем приходится отвечающему')),
  });

/** Люди по частям листа. Кто о ком спросил — не для журнала операций. */
const peopleOf = (line: Text) =>
  v.pipe(
    v.optional(F.sensitive(v.record(v.string(), v.array(personOf(line))))),
    v.description(
      'О ком спрашивают: код части — люди, в этом порядке; нет — ни о ком',
    ),
  );

const wordsOfOf = (line: Text) =>
  v.pipe(
    v.optional(
      F.sensitive(
        v.strictObject({
          name: line('Имя того, чьи это слова'),
          personId: v.pipe(
            v.optional(F.uuid('того, чьи это слова')),
            v.description('Кто это; нет — в сервисе людей его не нашли'),
          ),
        }),
      ),
    ),
    v.description('Чьи слова записывают; нет — свои'),
  );

const refsOf = (label: string) =>
  v.pipe(
    v.record(v.string(), v.string()),
    v.description(`${label}: имя — значение; polis их не читает`),
  );

const taskOf = (kind: v.GenericSchema<string>, text: v.GenericSchema<string>) =>
  v.pipe(
    v.strictObject({ kind, text, refs: refsOf('Что нужно экрану приложения') }),
    v.description('Задача, которой человека зовут ответить'),
  );

const askedOf = (line: Text) => ({
  askedId: v.pipe(
    F.uuid('строки спрошенного'),
    v.description('Id строки спрошенного: по нему отвечают, он же ключ задачи'),
  ),
  personId: F.uuid('человека, которого спросили'),
  sheet: line('Код листа, на который он отвечает'),
  people: peopleOf(line),
  wordsOf: wordsOfOf(line),
});

const CLOSE_REASON = 'Почему закрыло приложение';

const ClosedVo = v.strictObject({
  by: F.picklist(
    ['all', 'expired', 'app'],
    'Чем кончился: закончили все, вышел срок, закрыло приложение',
  ),
  at: F.timestamp('конца'),
  reason: v.pipe(
    v.optional(TextFields.line(CLOSE_REASON)),
    v.description('Слова приложения; нет — закрылся сам'),
  ),
});

export const RoundFields = {
  roundId: F.uuid('круга'),
  app: F.string('Приложение, которое открыло круг'),
  polisId: F.uuid('полиса, где идёт круг'),
  occasion: occasionOf(TextFields.line),
  refs: v.pipe(
    v.optional(refsOf('Что приложение хочет найти потом')),
    v.description('Что приложение хочет найти потом; нет — ничего'),
  ),
  personal: PersonalField,
  openedAt: F.timestamp('открытия'),
  expiresAt: v.pipe(
    v.optional(F.timestamp('срока')),
    v.description('Миг, с которого больше не отвечают; нет — без срока'),
  ),
  closedBy: ClosedVo.entries.by,
  closedAt: ClosedVo.entries.at,
  closed: v.pipe(
    v.optional(ClosedVo),
    v.description('Чем и когда кончился; нет — открыт'),
  ),
  imported: v.pipe(
    v.optional(v.literal(true)),
    v.description('Круг перенесён из приложения; нет — открыт здесь'),
  ),
  sheet: SheetVo,
  sheets: v.pipe(v.array(SheetVo), v.description('Листы вопросов')),
  asked: askedOf(TextFields.line),
  people: v.pipe(
    v.array(personOf(TextFields.line)),
    v.description('О ком спрашивают в этой части'),
  ),
};

const WhomVo = v.strictObject({
  ...personOf(TextFields.line).entries,
  answered: F.boolean('Сказано ли о нём к «Готово»: по этому считают'),
  told: F.boolean('Есть ли что о нём показать: меняется с правкой'),
});

/** Своё слово со всеми редакциями — до стольких байт. */
export const OWN_WORD_BYTES = 20 * 1024;

export const OwnWordVo = v.strictObject({
  personId: F.uuid('того, о ком сказали'),
  text: v.pipe(
    v.optional(TextFields.block('Своё слово')),
    v.description('Его слово; нет — стёр'),
  ),
  at: F.timestamp('слова'),
  erasedAt: v.pipe(
    v.optional(F.timestamp('стирания')),
    v.description('Когда стёр; нет — слово на месте'),
  ),
  previous: v.pipe(
    v.optional(
      v.array(
        v.strictObject({
          text: TextFields.block('Прежнее слово'),
          at: F.timestamp('прежнего слова'),
          ...GoneFields,
        }),
      ),
    ),
    v.description(
      'Что говорил прежде, по дням: исправленное и стёртое; нет — не менял',
    ),
  ),
});

const AskedVo = v.strictObject({
  ...RoundFields.asked,
  task: taskOf(TextFields.line('Вид задачи'), TextFields.line('Текст задачи')),
  taskState: F.picklist(
    ['waiting', 'open', 'closed'],
    'Что с задачей: ещё не открыта, открыта, закрыта',
  ),
  finished: v.pipe(
    v.optional(
      v.strictObject({
        at: F.timestamp('«Готово»'),
        answered: F.boolean('Сказал ли хоть что-то'),
        /** Кого отметил — не для журнала операций. */
        people: v.pipe(
          F.sensitive(v.array(WhomVo)),
          v.description('О ком спросили в итоге и о ком он сказал'),
        ),
        self: F.boolean('Есть ли что показать о себе: меняется с правкой'),
      }),
    ),
    v.description('Когда закончил; нет — ещё нет'),
  ),
});

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const RoundState = v.strictObject({
  ...BaseEntityFields,
  app: RoundFields.app,
  polisId: RoundFields.polisId,
  occasion: RoundFields.occasion,
  refs: RoundFields.refs,
  personal: RoundFields.personal,
  openedAt: RoundFields.openedAt,
  expiresAt: RoundFields.expiresAt,
  sheets: RoundFields.sheets,
  asked: v.pipe(v.array(AskedVo), v.description('Кого спросили')),
  closed: RoundFields.closed,
  imported: RoundFields.imported,
  ownWords: v.pipe(
    F.sensitive(v.array(OwnWordVo)),
    v.description('Что сказали о круге те, о ком в нём говорили'),
  ),
});

export type RoundState = v.InferOutput<typeof RoundState>;
export type Asked = RoundState['asked'][number];
/** О ком спросили одного: кем приходится и сказано ли. */
export type Whom = Omit<v.InferOutput<typeof WhomVo>, 'told'>;
export type Closed = v.InferOutput<typeof ClosedVo>;
export type Occasion = RoundState['occasion'];
/** Люди по частям листа. */
export type AskedPeople = NonNullable<Asked['people']>;

const line = (label: string) => TextLimits.line(TextFields.line(label));

/** Слова приложения о том, почему круг закрыт: их увидят все. */
export const CloseReason = line(CLOSE_REASON);

const AskedInput = v.pipe(
  v.strictObject({
    ...askedOf(line),
    task: taskOf(
      v.pipe(
        line(
          'Вид задачи: свой, не из тех, что сверяют syncAppTasks, и не projects.acceptGoal, projects.reworkGoal',
        ),
        v.check(
          (kind) => !RESERVED_KINDS.includes(kind),
          'Этот вид занят приёмкой целей: назови другой',
        ),
      ),
      line('Текст задачи'),
    ),
  }),
  v.check(
    ({ people = {} }) =>
      Object.values(people).every((list) =>
        areUnique(list.map(({ personId }) => personId)),
      ),
    'Человек в части — один раз',
  ),
);

type AskedList = readonly v.InferOutput<typeof AskedInput>[];
type SheetList = v.InferOutput<typeof SheetsInput>;

const hasSheets = (sheets: SheetList, asked: AskedList) =>
  asked.every(({ sheet }) => sheets.some(({ code }) => code === sheet));

/** Люди названы только у частей о людях своего листа. */
const hasPeopleParts = (sheets: SheetList, asked: AskedList) =>
  asked.every(({ sheet, people = {} }) => {
    const parts = sheets.find(({ code }) => code === sheet)?.parts ?? [];
    return Object.keys(people).every((part) =>
      parts.some(({ code, about }) => code === part && about === 'people'),
    );
  });

export const OpenRoundInput = v.pipe(
  actionInput({
    roundId: v.pipe(
      RoundFields.roundId,
      v.description(
        'Id круга от приложения; выводи его из повода: по нему узнаётся повтор',
      ),
    ),
    polisId: RoundFields.polisId,
    occasion: occasionOf(line),
    refs: RoundFields.refs,
    personal: RoundFields.personal,
    expiresAt: RoundFields.expiresAt,
    sheets: SheetsInput,
    asked: v.pipe(
      v.array(AskedInput),
      v.description('Кого спросить: от одного до 30'),
      v.minLength(1, 'Нужен хотя бы один спрошенный'),
      v.maxLength(ASKED_MAX, 'Спрошенных — до 30'),
      v.check(
        (asked) => areUnique(asked.map(({ askedId }) => askedId)),
        'askedId у каждого спрошенного свой',
      ),
    ),
  }),
  v.check(
    ({ sheets, asked }) => hasSheets(sheets, asked),
    'Лист спрошенного должен быть среди sheets',
  ),
  v.check(
    ({ sheets, asked }) => hasPeopleParts(sheets, asked),
    'Людей называют только у частей этого листа с about: people',
  ),
);

export type OpenRoundInput = v.InferOutput<typeof OpenRoundInput>;
