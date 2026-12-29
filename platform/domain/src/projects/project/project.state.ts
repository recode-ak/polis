import { HappenedVo, TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

const name = TextFields.line('Имя проекта');
const result = TextFields.block('Результат проекта');
const customerName = TextFields.line('Заказчик');

const due = v.pipe(
  v.optional(F.day('Срок')),
  v.description('Срок, день в виде ГГГГ-ММ-ДД; нет — не назван'),
);

/** Зачем меняют план или проект; исправляет только автор, прежнее остаётся. */
const reason = TextFields.block('Причина');

/**
 * Причина правки, где бывает срок. Нужна ли она, одно поле не знает: был ли
 * срок раньше, смотрит проект.
 */
const dueReason = v.pipe(
  v.optional(reason),
  v.description(
    'Причина; нужна, чтобы перенести или снять срок; нет — не назвали, позже не добавить',
  ),
);

/** Поля проекта, которые человек вводит и читает, — для событий и операций. */
export const ProjectFields = {
  name,
  result,
  managerId: F.uuid('руководителя проекта'),
  ownPolisId: v.pipe(
    v.optional(F.uuid('своего полиса проекта')),
    v.description(
      'Свой полис проекта: руководит проектом тот, кто ведёт этот полис; нет — это цель, её ведёт названный человек. Называют при заведении или дают цели потом, giveOwnPolis, и насовсем',
    ),
  ),
  acceptorId: F.uuid('принимающего'),
  customer: v.pipe(
    v.optional(customerName),
    v.description('Заказчик, как его назвали; нет — проект для себя'),
  ),
  due,
  current: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Да — цель в «Текущих» своего полиса; нет — в «Делах», и у проекта со своим полисом. Меняет moveProject',
    ),
  ),
  /** В записи о перемене — и «нет». */
  newCurrent: v.pipe(
    v.optional(F.boolean('Место цели')),
    v.description(
      'Где теперь цель: да — в «Текущих», нет — в «Делах»; нет поля — о месте запись не говорит',
    ),
  ),
  newName: v.pipe(
    v.optional(name),
    v.description('Новое имя проекта; нет — прежнее'),
  ),
  newResult: v.pipe(
    v.optional(result),
    v.description('Новый результат проекта; нет — прежний'),
  ),
  newCustomer: v.pipe(
    v.optional(v.nullable(customerName)),
    v.description('Новый заказчик; null — проект для себя; нет — прежний'),
  ),
  newDue: v.pipe(
    v.optional(v.nullable(F.day('Срок'))),
    v.description(
      'Новый срок проекта, день в виде ГГГГ-ММ-ДД; null — снять срок; нет — прежний',
    ),
  ),
  reason,
  changeReason: dueReason,
};

const stageName = TextFields.line('Имя стадии');
const stageResult = TextFields.block('Что будет готово');
const stageCheck = TextFields.block('Как проверить, что готово');

