import { TextFields } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Поля любой записи; день и автора ставит система. */
const RecordFields = {
  no: F.int('Номер записи в истории компании'),
  at: F.timestamp('записи'),
  by: F.uuid('автора записи'),
};

/** Компания зарегистрирована: с неё история начинается. */
const RegisteredVo = v.strictObject({
  kind: v.pipe(v.literal('registered'), v.description('Вид: регистрация')),
  ...RecordFields,
  name: TextFields.line('Имя компании'),
});

/** Редакция пути к голосу целиком: действует со дня записи. */
const VoicePathVo = v.strictObject({
  kind: v.pipe(v.literal('voicePath'), v.description('Вид: путь к голосу')),
  ...RecordFields,
  text: TextFields.block('Как в компании получают голос'),
});

const PolisRecordVo = v.variant('kind', [RegisteredVo, VoicePathVo]);

export type PolisRecordVo = v.InferOutput<typeof PolisRecordVo>;

/**
 * Entity компании — единственное место структуры состояния. Имя, путь к
 * голосу и состав здесь не хранятся: они следуют из записей. Схема строгая:
 * поле или вид записи новой версии — отказ, а не тихое стирание.
 */
export const PolisState = v.strictObject({
  ...BaseEntityFields,
  description: v.optional(TextFields.block('Описание компании')),
  leaderId: F.uuid('руководителя'),
  records: v.pipe(
    v.tupleWithRest([RegisteredVo], PolisRecordVo),
    v.description('История компании: записи только добавляются'),
  ),
});

export type PolisState = v.InferOutput<typeof PolisState>;

/** Поля, которые человек вводит и читает, — для контрактов операций. */
export const PolisFields = {
  name: RegisteredVo.entries.name,
  voicePath: VoicePathVo.entries.text,
};

/** Вид записи истории — для контракта чтения. */
export const PolisRecordKind = F.picklist(
  ['registered', 'voicePath'],
  'Вид записи',
);
