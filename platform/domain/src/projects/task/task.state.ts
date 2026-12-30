import { HappenedVo, TextFields, TextLimits, wordsVo } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Поля задачи — для хранения, событий, операций и ответов. */
export const TaskFields = {
  polisId: F.uuid('полиса, где стоит задача'),
  goalId: F.uuid('цели, в которой задача'),
  text: TextFields.line('Что сделать'),
  due: v.pipe(
    v.optional(F.day('Срок')),
    v.description(
      'Срок, день в виде ГГГГ-ММ-ДД, можно и прошедший; нет — не назван',
    ),
  ),
  newDue: v.pipe(
    v.optional(v.nullable(F.day('Срок'))),
    v.description(
      'Новый срок, день в виде ГГГГ-ММ-ДД; null — снять срок; нет — прежний',
    ),
  ),
  assigneeId: F.uuid('исполнителя'),
  personIds: v.array(F.uuid('человека из списка')),
  reason: TextFields.block('Причина'),
  words: TextFields.block('Что сделано'),
  becameId: v.pipe(
    v.optional(F.uuid('цели, которой стала задача')),
    v.description(
      'Цель, которой стала задача; нет — закрыта иначе. Самой цели может ещё не быть, если запись сорвалась: getProject ответит PROJECT_NOT_FOUND, а повтор turnIntoGoal заведёт её с этим id',
    ),
  ),
};

/**
 * Слова о сделанном — в состоянии и в ответах. Закрывший может их стереть,
 * поэтому в журнал операций они не идут: скрыт весь объект, иначе прежние
 * редакции легли бы туда открыто.
 */
export const TaskWordsFields = {
  words: v.pipe(
    v.optional(F.sensitive(wordsVo(TaskFields.words, 'Что сделано'))),
    v.description(
      'Что сделано, словами того, кто закрыл, — и у закрытой организатором за исполнителя; нет — не сказал или стёр',
    ),
  ),
  wordsErasedAt: v.pipe(
    v.optional(F.timestamp('стирания слов')),
    v.description(
      'Когда закрывший стёр свои слова, все редакции; нет — не стирал или сказал заново',
    ),
  ),
};

/** Чем приложение помечает и сопровождает свою задачу. */
export const AppTaskFields = {
  name: F.string('Имя приложения, которое открыло задачу'),
  kind: TextFields.line('Вид задачи; какие бывают, решает приложение'),
  key: TextFields.line('Ключ задачи: среди открытых этого вида он один'),
  refs: v.pipe(
    v.record(v.string(), v.string()),
    v.description(
      'Что нужно экрану приложения, имя — значение: id заявки, группы; polis их не читает',
    ),
  ),
  since: v.pipe(
    v.optional(F.timestamp('с которого ждёт')),
    v.description('С какого мига ждёт у приложения; нет — с открытия задачи'),
  ),
  expiresAt: v.pipe(
    v.optional(F.timestamp('конца')),
    v.description(
      'Когда задача потеряет смысл; закрывает её всё равно приложение; нет — не назван',
    ),
  ),
};

/** Чья задача: приложение, вид и ключ. */
export const AppTaskVo = v.object({
  name: AppTaskFields.name,
  kind: AppTaskFields.kind,
  key: AppTaskFields.key,
});

/** Те же тексты на входе действий: с пределом длины. */
export const TaskInputFields = {
  text: TextLimits.line(TaskFields.text),
  reason: TextLimits.block(TaskFields.reason),
  words: F.sensitive(TextLimits.block(TaskFields.words)),
};

/** Вид и ключ на входе действий приложения. */
export const AppTaskInputFields = {
  kind: TextLimits.line(AppTaskFields.kind),
  key: TextLimits.line(AppTaskFields.key),
};

/** Одна задача приложения, как её называют «открыть» и «сверить». */
export const AppTaskInput = {
  key: AppTaskInputFields.key,
  text: TaskInputFields.text,
  refs: AppTaskFields.refs,
  personIds: v.pipe(
    TaskFields.personIds,
    v.minLength(1, 'Нужен хотя бы один человек'),
    v.description(
      'Кого зовёт; состоят ли они в полисе, не проверяется; повторы и порядок ничего не значат',
    ),
  ),
  polisId: TaskFields.polisId,
  goalId: v.pipe(
    v.optional(TaskFields.goalId),
    v.description('Цель этого полиса; нет — в «Текущие»'),
  ),
  since: AppTaskFields.since,
  due: TaskFields.due,
  expiresAt: AppTaskFields.expiresAt,
};

/** Открыть тихо: на входе «открыть» и один на всю сверку. */
export const AppTaskQuiet = v.pipe(
  v.optional(v.literal(true)),
  v.description(
    'Людям не сообщать: событий opened не будет. С ним переносят заявки, о которых люди уже знают; потом этим же людям события тоже нет. Нет — события уходят',
  ),
);

/** Чем приложение закрывает свою задачу. */
export const AppTaskOutcome = F.picklist(
  ['done', 'declined', 'expired', 'cancelled'],
  'Чем кончилась: сделана, отказали, истекла, больше не нужна',
);

/** Кому поручить — на входе: одно из двух, это сверяет `onlyOneWay`. */
export const TaskPeopleInput = {
  assigneeId: v.pipe(
    v.optional(TaskFields.assigneeId),
    v.description('Кого назначить исполнителем; нет — назван personIds'),
  ),
  personIds: v.pipe(
    v.optional(
      v.pipe(
        TaskFields.personIds,
        v.minLength(1, 'Нужен хотя бы один человек'),
      ),
    ),
    v.description(
      'Список вместо исполнителя: задача ждёт, кто из них возьмёт; повторы и порядок ничего не значат; нет — назван assigneeId',
    ),
  ),
};

