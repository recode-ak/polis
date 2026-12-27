import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import { TransferProjectUcDef } from '@polis/domain/projects';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ChangeProjectUc } from './change-project.uc';
import {
  ALIEN,
  as,
  GULNARA,
  LEADER,
  MARAT,
  noText,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  polisAnswer,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';
import { TransferProjectUc } from './transfer-project.uc';

const GIS = testUuid('gis-expert');
/** Организатор только нового полиса. */
const SAULE = testUuid('saule');

let stand: ProjectUcStand;
let uc: TransferProjectUc;

/** Полисы стенда: u7-dev ведут Нурболат и Марат, gis-expert — Марат и Сауле. */
const polises = (gisMembers: readonly string[] = [MARAT, SAULE, VERA]) => {
  const u7 = { polisId: POLIS, name: 'u7-dev' };
  const gis = { polisId: GIS, name: 'gis-expert' };
  const own = [LEADER, MARAT, VERA, OLEG];
  stand.polis.answer(GetPolisUcDef, (input) => {
    const polisId = 'polisId' in input ? input.polisId : undefined;
    if (polisId === POLIS) return polisAnswer(u7, own, [LEADER, MARAT]);
    if (polisId === GIS) return polisAnswer(gis, gisMembers, [MARAT, SAULE]);
    return PolisErrors.NOT_FOUND.err({ polisId });
  });
};

beforeEach(() => {
  stand = new ProjectUcStand();
  polises();
  uc = new TransferProjectUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  polisId: GIS,
  reason: 'Делает его\nуже gis-expert',
};

const transfer = (by = MARAT, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

/** Отказ: записи нет, проект на месте. */
const expectStayed = () => {
  stand.expectNothingWritten();
  expect(stand.repo.restoredOrThrow(PROJECT).polisId).toBe(POLIS);
};

describe('TransferProjectUc', () => {
  it('организатор обоих передал: проект в новом полисе; причина, автор, день, откуда и куда', async () => {
    stand.seed();

    expect(expectOk(await transfer())).toEqual({});

    expect(stand.repo.restoredOrThrow(PROJECT).polisId).toBe(GIS);
    expect(stand.recorded()).toEqual([
      expect.objectContaining({
        ...{ kind: 'changed', at: T1, by: MARAT, reason: VALID.reason },
        polis: { polisId: GIS, name: 'gis-expert' },
        was: { polis: { polisId: POLIS, name: 'u7-dev' } },
      }),
    ]);
  });

  it.each([
    ['организатор только прежнего', LEADER],
    ['организатор только нового', SAULE],
    ['руководитель проекта, член обоих', VERA],
    ['посторонний', ALIEN],
  ])('%s — отказ говорит, кто может', async (_, by) => {
    stand.seed();
    const { payload } = expectErr(await transfer(by), 'ACCESS_DENIED');
    expect(payload).toEqual({
      rule: 'canTransfer',
      denyMessage:
        'Передать цель может только организатор обоих полисов: того, где она стоит, и того, куда её передают. Кто организатор, скажет getPolis: пусть передаст тот, кто ведёт оба, или стань организатором второго. Проект со своим полисом не передают никому.',
    });
    expectStayed();
  });

  it('гость — UNAUTHORIZED', async () => {
    stand.seed();
    const res = await uc.handle(VALID, new GuestCaller(), TEST_TRACE);
    expectErr(res, 'UNAUTHORIZED');
    expectStayed();
  });

  it('ввод не того вида — отказ', async () => {
    stand.seed();
    for (const reason of [' ', undefined, null]) {
      const res = await transfer(MARAT, { reason });
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        noText('reason'),
      ]);
    }
    const res = await transfer(MARAT, { polisId: 'gis-expert' });
    const { issues } = expectErr(res, 'INPUT_VALIDATION').payload;
    expect(issues.map(({ path }) => path)).toEqual(['polisId']);
    expectStayed();
  });

  it('проекта нет — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await transfer(MARAT, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('нового полиса нет — POLIS_NOT_FOUND', async () => {
    stand.seed();
    const polisId = testUuid('missing');
    const res = await transfer(MARAT, { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    expectStayed();
  });

  it('«Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await transfer(), 'SERVER_INTERNAL');
    expectStayed();
  });

  it('руководитель проекта — не член нового полиса — PROJECT_MANAGER_NOT_MEMBER; приняли его, хоть и без голоса, — можно', async () => {
    stand.seed();
    polises([MARAT, SAULE]);
    const { payload } = expectErr(
      await transfer(),
      'PROJECT_MANAGER_NOT_MEMBER',
    );
    expect(payload).toEqual({ managerId: VERA });
    expectStayed();

    polises([MARAT, SAULE, VERA]);
    expectOk(await transfer());
  });

  it('имя у проекта нового полиса — нынешнее, прежнее, закрытого — PROJECT_NAME_TAKEN', async () => {
    stand.seed();
    const taken = [
      () => stand.seedOther({ polisId: GIS, name: 'Open-Polis' }),
      () =>
        stand.seedOther({ polisId: GIS, name: 'open-polis' }, (p) =>
          p.changeDetails({ name: 'Витрина' }, LEADER, T0),
        ),
      () =>
        stand.seedOther({ polisId: GIS, name: 'open-polis' }, (p) =>
          p.stop('так', LEADER, T0),
        ),
    ];
    for (const seed of taken) {
      seed();
      const { payload } = expectErr(await transfer(), 'PROJECT_NAME_TAKEN');
      expect(payload).toEqual({ name: 'open-polis' });
      expectStayed();
    }
  });

  it('сверяется нынешнее имя: прежнее имя проекта в новом полисе не мешает, соседи по прежнему — тоже', async () => {
    stand.seed();
    stand.given((p) => p.changeDetails({ name: 'Портал' }, LEADER, T0));
    stand.seedOther({ polisId: GIS, name: 'open-polis' });
    stand.seedOther({ uuid: testUuid('neighbour'), name: 'Касса' });
    expectOk(await transfer());
  });

  it('уже там — PROJECT_NOTHING_CHANGED, а не «имя занято»', async () => {
    stand.seed();
    const res = await transfer(MARAT, { polisId: POLIS });
    expectErr(res, 'PROJECT_NOTHING_CHANGED');
    expectStayed();
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await transfer(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    expectStayed();
  });

  it('дальше права — по новому полису: прежний организатор проект не меняет, новый — меняет', async () => {
    stand.seed();
    expectOk(await transfer());
    const change = (by: string, name: string) =>
      new ChangeProjectUc(stand.deps, stand.module).handle(
        { projectId: PROJECT, name },
        as(by),
        TEST_TRACE,
      );

    expectErr(await change(LEADER, 'Портал'), 'ACCESS_DENIED');
    expectOk(await change(SAULE, 'Портал'));
  });

  it('зовёт только человек, и экрану операция видна', () => {
    const { callers, visible } = TransferProjectUcDef;
    expect({ callers, visible }).toEqual({ callers: ['user'], visible: true });
  });

  describe('принимающий', () => {
    const named = (acceptorId: string) => {
      stand.seed();
      const said = { acceptorId, reason: 'Её слово решает' };
      stand.given((p) => p.assignAcceptor(said, LEADER, T0));
    };
    const acceptor = () => stand.repo.restoredOrThrow(PROJECT).acceptorId;

    it('участница прежнего полиса — снята той же записью; спросили об участниках нового', async () => {
      named(GULNARA);
      stand.participants({ [POLIS]: [GULNARA] });
      expectOk(await transfer());
      expect(acceptor()).toBeUndefined();
      expect(stand.recorded()).toEqual([
        expect.objectContaining({
          ...{ kind: 'changed', acceptorId: null },
          was: {
            ...{ polis: { polisId: POLIS, name: 'u7-dev' } },
            acceptorId: GULNARA,
          },
        }),
      ]);
      expect(stand.polis.received.at(-1)?.input).toEqual({ polisId: GIS });
    });

    it('участница нового или его организатор — остались', async () => {
      stand.participants({ [GIS]: [GULNARA] });
      for (const acceptorId of [GULNARA, MARAT]) {
        named(acceptorId);
        expectOk(await transfer());
        expect(acceptor()).toBe(acceptorId);
      }
    });

    it('организатор только прежнего — снят', async () => {
      named(LEADER);
      stand.participants({});
      expectOk(await transfer());
      expect(acceptor()).toBeUndefined();
    });

    it('об участниках «Полис» не ответил — его отказ как есть', async () => {
      named(GULNARA);
      stand.polis.answer(GetParticipantsUcDef, () =>
        CoreErrors.SERVER_INTERNAL.err(),
      );
      expectErr(await transfer(), 'SERVER_INTERNAL');
      expectStayed();
    });
  });

  it('у проекта свой полис — PROJECT_HAS_OWN_POLIS раньше имени и руководителя', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    stand.seedOther({ polisId: GIS, name: 'open-polis' });
    polises([MARAT]);
    const { payload } = expectErr(await transfer(), 'PROJECT_HAS_OWN_POLIS');
    expect(payload).toEqual({ ownPolisId: TEAM });
    expectErr(await transfer(VERA), 'ACCESS_DENIED');
    expectStayed();
  });
});
