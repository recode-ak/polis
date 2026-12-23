import { DayFields, TextFields } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Поля любой записи; день и автора ставит система. */
const RecordFields = {
  no: F.int('Номер записи в истории проекта'),
  at: F.timestamp('записи'),
  by: F.uuid('автора записи'),
};

const due = v.pipe(
  v.optional(DayFields.day('Срок')),
  v.description('Срок, день в виде ГГГГ-ММ-ДД; нет — не назван'),
);

const customerName = TextFields.line('Заказчик');

const customer = v.pipe(
  v.optional(customerName),
  v.description('Заказчик, как его назвали; нет — проект для себя'),
);

/** Стадия внутри проекта: номер ей даёт план, и он не меняется. */
const stage = F.int('Номер стадии в проекте');

/** Проект заведён: с этой записи история начинается. */
const CreatedVo = v.strictObject({
  kind: v.pipe(v.literal('created'), v.description('Вид: проект заведён')),
  ...RecordFields,
  name: TextFields.line('Имя проекта'),
  result: TextFields.block('Результат проекта'),
  managerId: F.uuid('ведущего проекта'),
  customer,
  due,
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

/** Заказчик записан на день приёмки: сменят его позже — здесь прежний. */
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

const ProjectRecordVo = v.variant('kind', [
  CreatedVo,
  StageAddedVo,
  StageStartedVo,
  StageSubmittedVo,
  StageAcceptedVo,
]);

export type ProjectRecordVo = v.InferOutput<typeof ProjectRecordVo>;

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
};

/** Поля стадии — для контрактов операций. */
export const StageFields = {
  stage,
  name: StageAddedVo.entries.name,
  result: StageAddedVo.entries.result,
  check: StageAddedVo.entries.check,
  due,
  before: StageAddedVo.entries.before,
  ready: StageSubmittedVo.entries.ready,
  where: StageSubmittedVo.entries.where,
  words: StageAcceptedVo.entries.words,
  acceptedFor: StageAcceptedVo.entries.customer,
};

/** Состояние стадии — для контрактов чтения и отказов. */
export const StageState = F.picklist(
  ['next', 'started', 'submitted', 'accepted'],
  'Состояние стадии: дальше, идёт, сдана, принята',
);

export type StageState = v.InferOutput<typeof StageState>;
