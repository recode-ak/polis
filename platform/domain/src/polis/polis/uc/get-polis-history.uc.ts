import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPeopleUcDef } from '../../../users/contract';
import { PersonVo } from '../../shared/person';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisFields, PolisRecordKind, PolisState } from '../polis.state';

/** Открыто всем, и гостю: историю видят все и всегда. */
export const GetPolisHistoryUcDef = UseCaseDef.define({
  name: 'getPolisHistory',
  label: 'История компании',
  description:
    'Записи компании по порядку: что, когда, о ком, кто записал и какими словами; у исправленного основания — и прежние слова. Назван человек — только записи о нём. Исправляет основание только автор записи. Выход и исключение снимают и голос.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  calls: [GetPeopleUcDef],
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
            v.description('О ком запись; нет — о самой компании'),
          ),
          voice: v.optional(
            F.boolean('Принят сразу с голосом; есть только у приёма'),
          ),
          text: v.optional(
            F.string(
              'Что ввёл автор: имя компании, её описание, путь к голосу или основание; нет — вышел, не назвав причины',
            ),
          ),
          previous: PolisFields.previousBasis,
        }),
      ),
      v.description('Записи по порядку'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
});
