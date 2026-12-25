import { TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Поля любой записи; день и автора ставит система. */
const RecordFields = {
  no: F.int('Номер записи в истории проекта'),
  at: F.timestamp('записи'),
  by: F.uuid('автора записи'),
};

const due = v.pipe(
  v.optional(F.day('Срок')),
  v.description('Срок, день в виде ГГГГ-ММ-ДД; нет — не назван'),
);

const customerName = TextFields.line('Заказчик');

const customer = v.pipe(
  v.optional(customerName),
  v.description('Заказчик, как его назвали; нет — проект для себя'),
);

/** Стадия внутри проекта: номер ей даёт план, и он не меняется. */
const stage = F.int('Номер стадии в проекте');

/** Зачем меняют план или проект; исправляет только автор, прежнее остаётся. */
const reason = TextFields.block('Причина');

/** Причина правки; не назвали — в записи её нет, и позже не добавить. */
const changeReason = v.pipe(
  v.optional(reason),
  v.description('Причина; нет — не назвали, позже не добавить'),
);

/**
 * Причина правки, где бывает срок. Нужна ли она, одна запись не знает: был ли
 * срок раньше, смотрит проект.
 */
const dueReason = v.pipe(
  v.optional(reason),
  v.description(
    'Причина; нужна, чтобы перенести или снять срок; нет — не назвали, позже не добавить',
  ),
);

/** Проект заведён: с этой записи история начинается. */
const CreatedVo = v.strictObject({
  kind: v.pipe(v.literal('created'), v.description('Вид: проект заведён')),
  ...RecordFields,
  name: TextFields.line('Имя проекта'),
  result: TextFields.block('Результат проекта'),
  managerId: F.uuid('руководителя проекта'),
  customer,
  due,
});

/** Правка проекта: в записи только то, что изменилось. */
const ChangedVo = v.strictObject({
  kind: v.pipe(v.literal('changed'), v.description('Вид: проект изменён')),
  ...RecordFields,
  name: v.pipe(
    v.optional(CreatedVo.entries.name),
    v.description('Новое имя проекта; нет — прежнее'),
  ),
  result: v.pipe(
    v.optional(CreatedVo.entries.result),
    v.description('Новый результат проекта; нет — прежний'),
  ),
  customer: v.pipe(
    v.optional(v.nullable(customerName)),
    v.description('Новый заказчик; null — проект для себя; нет — прежний'),
  ),
  due: v.pipe(
    v.optional(v.nullable(F.day('Срок'))),
    v.description(
      'Новый срок проекта, день в виде ГГГГ-ММ-ДД; null — снять срок; нет — прежний',
    ),
  ),
  reason: dueReason,
});

const ManagerAssignedVo = v.strictObject({
  kind: v.pipe(
    v.literal('managerAssigned'),
    v.description('Вид: сменили руководителя проекта'),
  ),
  ...RecordFields,
  managerId: CreatedVo.entries.managerId,
  reason,
});

/** Закрыт насовсем: после этой записи — только исправления слов. */
const CompletedVo = v.strictObject({
  kind: v.pipe(v.literal('completed'), v.description('Вид: проект выполнен')),
  ...RecordFields,
});

const StoppedVo = v.strictObject({
  kind: v.pipe(v.literal('stopped'), v.description('Вид: проект остановлен')),
  ...RecordFields,
  reason,
});

/** Стадия добавлена в план: в конец или перед названной. */
const StageAddedVo = v.strictObject({
  kind: v.pipe(v.literal('stageAdded'), v.description('Вид: новая стадия')),
  ...RecordFields,
  stage,
  name: TextFields.line('Имя стадии'),
  result: TextFields.block('Что будет готово'),
  check: TextFields.block('Как проверить, что готово'),
  due,
  before: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description('Перед какой стадией поставить; нет — в конец плана'),
  ),
  splitFrom: v.pipe(
    v.optional(F.int('Номер стадии')),
    v.description('Из какой стадии выделена; нет — добавлена сама'),
  ),
});

