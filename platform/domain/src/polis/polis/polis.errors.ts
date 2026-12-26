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
  PARENT_ABSENT: {
    kind: 'conflict',
    label: 'Полис стоит сам',
    description:
      'Над этим полисом никого нет, и войти в него неоткуда: членом принимает и в организаторы берёт его организатор. Кто это, скажет getPolis.',
  },
  CLOSED: {
    kind: 'conflict',
    label: 'Полис закрыт',
    description:
      'Полис закрыт вместе со своим проектом, и открыть его нельзя: новое дело — новый полис. У закрытого можно назвать итог участника, сменить приложение-хозяина, исправить основание своей записи, выйти самому и войти организатором родителя. Заводят или передают — закрыт тот полис, куда: назови другой. Когда и почему закрыт, скажет getPolis; прошёл ли до закрытия прошлый такой же запрос — тоже он или история.',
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
      'Исправлять нечего: основание есть у заведения (у прежних записей его нет), приёма, голоса, исключения, организаторов, входа из родителя, смены руководителя и хозяина, прекращённого участия, закрытия полиса и перехода из него; у выхода, добавления и ухода участника, итога — если причина названа.',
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
  OWNER_APP_OTHER: {
    kind: 'conflict',
    label: 'Полис ведёт другое приложение',
    description:
      'Менять полис и его дела может только приложение `ownerApp`: сделай это в нём. Это оно и есть — пусть назовёт себя этим именем в `app` источника. Сейчас ничего не записано; прошла ли прошлая попытка, скажет история.',
    payload: v.object({ ownerApp: PolisFields.ownerApp }),
  },
  BASIS_REQUIRED: {
    kind: 'conflict',
    label: 'Нужна причина',
    description:
      'Приложение действует само, без человека: пусть назовёт причину в `basis` и повторит. Ничего не записано.',
  },
  ALREADY_MEMBER: {
    kind: 'conflict',
    label: 'Уже член компании',
    description:
      'Человек уже член компании: принять его ещё раз нельзя, участником он быть не может.',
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
      'Человек уже в группе организаторов; руководитель в ней всегда. Новой записи не появилось; прошёл ли прошлый такой же запрос и с какими словами, скажет история.',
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
      'Этот человек руководит компанией, а без руководителя она не остаётся. Передай руководство другому организатору и выходи. Другого организатора нет — сначала возьми в организаторы члена с голосом. Полис закрыт — руководство не передать, и руководитель в нём остаётся: дел это ему не прибавляет.',
  },
  ENROLLMENT_OPEN: {
    kind: 'conflict',
    label: 'Набор уже открыт',
    description: 'Набор и так открыт: в участники вступают сами.',
  },
  ENROLLMENT_CLOSED: {
    kind: 'conflict',
    label: 'Набор закрыт',
    description:
      'Набор закрыт: самому не вступить, добавить человека может организатор. Закрывать нечего.',
  },
  PERIOD_ID_TAKEN: {
    kind: 'conflict',
    label: 'Id периода занят',
    description:
      'В этом полисе период с таким id уже есть, открытый или законченный: прошлый запрос прошёл — или id чужой, тогда нужен другой. Чей он, скажет getParticipants. Новой записи не появилось.',
    payload: v.object({ periodId: PolisFields.periodId }),
  },
  ALREADY_PARTICIPANT: {
    kind: 'conflict',
    label: 'Уже участник',
    description: 'Человек сейчас участник этого полиса.',
  },
  NOT_PARTICIPANT: {
    kind: 'conflict',
    label: 'Не участник',
    description:
      'Человек сейчас не участник этого полиса: заканчивать нечего. На итог так отвечают о том, кто участником и не был.',
  },
  PERIOD_ENDED: {
    kind: 'conflict',
    label: 'Этот период уже закончен',
    description:
      'Названный период закончен раньше, второй записи нет. Вернулся человек — его новый период не тронут.',
    payload: v.object({ periodId: PolisFields.periodId }),
  },
  PERIOD_NOT_FOUND: {
    kind: 'not_found',
    label: 'Периода нет',
    description:
      'У этого человека в этом полисе нет периода с таким id. Какие есть, скажет getParticipants.',
    payload: v.object({ periodId: PolisFields.periodId }),
  },
  OUTCOME_SAME: {
    kind: 'conflict',
    label: 'Итог уже такой',
    description: 'Новый итог буква в букву совпадает с нынешним.',
  },
});
