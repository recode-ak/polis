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
});