/** Поля хода вложенной цели и прежних стадий: их держат записи истории. */
export const StageFields = {
  /** Номер даёт план, и он не меняется. */
  stage: F.int('Номер стадии в проекте'),
  name: stageName,
  result: stageResult,
  check: stageCheck,
  due,
  before: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description('Перед какой стадией поставить; нет — в конец плана'),
  ),
  splitFrom: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description('Из какой стадии выделена; нет — добавлена сама'),
  ),
  newName: v.pipe(
    v.optional(stageName),
    v.description('Новое имя стадии; нет — прежнее'),
  ),
  newResult: v.pipe(
    v.optional(stageResult),
    v.description('Что теперь будет готово; нет — прежнее'),
  ),
  newCheck: v.pipe(
    v.optional(stageCheck),
    v.description('Как теперь проверить, что готово; нет — по-прежнему'),
  ),
  newDue: v.pipe(
    v.nullable(F.day('Срок')),
    v.description('Новый срок, день в виде ГГГГ-ММ-ДД; null — снять срок'),
  ),
  reason,
  /** Не назвали — в записи её нет, и позже не добавить. */
  changeReason: v.pipe(
    v.optional(reason),
    v.description('Причина; нет — не назвали, позже не добавить'),
  ),
  dueReason,
  ready: TextFields.block('Что готово'),
  where: TextFields.block('Где посмотреть'),
  words: TextFields.block('Слова приёмки'),
  /** Заказчик на день приёмки: сменят его позже — здесь прежний. */
  acceptedFor: v.pipe(
    v.optional(customerName),
    v.description(
      'Заказчик проекта, с чьих слов решили; нет — своими или не сказано',
    ),
  ),
  saidBy: v.pipe(
    v.optional(TextFields.line('Чьи слова')),
    v.description(
      'Кто из людей заказчика это сказал, как его назвали; нет — не названо',
    ),
  ),
  byAcceptor: v.pipe(
    v.optional(F.boolean('Решил названный принимающий')),
    v.description(
      'Да — решил названный принимающий; нет — организатор, принимающего не было',
    ),
  ),
  remark: TextFields.block('Что доделать'),
};

/** Поля исправления слов — для событий, операций и отказов. */
export const WordsFields = {
  record: F.int('Номер записи, чьи слова исправлены'),
  field: F.picklist(
    ['reason', 'ready', 'where', 'words'],
    'Какие слова записи: причина, что готово, где посмотреть, слова приёмки, возврата или закрытия выполненным',
  ),
  text: TextFields.block('Новые слова'),
};

export type WordsField = v.InferOutput<typeof WordsFields.field>;

/** Открыт ли проект и чем закончен; четвёртого прежний тег не прочтёт. */
export const ProjectStanding = F.picklist(
  ['open', 'completed', 'stopped'],
  'Состояние проекта: открыт, выполнен, остановлен; отменён — остановлен с признаком cancelled, полис стал другого вида — с became',
);

/** Чем закрыли проект — для хранения, событий, ответов и отказов. */
export const ClosingFields = {
  cancelled: v.pipe(
    v.optional(F.boolean('Проект отменён')),
    v.description(
      'Да — отменён: передумали или завели по ошибке; нет — не отменяли',
    ),
  ),
  became: v.pipe(
    v.optional(v.pipe(v.string(), v.description('Новый вид полиса'))),
    v.description(
      'Кем стал свой полис: department — подразделение, company — компания; дело этим закрыто, а полис — нет: вид он мог сменить и потом, а закрыт ли сейчас, говорит getPolis. Могут появиться новые; нет — вид полиса не меняли',
    ),
  ),
  words: TextFields.block('Что приняли'),
};

/** Состояние стадии плана. */
export const StageState = F.picklist(
  ['next', 'started', 'submitted', 'accepted'],
  'Состояние стадии: дальше, идёт, сдана, принята',
);

export type StageState = v.InferOutput<typeof StageState>;

/** Как приняли: в событии вместо этого — имя заказчика. */
export const AcceptanceBasis = F.picklist(
  ['customer', 'own'],
  'Как приняли: customer — со слов заказчика, own — проверили сами. Говорит принявший, система не проверяет',
);

export type AcceptanceBasis = v.InferOutput<typeof AcceptanceBasis>;

/** Чьё это решение — о приёмке и о возврате. */
export const DecisionFields = {
  customer: StageFields.acceptedFor,
  saidBy: StageFields.saidBy,
  byAcceptor: StageFields.byAcceptor,
};

/** Основание возврата: прежние возвраты его не знают. */
export const ReturnBasis = v.pipe(
  v.optional(AcceptanceBasis),
  v.description(
    'Как решили вернуть: customer — со слов заказчика, own — сами; нет — не сказано',
  ),
);

