import { describe, expect, it } from 'bun:test';
import { PolisModuleDef, RegisterPolisUcDef } from '@polis/domain/polis';
import { expectErr, expectOk, TEST_TRACE, useTempDir } from 'dmg-core/testing';
import { PolisJsonRepo } from './infra/polis.json-repo';
import { as, LEADER, PolisUcStand } from './polis/uc/polis-uc.fixture';
import { createPolisModule } from './polis.module';

// Smoke модуля: собран на настоящем репозитории и пишет на диск. Сценарии
// операций — в их тестах; здесь — отказ входа, общий для всех.

/** Команда, которую типы не пропустили бы: имя и вход — любые. */
type RegisterCommand = ReturnType<typeof RegisterPolisUcDef.command>;

const dir = useTempDir('polis-module-');

describe('createPolisModule', () => {
  it('dispatch: команда пишет компанию на диск', async () => {
    const file = dir().file('polis.polis.json');
    const module = createPolisModule({
      ...new PolisUcStand().deps,
      polisRepo: new PolisJsonRepo(file),
    });

    const res = await module.dispatch(
      RegisterPolisUcDef.command({ name: 'u7-dev' }),
      as(LEADER),
      TEST_TRACE,
    );

    const { polisId } = expectOk(res);
    const stored = await new PolisJsonRepo(file).findById(polisId);
    expect(stored?.details().name).toBe('u7-dev');
  });

  // У `getPolis` вход — одно из двух, и отказ свой: он в её тесте.
  const names = PolisModuleDef.useCases
    .map(({ name }) => name)
    .filter((name) => name !== 'getPolis');

  it.each(names)(
    '%s: лишнее поле и не объект — отказ по-русски',
    async (uc) => {
      const module = createPolisModule(new PolisUcStand().deps);
      const issuesOf = async (input: unknown) => {
        const command = { uc, input } as RegisterCommand;
        const res = await module.dispatch(command, as(LEADER), TEST_TRACE);
        return expectErr(res, 'INPUT_VALIDATION').payload.issues;
      };

      expect(await issuesOf({ extra: 1 })).toContainEqual({
        path: 'extra',
        message:
          'Такого поля нет: какие есть, сказано в описании операции; день и автора записи ставит система',
      });
      expect(await issuesOf('u7-dev')).toEqual([
        { path: '', message: 'Нужен объект с полями действия' },
      ]);
    },
  );
});
