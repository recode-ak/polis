import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller, type Identified } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  as,
  fromApp,
  LEADER,
  POLIS,
  T1,
} from '../../project/uc/project-uc.fixture';
import {
  ALONE,
  AppTaskUcStand,
  BEHIND,
  DEV,
  KIND,
  request,
  SCHOOL,
} from './app-task-uc.fixture';
import { CloseAppTaskUc } from './close-app-task.uc';

const { key } = request;

let stand: AppTaskUcStand;
let uc: CloseAppTaskUc;
beforeEach(() => {
  stand = new AppTaskUcStand();
  uc = new CloseAppTaskUc(stand.deps, stand.module);
  stand.seedApp();
});

const close = (
  more: object = {},
  app: string | undefined = SCHOOL,
  caller: Caller<Identified> = ALONE,
) =>
  uc.handle(
    { kind: KIND, key, outcome: 'done', ...more },
    caller,
    fromApp(app),
  );

describe('CloseAppTaskUc', () => {
  it.each(['done', 'declined', 'expired', 'cancelled'])(
    '%s: закрыта, автор — приложение; повтор — false без записи',
    async (outcome) => {
      expect(expectOk(await close({ outcome }))).toEqual({ closed: true });
      expect(stand.stored()).toEqual({ state: outcome, version: 1 });
      expect(stand.ctx.published).toMatchObject([
        {
          name: 'projects.task.appClosed',
          payload: { no: 2, at: T1, app: SCHOOL, outcome },
        },
      ]);

      expect(expectOk(await close({ outcome }))).toEqual({ closed: false });
      expect(stand.tasks.saved).toHaveLength(1);
    },
  );

  it('хозяин сменился, полис закрыт, за вызовом человек — всё равно закрывает', async () => {
    stand.owners = { [POLIS]: DEV };
    stand.shut.add(POLIS);
    expect(expectOk(await close({}, SCHOOL, BEHIND))).toEqual({ closed: true });
  });

  it('другое приложение, вид или ключ — такой открытой нет, задача цела', async () => {
    stand.owners = { [POLIS]: DEV };
    for (const [more, app] of [
      [{}, DEV],
      [{}, 'cli'],
      [{ kind: 'returnRequest' }, SCHOOL],
      [{ key: 'group-2' }, SCHOOL],
    ] as const) {
      expect(expectOk(await close(more, app))).toEqual({ closed: false });
    }
    stand.expectNothingWritten();
  });

  it('приложение себя не назвало — ACCESS_DENIED; человек, гость — UNAUTHORIZED', async () => {
    const input = { kind: KIND, key, outcome: 'done' } as const;
    const res = await uc.handle(input, ALONE, fromApp());
    expect(expectErr(res, 'ACCESS_DENIED').payload.rule).toBe('ownerAlone');
    for (const by of [as(LEADER), new GuestCaller<Identified>()]) {
      expectErr(await close({}, SCHOOL, by), 'UNAUTHORIZED');
    }
    stand.expectNothingWritten();
  });

  it('исход незнаком — INPUT_VALIDATION', async () => {
    expectErr(await close({ outcome: 'became' }), 'INPUT_VALIDATION');
  });
});