/** Слова сейчас и прежние редакции: строгая схема, как и всё состояние. */
const words = (text: v.GenericSchema<string>, label: string) =>
  v.pipe(
    v.strictObject({
      text,
      at: F.timestamp('этой редакции'),
      previous: v.pipe(
        v.optional(
          v.array(
            v.strictObject({
              text: F.string('Прежние слова'),
              at: F.timestamp('прежней редакции'),
            }),
          ),
        ),
        v.description(
          'Прежние редакции от старой к новой; нет — не исправляли',
        ),
      ),
    }),
    v.description(label),
  );

/** Сказанное в записи; по её номеру исправление находит слова. */
const said = {
  record: F.int('Номер записи, где это сказано'),
  by: F.uuid('автора записи'),
  at: F.timestamp('записи'),
};

/** Что обещает стадия: и та, что в плане, и ушедшая. */
export const StagePromise = {
  stage: StageFields.stage,
  name: StageFields.name,
  result: StageFields.result,
  check: StageFields.check,
  due,
  firstDue: v.pipe(
    due,
    v.description(
      'Первый названный срок, у части — от разделённой; остаётся, даже когда срок сняли; нет — срок не называли',
    ),
  ),
  changedAt: v.pipe(
    v.optional(F.timestamp('последней правки текста')),
    v.description(
      'Когда правили имя, обещанное или проверку; нет — не правили',
    ),
  ),
  splitFrom: StageFields.splitFrom,
};

/** Кто начал и что вернули: остаётся и у ушедшей из плана. */
const path = {
  started: v.pipe(
    v.optional(v.strictObject({ by: said.by, at: said.at })),
    v.description('Кто и когда начал; нет — не начинали'),
  ),
  returned: v.pipe(
    v.optional(
      v.strictObject({
        ...said,
        times: F.int('Сколько раз возвращали'),
        words: words(StageFields.remark, 'Что доделать'),
        basis: ReturnBasis,
        ...DecisionFields,
      }),
    ),
    v.description('Последний возврат; нет — не возвращали'),
  ),
};

const SubmissionVo = v.strictObject({
  ...said,
  ready: words(StageFields.ready, 'Что готово'),
  where: words(StageFields.where, 'Где посмотреть'),
});

const StageVo = v.strictObject({
  ...StagePromise,
  ...path,
  state: StageState,
  submission: v.pipe(
    v.optional(SubmissionVo),
    v.description('Сдача; нет — не сдана или возвращена'),
  ),
  acceptance: v.pipe(
    v.optional(
      v.strictObject({
        ...said,
        words: words(StageFields.words, 'Слова приёмки'),
        basis: AcceptanceBasis,
        ...DecisionFields,
      }),
    ),
    v.description('Приёмка; нет — не принята'),
  ),
});

export type StageVo = v.InferOutput<typeof StageVo>;

const DroppedStageVo = v.strictObject({
  ...StagePromise,
  ...path,
  state: F.picklist(['removed', 'split'], 'Убрана или разделена на части'),
  ...said,
  reason: words(reason, 'Причина'),
});

export type DroppedStageVo = v.InferOutput<typeof DroppedStageVo>;

/** На чём стоит вложенная цель; «принята» и «сделана» — это уже закрытая. */
export const GoalStep = F.picklist(
  ['next', 'started', 'submitted'],
  'Ход вложенной цели: впереди, в работе, сдана',
);

export type GoalStep = v.InferOutput<typeof GoalStep>;

/**
 * Приёмка вложенной цели. Кто, когда и слова — в `closed`, как у любого
 * выполненного дела: второй копии нет.
 */
export const GoalAcceptanceVo = v.strictObject({
  basis: AcceptanceBasis,
  ...DecisionFields,
});

/**
 * Чем вложенная цель больше обычной. Одним полем: половины вложенной цели не
 * бывает. Закрытие его не трогает — видно, на чём она стояла.
 */
