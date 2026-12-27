import { beforeEach, describe, expect, it } from 'bun:test';
import { type PolisAr, PolisEvents } from '@polis/domain/polis';
import { SystemCaller, UserCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import { ClosePolisUc } from './close-polis.uc';
import {
  as,
  LEADER,
  MARAT,
  POLIS,
  PolisUcStand,
  T1,
  VERA,
} from './polis-uc.fixture';

// Кто кем переходит — в тесте домена; здесь — кто вправе, что пишется и в
// каком порядке, что остаётся после отказа и сбоя.

const TEAM = testUuid('команда');
const basis = 'Проект «Заказ» выполнен';
/** Закрывает: ни в команде, ни в компании не состоит. */
const GULNARA = testUuid('gulnara');

let stand: PolisUcStand;
let uc: ClosePolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new ClosePolisUc(stand.deps, stand.module);
});

/** Команда Нурболата внутри u7-dev: Вера — с голосом, Марат — без. */
const seedTeam = (): PolisAr => {
  stand.seed();
  const team = stand.seedInside('команда', 'project');
  for (const [personId, voice] of [
    [VERA, true],
    [MARAT, false],
  ] as const) {
    expectOk(team.accept({ personId, voice, basis: 'код' }, LEADER, T1));
  }
  stand.repo.seed(team.snapshot());
  return team;
};

/** Как зовут «Проекты»: системой от имени человека. */
const byProjects = new SystemCaller(
  { kind: 'useCase', module: 'projects', name: 'completeProject' },
  new UserCaller({ uuid: GULNARA }),
);
const close = (polisId = TEAM) =>
  uc.handle({ polisId, basis }, byProjects, TEST_TRACE);

describe('ClosePolisUc', () => {
  it('пишет родителя, потом свой полис; автор — человек, хоть и посторонний обоим', async () => {
    seedTeam();

    expect(expectOk(await close())).toEqual({
      moved: [
        { personId: VERA, voice: true },
        { personId: MARAT, voice: false },
      ],
    });

    expect(stand.repo.saved.map(({ uuid }) => uuid)).toEqual([POLIS, TEAM]);
    const said = { at: T1, by: GULNARA, basis };
    const from = { polisId: TEAM, name: 'команда' };
    expect(stand.ctx.published).toMatchObject([
      {
        ...{ name: 'polis.polis.moved', aggregateId: POLIS },
        payload: { ...said, personId: VERA, voice: true, from },
      },
      {
        ...{ name: 'polis.polis.moved', aggregateId: POLIS },
        payload: { ...said, personId: MARAT, voice: false, from },
      },
      {
        ...{ name: 'polis.polis.closed', aggregateId: TEAM },
        payload: said,
      },
    ]);
  });

  it('уже закрыт — успех без записи', async () => {
    seedTeam();
    expectOk(await close());
    const before = stand.repo.saved.length;

    expect(expectOk(await close())).toEqual({ moved: [] });

    expect(stand.repo.saved).toHaveLength(before);
    expect(stand.ctx.published).toHaveLength(3);
  });

  it('полиса нет — POLIS_NOT_FOUND, записи нет', async () => {
    const res = await close();
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({
      polisId: TEAM,
    });
    stand.expectNothingWritten();
  });

  it('сбой на родителе — не записан никто; на своём полисе — повтор переходов не удваивает', async () => {
    seedTeam();
    stand.repo.failOn(POLIS);
    await expect(close()).resolves.toMatchObject({ ok: false });
    stand.expectNothingWritten();

    const [first, second] = [new PolisUcStand(), new PolisUcStand()];
    for (const id of [POLIS, TEAM]) {
      first.repo.seed(stand.repo.restoredOrThrow(id).snapshot());
    }
    first.repo.failOn(TEAM);
    uc = new ClosePolisUc(first.deps, first.module);
    expectErr(await close(), 'SERVER_INTERNAL');
    const moved = PolisEvents.moved.name;
    expect(first.ctx.published.map(({ name }) => name)).toEqual([moved, moved]);
    expect(first.repo.restoredOrThrow(TEAM).isClosed).toBe(false);

    for (const id of [POLIS, TEAM]) {
      second.repo.seed(first.repo.restoredOrThrow(id).snapshot());
    }
    uc = new ClosePolisUc(second.deps, second.module);
    expect(expectOk(await close())).toEqual({ moved: [] });
    expect(second.ctx.published).toMatchObject([
      { name: PolisEvents.closed.name },
    ]);
    expect(second.repo.restoredOrThrow(TEAM).isClosed).toBe(true);
  });

  it('человек сам не закрывает, и организатор: зовут только «Проекты»', async () => {
    seedTeam();
    const res = await createPolisModule(stand.deps).dispatch(
      { uc: 'closePolis', input: { polisId: TEAM, basis } } as never,
      as(LEADER),
      TEST_TRACE,
    );
    expectErr(res, 'UNAUTHORIZED');
    stand.expectNothingWritten();
  });
});
