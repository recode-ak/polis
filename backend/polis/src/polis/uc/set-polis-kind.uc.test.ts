import { beforeEach, describe, expect, it } from 'bun:test';
import { PolisClosing } from '@polis/domain/polis';
import { SystemCaller, UserCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import { as, LEADER, POLIS, PolisUcStand, T1 } from './polis-uc.fixture';
import { SetPolisKindUc } from './set-polis-kind.uc';

// Кто кем становится — в тесте домена; здесь — кто зовёт, что пишется и что
// отвечает повтор.

const TEAM = testUuid('команда');
const basis = 'Школа работает дальше, без срока';
/** Переводит: ни в команде, ни в компании не состоит. */
const GULNARA = testUuid('gulnara');

let stand: PolisUcStand;
let uc: SetPolisKindUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new SetPolisKindUc(stand.deps, stand.module);
  stand.seed();
});

const byProjects = new SystemCaller(
  { kind: 'useCase', module: 'projects', name: 'changePolisKind' },
  new UserCaller({ uuid: GULNARA }),
);
const set = (kind: 'department' | 'company', polisId = TEAM) =>
  uc.handle({ polisId, kind, basis }, byProjects, TEST_TRACE);

describe('SetPolisKindUc', () => {
  it('пишет один полис; автор — человек, хоть и посторонний', async () => {
    stand.seedInside('команда', 'project');

    expect(expectOk(await set('department'))).toEqual({ changed: true });

    expect(stand.repo.saved.map(({ uuid }) => uuid)).toEqual([TEAM]);
    expect(stand.repo.restoredOrThrow(TEAM).kind).toBe('department');
    expect(stand.ctx.published).toMatchObject([
      {
        ...{ name: 'polis.polis.kindChanged', aggregateId: TEAM },
        payload: {
          ...{ at: T1, by: GULNARA, basis, polisKind: 'department' },
          was: { polisKind: 'project' },
        },
      },
    ]);
  });

  it('вид уже такой — успех без записи', async () => {
    stand.seedInside('команда', 'department');
    expect(expectOk(await set('department'))).toEqual({ changed: false });
    stand.expectNothingWritten();
  });

  it('полиса нет, и стоит сам — POLIS_NOT_FOUND', async () => {
    for (const id of [TEAM, POLIS]) {
      const res = await set('company', id);
      expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({
        polisId: id,
      });
    }
    stand.expectNothingWritten();
  });

  it('место, вид и закрытый — отказ, ничего не записано', async () => {
    const outer = stand.seedInside('заказ', 'project');
    const parent = { polisId: outer.uuid, name: 'заказ' };
    stand.seedInside('команда', 'project', parent);
    expectErr(await set('department'), 'POLIS_PLACE_FORBIDDEN');

    stand.seedInside('команда', 'company');
    expectErr(await set('department'), 'POLIS_KIND_FINAL');

    const closed = stand.seedInside('команда', 'project');
    const root = stand.repo.restoredOrThrow(POLIS);
    expectOk(new PolisClosing(closed, root).run('Сдан', LEADER, T1));
    stand.repo.seed(closed.snapshot());
    expectErr(await set('department'), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('человек сам не зовёт, и организатор: только «Проекты»', async () => {
    stand.seedInside('команда', 'project');
    const input = { polisId: TEAM, kind: 'department', basis };
    const res = await createPolisModule(stand.deps).dispatch(
      { uc: 'setPolisKind', input } as never,
      as(LEADER),
      TEST_TRACE,
    );
    expectErr(res, 'UNAUTHORIZED');
    stand.expectNothingWritten();
  });
});