/** Правка текста: в записи только то, что изменилось. */
const StageChangedVo = v.strictObject({
  kind: v.pipe(
    v.literal('stageChanged'),
    v.description('Вид: стадия изменена'),
  ),
  ...RecordFields,
  stage,
  name: v.pipe(
    v.optional(StageAddedVo.entries.name),
    v.description('Новое имя стадии; нет — прежнее'),
  ),
  result: v.pipe(
    v.optional(StageAddedVo.entries.result),
    v.description('Что теперь будет готово; нет — прежнее'),
  ),
  check: v.pipe(
    v.optional(StageAddedVo.entries.check),
    v.description('Как теперь проверить, что готово; нет — по-прежнему'),
  ),
  reason: changeReason,
});

const StageDueMovedVo = v.strictObject({
  kind: v.pipe(
    v.literal('stageDueMoved'),
    v.description('Вид: срок стадии назван, перенесён или снят'),
  ),
  ...RecordFields,
  stage,
  due: v.pipe(
    v.nullable(F.day('Срок')),
    v.description('Новый срок, день в виде ГГГГ-ММ-ДД; null — снять срок'),
  ),
  reason: dueReason,
});

/** Стадия ушла из плана; её части — следом, записями `stageAdded`. */
const StageSplitVo = v.strictObject({
  kind: v.pipe(v.literal('stageSplit'), v.description('Вид: стадия разделена')),
  ...RecordFields,
  stage,
  reason,
});

const StageRemovedVo = v.strictObject({
  kind: v.pipe(v.literal('stageRemoved'), v.description('Вид: стадия убрана')),
  ...RecordFields,
  stage,
  reason,
});

const StageStartedVo = v.strictObject({
  kind: v.pipe(v.literal('stageStarted'), v.description('Вид: стадия начата')),
  ...RecordFields,
  stage,
});

const StageSubmittedVo = v.strictObject({
  kind: v.pipe(v.literal('stageSubmitted'), v.description('Вид: стадия сдана')),
  ...RecordFields,
  stage,
  ready: TextFields.block('Что готово'),
  where: TextFields.block('Где посмотреть'),
});

/**
 * Заказчик — только если приняли с его слов, и на день приёмки: сменят его
 * позже — здесь прежний.
 */
const StageAcceptedVo = v.strictObject({
  kind: v.pipe(
    v.literal('stageAccepted'),
    v.description('Вид: стадия принята'),
  ),
  ...RecordFields,
  stage,
  words: TextFields.block('Слова приёмки'),
  customer: v.pipe(
    v.optional(customerName),
    v.description('С чьих слов приняли; нет — своими'),
  ),
});

const StageReturnedVo = v.strictObject({
  kind: v.pipe(
    v.literal('stageReturned'),
    v.description('Вид: сданная стадия возвращена'),
  ),
  ...RecordFields,
  stage,
  words: TextFields.block('Что доделать'),
});

/** Какие слова записи исправляют. */
const wordsField = F.picklist(
  ['reason', 'ready', 'where', 'words'],
  'Какие слова записи: причина, что готово, где посмотреть, слова приёмки или возврата',
);

/** Новая редакция слов другой записи: сама та запись не меняется. */
const WordsCorrectedVo = v.strictObject({
  kind: v.pipe(
    v.literal('wordsCorrected'),
    v.description('Вид: автор исправил свои слова'),
  ),
  ...RecordFields,
  record: F.int('Номер записи, чьи слова исправлены'),
  field: wordsField,
  text: TextFields.block('Новые слова'),
});

/** Записи по видам — для схемы истории в ответе. */
export const ProjectRecords = {
  created: CreatedVo,
  changed: ChangedVo,
  managerAssigned: ManagerAssignedVo,
  stageAdded: StageAddedVo,
  stageChanged: StageChangedVo,
  stageDueMoved: StageDueMovedVo,
  stageSplit: StageSplitVo,
  stageRemoved: StageRemovedVo,
  stageStarted: StageStartedVo,
  stageSubmitted: StageSubmittedVo,
  stageAccepted: StageAcceptedVo,
  stageReturned: StageReturnedVo,
  completed: CompletedVo,
  stopped: StoppedVo,
  wordsCorrected: WordsCorrectedVo,
};

const ProjectRecordVo = v.variant('kind', [
  CreatedVo,
  ChangedVo,
  ManagerAssignedVo,
  StageAddedVo,
  StageChangedVo,
  StageDueMovedVo,
  StageSplitVo,
  StageRemovedVo,
  StageStartedVo,
  StageSubmittedVo,
  StageAcceptedVo,
  StageReturnedVo,
  CompletedVo,
  StoppedVo,
  WordsCorrectedVo,
]);

