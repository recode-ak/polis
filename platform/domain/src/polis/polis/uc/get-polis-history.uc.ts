import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisFields, PolisRecordKind, PolisState } from '../polis.state';

/** Открыто всем, и гостю: историю видят все и всегда. */
const GET_POLIS_HISTORY = {
  name: 'getPolisHistory',
  label: 'История компании',
  description:
    'Записи компании по порядку: что, когда, о ком, кто записал и какими словами; у исправленного основания — и прежние слова. Назван человек — только записи о нём, смена руководителя — и о новом, и о прежнем. Исправляет основание только автор записи. Выход и исключение снимают и голос, и место среди организаторов. Первый организатор — кто зарегистрировал, отдельной записи об этом нет.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: v.optional(PolisFields.personId),
  }),
  output: v.object({
    records: v.pipe(
      v.array(
        v.object({
          no: F.int('Номер записи'),
          kind: PolisRecordKind,
          at: F.timestamp('записи'),
          by: PersonVo,
          person: v.pipe(
            v.optional(PersonVo),
            v.description(
              'О ком запись, у смены руководителя — новый; нет — о самой компании',
            ),
          ),
          previousLeader: v.pipe(
            v.optional(PersonVo),
            v.description(
              'Кто руководил до смены; есть только у смены руководителя',
            ),
          ),
          voice: v.optional(
            F.boolean('Принят сразу с голосом; есть только у приёма'),
          ),
          text: v.optional(
            F.string(
              'Что ввёл автор: имя компании, её описание, путь к голосу или основание — у смены руководителя оно бывает в несколько строк; нет — вышел, не назвав причины',
            ),
          ),
          previous: PolisFields.previousBasis,
        }),
      ),
      v.description('Записи по порядку'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetPolisHistoryUcDef = UseCaseDef.define({
  ...GET_POLIS_HISTORY,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetPolisHistoryUcDef =
  UseCaseDef.define(GET_POLIS_HISTORY);
