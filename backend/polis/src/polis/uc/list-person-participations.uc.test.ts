import { beforeEach, describe, expect, it } from 'bun:test';
import type { PolisAr } from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { expectErr, expectOk, testTrace, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import {
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  T0,
  T1,
  VERA,
} from './polis-uc.fixture';

const DAY = 24 * 60 * 60 * 1000;
const GROUPS = testUuid('groups');

let stand: PolisUcStand;
beforeEach(() => {
  stand = new PolisUcStand();
});

const list = async (input: object) =>
  createPolisModule(stand.deps).dispatch(
    { uc: 'listPersonParticipations', input } as never,
    new GuestCaller(),
    testTrace(),
  );
/** Имена полисов из ответа — по порядку. */
const namesOf = async (input: object) =>
  (expectOk(await list(input)) as { polis: { name: string } }[]).map(
    ({ polis }) => polis.name,
  );

/** Полис записан; `act` — что в нём успели сделать. */
const given = (polis: PolisAr, act: (polis: PolisAr) => void) => {
  act(polis);
  stand.repo.seed(polis.snapshot());
};
const join = (polis: PolisAr, personId: string, at: number) => {
  const periodId = testUuid(`${polis.uuid}-${personId}`);
  expectOk(polis.addParticipant({ personId, periodId }, LEADER, at));
};

describe('ListPersonParticipationsUc', () => {
  it('гостю — полис, периоды и итог, те же, что в getParticipants; закрытый и ушедший — тоже', async () => {
    stand.seed();
    const polis = stand.seedInside('Поток 1', 'project');
    given(polis, (p) => {
      join(p, OLEG, T0);
      join(p, VERA, T0 + DAY);
      expectOk(p.leaveParticipation({ basis: 'болезнь' }, VERA, T0 + 2 * DAY));
      const happened = { day: '2026-12-25', imported: true };
      const again = { personId: VERA, periodId: testUuid('again'), happened };
      expectOk(p.addParticipant(again, LEADER, T0 + 3 * DAY));
      const outcome = { personId: VERA, outcome: 'Пройден' };
      expectOk(p.setOutcome(outcome, MARAT, T1));
      expectOk(p.close('Доучились', LEADER, T1));
    });
    stand.know({ [VERA]: 'Вера', [MARAT]: 'Марат' });

    const [one, ...others] = expectOk(await list({ personId: VERA })) as {
      polis: object;
    }[];
    const { participants } = expectOk(
      await createPolisModule(stand.deps).dispatch(
        { uc: 'getParticipants', input: { polisId: polis.uuid } },
        new GuestCaller(),
        testTrace(),
      ),
    ) as { participants: { person: object }[] };

    expect(others).toEqual([]);
    expect(one?.polis).toStrictEqual({
      ...{ polisId: polis.uuid, name: 'Поток 1', kind: 'project' },
      parentId: POLIS,
      closed: { at: T1, basis: 'Доучились', happened: undefined },
    });
    const { person: _, ...vera } = participants[1] ?? { person: {} };
    expect(one).toStrictEqual({ polis: one?.polis ?? {}, ...vera });
    expect(vera).toMatchObject({
      periods: [
        { gone: { how: 'left', basis: 'болезнь' } },
        { came: { happened: { day: '2026-12-25', imported: true } } },
      ],
      outcome: { text: 'Пройден', by: { personId: MARAT, name: 'Марат' } },
    });
  });
});

describe('ListPersonParticipationsUc: что входит', () => {
  /** Школа, в ней группы, в группах — поток; рядом — полис сам по себе. */
  const seedTree = () => {
    given(stand.seed(), (p) => join(p, VERA, T0 + 4 * DAY));
    const inside = { polisId: GROUPS, name: 'groups' };
    given(stand.seedInside('groups'), (p) => join(p, VERA, T0 + 2 * DAY));
    const flow = stand.seedInside('Поток', 'project', inside);
    given(flow, (p) => join(p, VERA, T0 + 3 * DAY));
    const alone = stand.seed('gis', testUuid('gis'));
    given(alone, (p) => join(p, VERA, T0 + DAY));
  };

  it('без parentId — все, по дню первого прихода; с ним — только прямо внутри', async () => {
    seedTree();
    const personId = VERA;
    expect(await namesOf({ personId })).toEqual([
      ...['gis', 'groups', 'Поток', 'u7-dev'],
    ]);
    expect(await namesOf({ personId, parentId: POLIS })).toEqual(['groups']);
    expect(await namesOf({ personId, parentId: GROUPS })).toEqual(['Поток']);
    const parentId = testUuid('gis');
    expect(await namesOf({ personId, parentId })).toEqual([]);
  });

  it('пришли в один миг — порядок по polisId, а не по хранилищу', async () => {
    const ids = ['б', 'а', 'в'].map((name) => testUuid(name)).toSorted();
    for (const id of ids.toReversed()) {
      given(stand.seed(id, id), (p) => join(p, VERA, T0));
    }
    expect(await namesOf({ personId: VERA })).toEqual(ids);
  });

  it('ушёл и вернулся — место по первому приходу, а не по последнему', async () => {
    given(stand.seed('а', testUuid('а')), (p) => {
      join(p, VERA, T0);
      expectOk(p.leaveParticipation({ basis: 'отпуск' }, VERA, T0 + DAY));
      const again = { personId: VERA, periodId: testUuid('again') };
      expectOk(p.addParticipant(again, LEADER, T0 + 3 * DAY));
    });
    given(stand.seed('б', testUuid('б')), (p) => join(p, VERA, T0 + 2 * DAY));

    expect(await namesOf({ personId: VERA })).toEqual(['а', 'б']);
  });

  it('приход перенесён из прошлого — место по дню записи, а не по happened', async () => {
    given(stand.seed('а', testUuid('а')), (p) => join(p, VERA, T0));
    given(stand.seed('б', testUuid('б')), (p) => {
      const happened = { day: '2025-05-14', imported: true };
      const past = { personId: VERA, periodId: testUuid('past'), happened };
      expectOk(p.addParticipant(past, LEADER, T0 + DAY));
    });

    expect(await namesOf({ personId: VERA })).toEqual(['а', 'б']);
  });

  it('член и руководитель — не участники; принятый в члены бывший участник виден', async () => {
    stand.seedWithVera(true);
    given(stand.seed('gis', testUuid('gis')), (p) => {
      join(p, VERA, T0);
      const member = { personId: VERA, voice: false, basis: 'дизайн' };
      expectOk(p.accept(member, LEADER, T1));
    });

    expect(expectOk(await list({ personId: VERA }))).toMatchObject([
      { polis: { name: 'gis' }, periods: [{ gone: { how: 'accepted' } }] },
    ]);
    expect(await namesOf({ personId: LEADER })).toEqual([]);
  });

  it('неизвестный человек — пусто; нет полиса parentId — POLIS_NOT_FOUND с ним', async () => {
    seedTree();
    const personId = testUuid('nobody');
    expect(await namesOf({ personId })).toEqual([]);
    const parentId = testUuid('missing');
    const missing = await list({ personId: VERA, parentId });
    expect(expectErr(missing, 'POLIS_NOT_FOUND').payload).toEqual({
      polisId: parentId,
    });
  });
});

describe('ListPersonParticipationsUc: чтение', () => {
  /** Вера — участница двух полисов, итоги назвал Марат. */
  const seedTwo = () => {
    for (const name of ['а', 'б']) {
      given(stand.seed(name, testUuid(name)), (p) => {
        join(p, VERA, T0);
        const outcome = { personId: VERA, outcome: 'Пройден' };
        expectOk(p.setOutcome(outcome, MARAT, T1));
      });
    }
  };

  it('полисы читает одним проходом, людей спрашивает один раз и по разу каждого', async () => {
    seedTwo();
    let passes = 0;
    const { findAll } = stand.repo;
    stand.repo.findAll = () => {
      passes += 1;
      return findAll.call(stand.repo);
    };
    stand.repo.findById = () => Promise.reject(new Error('не по одному'));
    const asked: (readonly string[])[] = [];
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(userIds);
      return ok({ users: [], unavailable: [] });
    });

    expectOk(await list({ personId: VERA, parentId: undefined }));

    expect(passes).toBe(1);
    expect(asked).toEqual([[MARAT]]);
  });

  it('сервис людей молчит — без имён; сломался — его отказ', async () => {
    seedTwo();
    stand.silence();
    const [one] = expectOk(await list({ personId: VERA })) as {
      outcome?: { by?: object };
    }[];
    expect(one?.outcome?.by).toStrictEqual({ personId: MARAT });
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await list({ personId: VERA }), 'SERVER_INTERNAL');
  });
});
