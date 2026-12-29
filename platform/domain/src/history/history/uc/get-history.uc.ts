import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { HistoryArDef } from '../history.ar';
import { HistoryErrors } from '../history.errors';
import { HistoryFilterFields } from '../history.state';
import { HistoryAnswer } from '../history-answer';

/** Открыто всем, и гостю: историю видят все и всегда. */
const GET_HISTORY = {
  name: 'getHistory',
  label: 'История',
  description:
    'Записи компании, проекта или задачи по id, по порядку: что, когда, кто записал и какими словами; у перемены — и что было до неё. Чья это история, говорит object: по нему ясно, какие бывают записи. Слова показаны нынешние, прежние — рядом; исправляет их только автор. Назван человек — только записи о нём; исправление слов человека не называет, его видно в самой записи. Назван миг — только записи с него: «что изменилось с прошлого раза»; когда начался день, знает клиент. У компании выход и исключение снимают и голос, и место среди организаторов, а первый организатор — кто зарегистрировал: отдельных записей об этом нет. У перемещённой цели current — где она теперь: в «Текущих» или в «Делах». У проекта записи о прежних стадиях читаются, новых не будет: стадия названа номером, имя — в записи о том, что её добавили; срок стадии без причины — его назвали впервые. У задачи автор записи о закрытии — тот, кто закрыл: исполнитель, человек из списка, автор задачи или организатор; отказ с waits её не закрыл: она ждёт остальных; стала целью — became с id цели, а у самой цели первая запись называет задачу; слова у задачи пока не исправить. Задачу приложения открывает, меняет и закрывает оно само, appOpened, appChanged и appClosed: автор — app, а её вид — taskKind.',
  type: 'query',
  aggregate: HistoryArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput(HistoryFilterFields),
  output: HistoryAnswer,
  errors: [HistoryErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetHistoryUcDef = UseCaseDef.define({
  ...GET_HISTORY,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetHistoryUcDef = UseCaseDef.define(GET_HISTORY);
