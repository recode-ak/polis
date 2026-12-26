import { AggregateDef } from 'dmg-core';
import { AppState } from './app.state';

/**
 * Только объявление: операции нужен агрегат, а список приложений — перечень в
 * коде, `APPS` из `@polis/kernel`. Ни класса, ни хранилища у него нет.
 */
export const AppArDef = AggregateDef.define({
  name: 'app',
  label: 'Приложение',
  description:
    'Программа, через которую люди работают с polis, и сам polis: имя и подпись. Список меняется с выпуском polis, а не операциями.',
  state: AppState,
  events: {},
  errors: {},
});
