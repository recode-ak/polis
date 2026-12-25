import { TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Поля, которые человек вводит и читает, — для событий и операций. */
export const PolisFields = {
  name: TextFields.line('Имя компании'),
  description: TextFields.block('Описание компании'),
  voicePath: TextFields.block('Как в компании получают голос'),
  personId: F.uuid('человека, о котором запись'),
  voice: F.boolean('Принят сразу с голосом'),
  recordNo: F.int('Номер записи в истории компании'),
  basis: TextFields.line('Основание'),
  /** Пояснение в несколько строк, документы — ссылками в нём. */
  leaderBasis: TextFields.block('Причина смены руководителя'),
};

/** Действующий текст компании и с какого дня он действует. */
const edition = <S extends v.GenericSchema<string>>(text: S) =>
  v.strictObject({ text, since: F.timestamp('начала действия') });

/** Член компании: день последнего вступления, голос и место в группе. */
const PolisMemberVo = v.strictObject({
  personId: F.uuid('члена компании'),
  since: F.timestamp('вступления'),
  voiceSince: v.pipe(
    v.optional(F.timestamp('получения голоса')),
    v.description('С какого дня голос; нет — голоса нет'),
  ),
  organizerSince: v.pipe(
    v.optional(F.timestamp('вступления в организаторы')),
    v.description('С какого дня организатор; нет — не организатор'),
  ),
});

/**
 * Entity компании — единственное место структуры состояния. Здесь — только
 * «как сейчас»: что было, хранят события. День регистрации — `createdAt`.
 * Схема строгая: поле другой версии — отказ, а не тихое стирание.
 */
export const PolisState = v.strictObject({
  ...BaseEntityFields,
  name: PolisFields.name,
  formerNames: v.pipe(
    v.array(PolisFields.name),
    v.description(
      'Прежние имена, от старого к новому: другая компания их не возьмёт',
    ),
  ),
  description: v.pipe(
    v.optional(edition(PolisFields.description)),
    v.description('Описание компании; нет — не записано'),
  ),
  voicePath: v.pipe(
    v.optional(edition(PolisFields.voicePath)),
    v.description('Как здесь получают голос; нет — не записано'),
  ),
  leaderId: F.uuid('руководителя'),
  members: v.pipe(
    v.array(PolisMemberVo),
    v.description('Члены в порядке вступления, руководитель среди них'),
  ),
  lastRecord: F.int('Номер последней записи в истории'),
});

export type PolisState = v.InferOutput<typeof PolisState>;

/**
 * Тексты, какими их принимают действия, — с пределом длины. В хранении и
 * ответах предела нет.
 */
export const PolisInputFields = {
  name: TextLimits.line(PolisFields.name),
  description: TextLimits.block(PolisFields.description),
  voicePath: TextLimits.block(PolisFields.voicePath),
  basis: TextLimits.line(PolisFields.basis),
  leaderBasis: TextLimits.block(PolisFields.leaderBasis),
};
