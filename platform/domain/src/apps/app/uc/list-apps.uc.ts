import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { AppArDef } from '../app.ar';
import { AppFields } from '../app.state';

/** Открыто всем, и гостю: приложения друг для друга не тайна. */
export const ListAppsUcDef = UseCaseDef.define({
  name: 'listApps',
  label: 'Список приложений',
  description:
    'Какие приложения знает polis: имя и как звать людям, порядок всегда один. Именем из списка называют приложение-хозяина полиса.',
  type: 'query',
  aggregate: AppArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({}),
  output: v.object({
    apps: v.pipe(
      v.array(v.object(AppFields)),
      v.description('Приложения; новые выходят с версией polis'),
    ),
  }),
  errors: [],
  emits: [],
  visible: true,
});
