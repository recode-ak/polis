import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { PolisFields } from './polis.state';

export const PolisErrors = ErrorDef.define('POLIS', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Компании нет',
    description: 'Компании с таким идентификатором или именем нет.',
    payload: v.object({
      polisId: v.optional(F.uuid('компании')),
      name: v.optional(PolisFields.name),
    }),
  },
  NAME_TAKEN: {
    kind: 'conflict',
    label: 'Имя занято',
    description:
      'Имя стоит у другой компании или стояло раньше: оставленное имя остаётся за ней. Регистр и лишние пробелы не в счёт.',
    payload: v.object({ name: PolisFields.name }),
  },
  NAME_SAME: {
    kind: 'conflict',
    label: 'Имя уже такое',
    description: 'Новое имя буква в букву совпадает с нынешним.',
  },
  DESCRIPTION_SAME: {
    kind: 'conflict',
    label: 'Описание уже такое',
    description: 'Новое описание буква в букву совпадает с нынешним.',
  },
  RECORD_NOT_FOUND: {
    kind: 'not_found',
    label: 'Записи нет',
    description: 'В истории компании нет записи с таким номером.',
    payload: v.object({ record: PolisFields.recordNo }),
  },
  BASIS_ABSENT: {
    kind: 'conflict',
    label: 'У этой записи нет основания',
    description:
      'Исправлять нечего: основание есть у приёма, голоса и исключения, у выхода — если причина названа.',
  },
  BASIS_SAME: {
    kind: 'conflict',
    label: 'Основание уже такое',
    description: 'Новый текст буква в букву совпадает с нынешним.',
  },
  PERSON_UNKNOWN: {
    kind: 'not_found',
    label: 'Человек не найден',
    description: 'Справочник людей не знает такого человека.',
    payload: v.object({
      personIds: v.pipe(
        v.array(F.uuid('человека')),
        v.description('Кого справочник не знает'),
      ),
    }),
  },
  VOICE_PATH_SAME: {
    kind: 'conflict',
    label: 'Путь к голосу уже такой',
    description: 'Новый текст буква в букву совпадает с действующим.',
  },
  ALREADY_MEMBER: {
    kind: 'conflict',
    label: 'Уже член компании',
    description: 'Человек уже член компании: принять его ещё раз нельзя.',
  },
  NOT_MEMBER: {
    kind: 'conflict',
    label: 'Не член компании',
    description: 'Человек сейчас не член компании: действие его не касается.',
  },
  VOICE_ALREADY: {
    kind: 'conflict',
    label: 'Голос уже есть',
    description: 'У этого члена компании голос уже есть.',
  },
  VOICE_ABSENT: {
    kind: 'conflict',
    label: 'Голоса и так нет',
    description: 'У этого члена компании голоса нет: снимать нечего.',
  },
  LEADER_PROTECTED: {
    kind: 'conflict',
    label: 'Руководителя нельзя исключить или лишить голоса',
    description:
      'Руководитель — всегда член с голосом, а сменить его пока нельзя.',
  },
  LEADER_CANNOT_LEAVE: {
    kind: 'conflict',
    label: 'Руководитель не может выйти',
    description:
      'Компания без руководителя не остаётся, а сменить его пока нельзя.',
  },
});
