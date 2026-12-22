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
      'Имя уже у другой компании; регистр и лишние пробелы не в счёт.',
    payload: v.object({ name: PolisFields.name }),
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