type PeopleInput = {
  readonly assigneeId?: string | undefined;
  readonly personIds?: readonly string[] | undefined;
};

/** Проверка входа целиком: исполнитель и список вместе не названы. */
export const notBothWays = <T extends PeopleInput>() =>
  v.check<T, string>(
    ({ assigneeId, personIds }) => !assigneeId || !personIds,
    'Нужно одно из двух: assigneeId — назначить этого человека; personIds — ждать, кто из списка возьмёт',
  );

/** Проверка входа целиком: назван исполнитель или список, но не оба. */
export const onlyOneWay = <T extends PeopleInput>() =>
  v.check<T, string>(
    ({ assigneeId, personIds }) => !assigneeId !== !personIds,
    'Нужно одно из двух: assigneeId — назначить этого человека; personIds — ждать, кто из списка возьмёт',
  );

/** Открыта ли задача и чем закончена. */
const TaskStanding = F.picklist(
  [
    ...(['waiting', 'active', 'open'] as const),
    ...(['done', 'declined', 'expired', 'cancelled', 'became'] as const),
  ],
  'Состояние задачи: ждёт, кто возьмёт, у исполнителя, открыта приложением, выполнена, отказались все, кому поручали, истекла, отменена, стала целью',
);

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
const TaskRow = v.strictObject({
  ...BaseEntityFields,
  /** Когда началась, если прошлое перенесли; день записи — `createdAt`. */
  happened: v.optional(HappenedVo),
  polisId: TaskFields.polisId,
  goalId: v.pipe(
    v.optional(TaskFields.goalId),
    v.description('Цель этого полиса; нет — в «Текущих»'),
  ),
  text: TaskFields.text,
  due: TaskFields.due,
  authorId: v.pipe(
    v.optional(F.uuid('того, кто поставил')),
    v.description('Кто поставил; нет — открыло приложение, app'),
  ),
  app: v.pipe(
    v.optional(v.strictObject(AppTaskFields)),
    v.description('Какое приложение открыло и ведёт; нет — поставил человек'),
  ),
  assignee: v.pipe(
    v.optional(
      v.strictObject({
        personId: TaskFields.assigneeId,
        how: F.picklist(
          ['assigned', 'taken'],
          'Как стал исполнителем: назначен или взял сам',
        ),
        at: F.timestamp('когда стал исполнителем'),
      }),
    ),
    v.description('Исполнитель; остаётся и у закрытой; нет — никто не взял'),
  ),
  people: v.pipe(
    v.optional(
      v.array(
        v.strictObject({
          personId: F.uuid('человека из списка'),
          declinedAt: v.pipe(
            v.optional(F.timestamp('отказа')),
            v.description('Когда отказался; нет — в силе'),
          ),
        }),
      ),
    ),
    v.description(
      'Список, кому предложили; остаётся у взятой и у закрытой; пустой у поручения — людей нет, ведёт агент; нет — назначили без списка',
    ),
  ),
  state: TaskStanding,
  closed: v.pipe(
    v.optional(
      v.strictObject({
        record: F.int('Номер записи о закрытии'),
        by: v.pipe(
          v.optional(F.uuid('того, кто закрыл')),
          v.description('Кто закрыл; нет — закрыло приложение, app'),
        ),
        at: F.timestamp('закрытия'),
        reason: v.pipe(
          v.optional(TaskFields.reason),
          v.description(
            'Почему отказались или отменили; нет — выполнена или стала целью',
          ),
        ),
        projectId: TaskFields.becameId,
        happened: v.optional(HappenedVo),
        ...TaskWordsFields,
      }),
    ),
    v.description('Чем закончена; нет — открыта'),
  ),
  lastRecord: F.int('Номер последней записи в истории'),
});

/**
 * Задачу ведёт кто-то один: человек или приложение; он же её и закрывает.
 * Слова о сделанном — только у выполненной человеком, и либо они, либо след
 * стёртых.
 */
export const TaskState = v.pipe(
  TaskRow,
  v.check(({ authorId, app, closed }) => {
    const byPerson = authorId !== undefined;
    return (
      byPerson === (app === undefined) &&
      (closed === undefined || byPerson === (closed.by !== undefined))
    );
  }, 'Задачу ставит и закрывает либо человек, либо приложение'),
  v.check(({ state, closed }) => {
    const { by, words, wordsErasedAt } = closed ?? {};
    const said = words !== undefined;
    const erased = wordsErasedAt !== undefined;
    if (!said && !erased) return true;
    return said !== erased && state === 'done' && by !== undefined;
  }, 'Слова или след стёртых, но не оба, — только у выполненной человеком'),
);

export type TaskState = v.InferOutput<typeof TaskState>;

/** Состояние в ответах и отказах — текст: прежний клиент прочтёт и новое. */
export const TaskStateText = v.pipe(
  v.string(),
  v.description(
    'Состояние: waiting — ждёт, кто возьмёт из списка, active — у исполнителя, open — открыта приложением и ждёт дела в нём, done — выполнена, declined — отказались все, кому поручали, expired — истекла, cancelled — отменена, became — стала целью; могут появиться новые',
  ),
);