const NestedVo = v.strictObject({
  goalId: F.uuid('внешней цели: в ней эта стоит насовсем'),
  /** Дробное встаёт между соседними, не трогая их. */
  order: v.pipe(
    v.number(),
    v.description('Место среди соседних; равные — по дню заведения'),
  ),
  check: v.pipe(
    v.optional(StageFields.check),
    v.description('Как проверить, что готово; нет — не сказано'),
  ),
  step: GoalStep,
  ...path,
  started: v.pipe(
    path.started,
    v.description(
      'Кто и когда начал; нет — не начинали или начало приложение: оно и его день — в записи истории',
    ),
  ),
  submission: v.pipe(
    v.optional(SubmissionVo),
    v.description(
      'Последняя сдача: остаётся и после возврата, ждёт ли приёмки — говорит step; нет — не сдавали',
    ),
  ),
  acceptance: v.pipe(
    v.optional(GoalAcceptanceVo),
    v.description(
      'Приёмка; нет у выполненной — её закрыло приложение, без приёмки',
    ),
  ),
});

export type NestedVo = v.InferOutput<typeof NestedVo>;

/** В «Текущих» стоит только цель — и в состоянии, и на входе `createProject`. */
export const onlyGoalIsCurrent = ({
  current,
  ownPolisId,
}: {
  readonly current?: true | undefined;
  readonly ownPolisId?: string | undefined;
}): boolean => !current || !ownPolisId;
export const CURRENT_IS_GOAL =
  'current — только у цели: проект со своим полисом в «Текущих» не стоит';

/**
 * Entity проекта — единственное место структуры состояния. Здесь — только «как
 * сейчас»: что было, хранят события. День заведения — `createdAt`. Схема строгая: поле другой
 * версии — отказ, а не тихое стирание.
 */
export const ProjectState = v.pipe(
  v.strictObject({
    ...BaseEntityFields,
    /** Когда завели, если прошлое перенесли; день записи — `createdAt`. */
    happened: v.optional(HappenedVo),
    polisId: F.uuid('компании'),
    ownPolisId: ProjectFields.ownPolisId,
    current: ProjectFields.current,
    name,
    formerNames: v.pipe(
      v.array(name),
      v.description(
        'Прежние имена, от старого к новому: другой проект компании их не возьмёт',
      ),
    ),
    result,
    resultChangedAt: v.pipe(
      v.optional(F.timestamp('последней правки результата')),
      v.description('Когда правили результат; нет — тот же, что при заведении'),
    ),
    customer: ProjectFields.customer,
    managerId: v.pipe(
      v.optional(ProjectFields.managerId),
      v.description(
        'Кто ведёт цель; у проекта со своим полисом поля нет: его ведёт руководитель полиса',
      ),
    ),
    acceptorId: v.pipe(
      v.optional(ProjectFields.acceptorId),
      v.description(
        'Кто принимает, возвращает и закрывает выполненным; нет — любой организатор управляющего полиса, а у вложенной — принимающий внешней, не назван и там — её руководитель',
      ),
    ),
    due,
    firstDue: v.pipe(
      due,
      v.description(
        'Первый названный срок проекта: остаётся, даже когда срок сняли; нет — не называли',
      ),
    ),
    dueMoves: F.int('Переносы срока проекта; назвать впервые — не перенос'),
    state: ProjectStanding,
    closed: v.pipe(
      v.optional(
        v.strictObject({
          ...said,
          by: v.pipe(
            v.optional(F.uuid('закрывшего')),
            v.description('Нет — закрыло приложение'),
          ),
          app: v.pipe(
            v.optional(F.string('Приложение, закрывшее дело')),
            v.description('Нет — закрыл человек'),
          ),
          reason: v.pipe(
            v.optional(words(reason, 'Причина')),
            v.description(
              'Почему остановили, отменили или сменили вид полиса; нет — выполнен',
            ),
          ),
          cancelled: ClosingFields.cancelled,
          became: ClosingFields.became,
          words: v.pipe(
            v.optional(words(ClosingFields.words, 'Что приняли')),
            v.description('Слова выполненного; нет — не назвали'),
          ),
          happened: v.optional(HappenedVo),
        }),
      ),
      v.description('Кто и когда закрыл; нет — открыт'),
    ),
    // Прежние стадии: новых нет, а без этих полей прежний код дело не откроет.
    stages: v.pipe(
      v.optional(v.array(StageVo)),
      v.description('Прежний план по стадиям; нет или пусто — его не было'),
    ),
    dropped: v.pipe(
      v.optional(v.array(DroppedStageVo)),
      v.description(
        'Стадии, ушедшие из прежнего плана; нет или пусто — таких не было',
      ),
    ),
    stageDueMoves: v.pipe(
      v.optional(F.int('Переносы срока у прежних стадий')),
      v.description('Нет — стадий не было'),
    ),
    addedAfterStart: v.pipe(
      v.optional(F.int('Сколько прежних стадий добавили после начала первой')),
      v.description('Нет — стадий не было'),
    ),
    lastRecord: F.int('Номер последней записи в истории'),
    nested: v.pipe(
      v.optional(NestedVo),
      v.description('Место внутри другой цели и ход; нет — верхняя'),
    ),
  }),
  v.check(
    ({ managerId, ownPolisId }) => !managerId !== !ownPolisId,
    'Нужно ровно одно: managerId — цель, ownPolisId — проект со своим полисом',
  ),
  v.check((said) => onlyGoalIsCurrent(said), CURRENT_IS_GOAL),
  v.check(
    ({ closed }) => !closed || !closed.by !== !closed.app,
    'Закрыл либо человек, либо приложение',
  ),
  v.check(
    ({ nested, ownPolisId, current, customer }) =>
      !nested || (!ownPolisId && !current && !customer),
    'У вложенной цели нет своего полиса, места в «Текущих» и заказчика',
  ),
  v.check(
    ({ nested, state }) => !nested?.acceptance || state === 'completed',
    'Приёмка — только у выполненной вложенной цели',
  ),
);

