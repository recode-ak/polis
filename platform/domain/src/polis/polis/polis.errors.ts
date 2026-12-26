import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { PolisFields } from './polis.state';

export const PolisErrors = ErrorDef.define('POLIS', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Полиса нет',
    description:
      'Полиса с таким идентификатором нет; по имени находится только компания, что стоит сама.',
    payload: v.object({
      polisId: v.optional(F.uuid('компании')),
      name: v.optional(PolisFields.name),
    }),
  },
  ID_TAKEN: {
    kind: 'conflict',
    label: 'Id занят',
    description:
      'По этому id уже есть полис — своё заведение прошло раньше — или проект: тогда нужен другой id. Что там, скажет getPolis. Нового полиса и записи не появилось.',
    payload: v.object({ polisId: F.uuid('полиса') }),
  },
  NAME_TAKEN: {
    kind: 'conflict',
    label: 'Имя занято',
    description:
      'Имя стоит у другого полиса внутри того же родителя или стояло раньше: оставленное имя остаётся за ним. Компании, что стоят сами, сверяются между собой. Регистр и лишние пробелы не в счёт.',
    payload: v.object({ name: PolisFields.name }),
  },
  PLACE_FORBIDDEN: {
    kind: 'conflict',
    label: 'Здесь такой полис не заводится',
    description:
      'Компания и подразделение внутри проекта или подразделения не заводятся: подразделение стоит внутри компании, компания — сама или внутри другой компании.',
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
      'Исправлять нечего: основание есть у заведения (у прежних записей его нет), приёма, голоса, исключения, организаторов, смены руководителя и хозяина, у выхода — если причина названа.',
  },
  BASIS_SAME: {
    kind: 'conflict',
    label: 'Основание уже такое',
    description: 'Новый текст буква в букву совпадает с нынешним.',
  },
  PERSON_UNKNOWN: {
    kind: 'not_found',
    label: 'Человек не найден',
    description: 'Сервис людей не знает такого человека.',
    payload: v.object({
      personIds: v.pipe(
        v.array(F.uuid('человека')),
        v.description('Кого сервис людей не знает'),
      ),
    }),
  },
  VOICE_PATH_SAME: {
    kind: 'conflict',
    label: 'Путь к голосу уже такой',
    description: 'Новый текст буква в букву совпадает с действующим.',
  },
  OWNER_APP_SAME: {
    kind: 'conflict',
    label: 'Хозяин уже этот',
    description: 'Полис и так ведёт это приложение.',
  },
  ALREADY_MEMBER: {
    kind: 'conflict',
    label: 'Уже член компании',
    description: 'Человек уже член компании: принять его ещё раз нельзя.',
  },
  NOT_MEMBER: {
    kind: 'conflict',
    label: 'Не член компании',
    description:
      'Человек сейчас не член компании, а это действие — только о её членах.',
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
  ORGANIZER_ALREADY: {
    kind: 'conflict',
    label: 'Уже организатор',
    description:
      'Человек уже в группе организаторов; руководитель в ней всегда.',
  },
  ORGANIZER_NEEDS_VOICE: {
    kind: 'conflict',
    label: 'Организатору нужен голос',
    description:
      'Организатор — всегда член с голосом. Чтобы взять человека в организаторы, сначала дай ему голос; чтобы снять голос у организатора, сначала выведи его из организаторов.',
  },
  ORGANIZER_ABSENT: {
    kind: 'conflict',
    label: 'Не организатор',
    description:
      'Человека нет в группе организаторов. Чтобы поставить его руководителем, сначала возьми его в организаторы.',
  },
  LEADER_SAME: {
    kind: 'conflict',
    label: 'Уже руководитель',
    description: 'Этот человек и так руководит компанией.',
  },
  LEADER_PROTECTED: {
    kind: 'conflict',
    label:
      'Руководителя нельзя исключить, лишить голоса или вывести из организаторов',
    description:
      'Руководитель — всегда организатор, а организатор — член с голосом. Сначала передай руководство другому организатору.',
  },
  LEADER_CANNOT_LEAVE: {
    kind: 'conflict',
    label: 'Руководитель не может выйти',
    description:
      'Компания без руководителя не остаётся. Сначала передай руководство другому организатору.',
  },
});