export type ProjectRecordVo = v.InferOutput<typeof ProjectRecordVo>;

/** Запись одного вида. */
export type RecordOf<K extends ProjectRecordVo['kind']> = Extract<
  ProjectRecordVo,
  { kind: K }
>;

/**
 * Entity проекта — единственное место структуры состояния. Стадии, их
 * состояние и счёт здесь не хранятся: они следуют из записей. Схема строгая:
 * поле или вид записи другой версии — отказ, а не тихое стирание.
 */
export const ProjectState = v.strictObject({
  ...BaseEntityFields,
  polisId: F.uuid('компании'),
  records: v.pipe(
    v.tupleWithRest([CreatedVo], ProjectRecordVo),
    v.description('История проекта: записи только добавляются'),
  ),
});

export type ProjectState = v.InferOutput<typeof ProjectState>;

/** Поля проекта, которые человек вводит и читает, — для контрактов операций. */
export const ProjectFields = {
  name: CreatedVo.entries.name,
  result: CreatedVo.entries.result,
  managerId: CreatedVo.entries.managerId,
  customer,
  due,
  newName: ChangedVo.entries.name,
  newResult: ChangedVo.entries.result,
  newCustomer: ChangedVo.entries.customer,
  newDue: ChangedVo.entries.due,
  reason,
  changeReason: ChangedVo.entries.reason,
};

/** Поля стадии — для контрактов операций. */
export const StageFields = {
  stage,
  name: StageAddedVo.entries.name,
  result: StageAddedVo.entries.result,
  check: StageAddedVo.entries.check,
  due,
  before: StageAddedVo.entries.before,
  splitFrom: StageAddedVo.entries.splitFrom,
  newDue: StageDueMovedVo.entries.due,
  reason,
  changeReason: StageChangedVo.entries.reason,
  dueReason: StageDueMovedVo.entries.reason,
  ready: StageSubmittedVo.entries.ready,
  where: StageSubmittedVo.entries.where,
  words: StageAcceptedVo.entries.words,
  acceptedFor: StageAcceptedVo.entries.customer,
  remark: StageReturnedVo.entries.words,
};

/** Поля исправления слов — для контрактов операций и отказов. */
export const WordsFields = {
  record: WordsCorrectedVo.entries.record,
  field: wordsField,
  text: WordsCorrectedVo.entries.text,
};

export type WordsField = v.InferOutput<typeof wordsField>;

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
};

/** Тексты стадии на входе действий. */
export const StageInputFields = {
  name: TextLimits.line(StageFields.name),
  result: TextLimits.block(StageFields.result),
  check: TextLimits.block(StageFields.check),
  reason: TextLimits.block(StageFields.reason),
  changeReason: TextLimits.block(StageFields.changeReason),
  dueReason: TextLimits.block(StageFields.dueReason),
  ready: TextLimits.block(StageFields.ready),
  where: TextLimits.block(StageFields.where),
  words: TextLimits.block(StageFields.words),
  remark: TextLimits.block(StageFields.remark),
};

/** Новая редакция слов на входе действия. */
export const WordsInputFields = {
  text: TextLimits.block(WordsFields.text),
};

/** Открыт ли проект и чем закончен — для контрактов чтения и отказов. */
export const ProjectStanding = F.picklist(
  ['open', 'completed', 'stopped'],
  'Состояние проекта: открыт, выполнен, остановлен',
);

export type ProjectStanding = v.InferOutput<typeof ProjectStanding>;

/** Состояние стадии — для контрактов чтения и отказов. */
export const StageState = F.picklist(
  ['next', 'started', 'submitted', 'accepted'],
  'Состояние стадии: дальше, идёт, сдана, принята',
);

export type StageState = v.InferOutput<typeof StageState>;

/** Как приняли — для контрактов операций: в записи это имя заказчика. */
export const AcceptanceBasis = F.picklist(
  ['customer', 'own'],
  'Как приняли: customer — со слов заказчика, own — проверили сами. Говорит принявший, система не проверяет',
);

export type AcceptanceBasis = v.InferOutput<typeof AcceptanceBasis>;