export type ProjectState = v.InferOutput<typeof ProjectState>;

/*
 * Тексты, какими их принимают действия, — с пределом длины. В хранении и
 * ответах предела нет.
 */

/** Тексты проекта на входе действий. */
export const ProjectInputFields = {
  name: TextLimits.line(ProjectFields.name),
  result: TextLimits.block(ProjectFields.result),
  customer: TextLimits.line(ProjectFields.customer),
  newName: TextLimits.line(ProjectFields.newName),
  newResult: TextLimits.block(ProjectFields.newResult),
  newCustomer: TextLimits.line(ProjectFields.newCustomer),
  reason: TextLimits.block(ProjectFields.reason),
  changeReason: TextLimits.block(ProjectFields.changeReason),
  /** Что приняли, закрывая выполненным. */
  words: TextLimits.block(ClosingFields.words),
};

/** Тексты вложенной цели на входе действий: как проверить, сдача, решение. */
export const StepInputFields = {
  check: TextLimits.block(StageFields.check),
  ready: TextLimits.block(StageFields.ready),
  where: TextLimits.block(StageFields.where),
  words: TextLimits.block(StageFields.words),
  remark: TextLimits.block(StageFields.remark),
  saidBy: TextLimits.line(StageFields.saidBy),
};

/** Чьи слова говорят, только когда решали со слов заказчика. */
export const isSaidByCustomer = (said: {
  readonly basis?: AcceptanceBasis;
  readonly saidBy?: string;
}): boolean => said.saidBy === undefined || said.basis === 'customer';

export const SAID_BY_ALONE =
  'saidBy — чьи слова — только вместе с basis: customer, со слов заказчика';

/** Новая редакция слов на входе действия. */
export const WordsInputFields = {
  text: TextLimits.block(WordsFields.text),
};
