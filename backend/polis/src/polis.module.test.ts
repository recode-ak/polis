import { describe, expect, it } from 'bun:test';
import { RegisterPolisUcDef } from '@polis/domain/polis';
import { expectOk, TEST_TRACE, useTempDir } from 'dmg-core/testing';
import { PolisJsonRepo } from './infra/polis.json-repo';
import { as, LEADER, PolisUcStand } from './polis/uc/polis-uc.fixture';
import { createPolisModule } from './polis.module';

// Smoke модуля: собран на настоящем репозитории и пишет на диск. Сценарии
// операций — в их тестах.

const dir = useTempDir('polis-module-');

describe('createPolisModule', () => {
  it('dispatch: команда пишет компанию на диск', async () => {
    const file = dir().file('polis.polis.json');
    const module = createPolisModule({
      ...new PolisUcStand().deps,
      polisRepo: new PolisJsonRepo(file),
    });

    const res = await module.dispatch(
      RegisterPolisUcDef.command({
        name: 'u7-dev',
        leaderId: LEADER,
        basis: 'так решили',
      }),
      as(LEADER),
      TEST_TRACE,
    );

    const { polisId } = expectOk(res);
    const stored = await new PolisJsonRepo(file).findById(polisId);
    expect(stored?.details().name).toBe('u7-dev');
  });
});
