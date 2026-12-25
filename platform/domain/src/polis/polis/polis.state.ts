import { TextFields, TextLimits } from '@polis/kernel';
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

/** Описание целиком: действует со дня записи, прежнее остаётся в своей. */
const DescribedVo = v.strictObject({
  kind: v.pipe(v.literal('described'), v.description('Вид: описание')),
  ...RecordFields,
  text: TextFields.block('Описание компании'),
});

/** Редакция пути к голосу целиком: действует со дня записи. */
const VoicePathVo = v.strictObject({
  kind: v.pipe(v.literal('voicePath'), v.description('Вид: путь к голосу')),
  ...RecordFields,
  text: TextFields.block('Как в компании получают голос'),
});

/** Новое имя: действует со дня записи, прежнее остаётся в своей. */
const RenamedVo = v.strictObject({
  kind: v.pipe(v.literal('renamed'), v.description('Вид: новое имя')),
  ...RecordFields,
  name: RegisteredVo.entries.name,
});

/** Прежняя редакция основания; исправляет всегда автор записи. */
const BasisEditionVo = v.strictObject({
  text: TextFields.line('Прежний текст'),
  correctedAt: F.timestamp('исправления'),
});

/** Прежние редакции основания — у каждого вида записи свои слова. */
function editions<const S extends v.GenericSchema>(edition: S) {
  return v.pipe(
    v.optional(v.array(edition)),
    v.description(
      'Прежние редакции основания, от старой к новой; нет — не исправляли',
    ),
  );
}

/** Основание и что в нём стояло раньше. */
const BasisFields = {
  basis: TextFields.line('Основание'),
  previousBasis: editions(BasisEditionVo),
};

/** Поля записи о человеке: кого касается и за что. */
const AboutPersonFields = {
  ...RecordFields,
  personId: F.uuid('человека, о котором запись'),
  ...BasisFields,
};

/** Человек принят: член со дня записи. */
const AcceptedVo = v.strictObject({
  kind: v.pipe(v.literal('accepted'), v.description('Вид: приём')),
  ...AboutPersonFields,
  voice: F.boolean('Принят сразу с голосом'),
});

const VoiceGrantedVo = v.strictObject({
  kind: v.pipe(v.literal('voiceGranted'), v.description('Вид: голос дан')),
  ...AboutPersonFields,
});

const VoiceRevokedVo = v.strictObject({
  kind: v.pipe(v.literal('voiceRevoked'), v.description('Вид: голос снят')),
  ...AboutPersonFields,
});

const ExcludedVo = v.strictObject({
  kind: v.pipe(v.literal('excluded'), v.description('Вид: исключение')),
  ...AboutPersonFields,
});

/** Выход по своей воле: вышедший — всегда автор записи, причина — по желанию. */
const LeftVo = v.strictObject({
  kind: v.pipe(v.literal('left'), v.description('Вид: выход')),
  ...RecordFields,
  ...BasisFields,
  basis: v.optional(BasisFields.basis),
});

/** Взят в организаторы: в группе со дня записи. */
const OrganizerAddedVo = v.strictObject({
  kind: v.pipe(
    v.literal('organizerAdded'),
    v.description('Вид: взят в организаторы'),
  ),
  ...AboutPersonFields,
});

/** Выведен из организаторов; членом и с голосом остаётся. */
const OrganizerRemovedVo = v.strictObject({
  kind: v.pipe(
    v.literal('organizerRemoved'),
    v.description('Вид: выведен из организаторов'),
  ),
  ...AboutPersonFields,
});

/** Прежняя редакция причины смены: и в ней бывают строки. */
const ReasonEditionVo = v.strictObject({
  ...BasisEditionVo.entries,
  text: TextFields.block('Прежний текст'),
});

/**
 * Руководитель сменён; человек записи — новый. Основание — пояснение в
 * несколько строк, документы — ссылками в нём.
 */
const LeaderChangedVo = v.strictObject({
  kind: v.pipe(
    v.literal('leaderChanged'),
    v.description('Вид: сменён руководитель'),
  ),
  ...RecordFields,
  personId: F.uuid('нового руководителя'),
  previousLeaderId: F.uuid('прежнего руководителя'),
  basis: TextFields.block('Причина смены руководителя'),
  previousBasis: editions(ReasonEditionVo),
});

/** Записи по видам — для схем событий. */
export const PolisRecords = {
  registered: RegisteredVo,
  described: DescribedVo,
  voicePath: VoicePathVo,
  renamed: RenamedVo,
  accepted: AcceptedVo,
  voiceGranted: VoiceGrantedVo,
  voiceRevoked: VoiceRevokedVo,
  excluded: ExcludedVo,
  left: LeftVo,
  organizerAdded: OrganizerAddedVo,
  organizerRemoved: OrganizerRemovedVo,
  leaderChanged: LeaderChangedVo,
};

const PolisRecordVo = v.variant('kind', [
  RegisteredVo,
  DescribedVo,
  VoicePathVo,
  RenamedVo,
  AcceptedVo,
  VoiceGrantedVo,
  VoiceRevokedVo,
  ExcludedVo,
  LeftVo,
  OrganizerAddedVo,
  OrganizerRemovedVo,
  LeaderChangedVo,
]);

export type PolisRecordVo = v.InferOutput<typeof PolisRecordVo>;

/**
 * Entity компании — единственное место структуры состояния. Имя, описание,
 * путь к голосу, состав и организаторы здесь не хранятся: они следуют из
 * записей. Схема строгая: поле или вид записи другой версии — отказ, а не
 * тихое стирание.
 */
export const PolisState = v.strictObject({
  ...BaseEntityFields,
  leaderId: F.uuid('руководителя'),
  records: v.pipe(
    v.tupleWithRest([RegisteredVo], PolisRecordVo),
    v.description(
      'История компании: записи только добавляются, исправить можно лишь основание — прежнее остаётся рядом',
    ),
  ),
});

export type PolisState = v.InferOutput<typeof PolisState>;

/** Поля, которые человек вводит и читает, — для контрактов операций. */
export const PolisFields = {
  name: RegisteredVo.entries.name,
  description: DescribedVo.entries.text,
  voicePath: VoicePathVo.entries.text,
  personId: AcceptedVo.entries.personId,
  voice: AcceptedVo.entries.voice,
  recordNo: RecordFields.no,
  basis: BasisFields.basis,
  /** В ответе — любой записи: причина смены руководителя бывает в строках. */
  previousBasis: LeaderChangedVo.entries.previousBasis,
};

/**
 * Тексты, какими их принимают действия, — с пределом длины. В хранении и
 * ответах предела нет.
 */
export const PolisInputFields = {
  name: TextLimits.line(PolisFields.name),
  description: TextLimits.block(PolisFields.description),
  voicePath: TextLimits.block(PolisFields.voicePath),
  basis: TextLimits.line(PolisFields.basis),
  leaderBasis: TextLimits.block(LeaderChangedVo.entries.basis),
};

/** Вид записи истории — для контракта чтения. */
export const PolisRecordKind = F.picklist(
  [
    'registered',
    'described',
    'voicePath',
    'renamed',
    'accepted',
    'voiceGranted',
    'voiceRevoked',
    'excluded',
    'left',
    'organizerAdded',
    'organizerRemoved',
    'leaderChanged',
  ],
  'Вид записи',
);
