import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPeopleUcDef } from '../../../users/contract';
import { PersonVo } from '../../shared/person';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisRecordKind, PolisState } from '../polis.state';

/** Открыто всем, и гостю: историю видят все и всегда. */
export const GetPolisHistoryUcDef = UseCaseDef.define({
  name: 'getPolisHistory',
  label: 'История компании',
  description:
    'Записи компании по порядку: что, когда, кто записал и какими словами.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  calls: [GetPeopleUcDef],
  input: v.strictObject({ polisId: PolisState.entries.uuid }),
  output: v.object({
    records: v.pipe(
      v.array(
        v.object({
          no: F.int('Номер записи'),
          kind: PolisRecordKind,
          at: F.timestamp('записи'),
          by: PersonVo,
          text: F.string('Что ввёл автор: имя компании или путь к голосу'),
        }),
      ),
      v.description('Записи по порядку'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
});
