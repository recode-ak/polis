import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { FoundPolisUc } from './found-polis.uc';
import {
  as,
  fromApp,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  T1,
  VERA,
} from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: FoundPolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new FoundPolisUc(stand.deps, stand.module);
});

/** Марат — организатор u7-dev, но не руководитель; ведёт новое Вера. */
const VALID = {
  ...{ parentId: POLIS, kind: 'project', name: 'U7 School' },
  ...{ basis: 'учим людей', leaderId: VERA },
} as const;

const found = (input = {}, by = MARAT, trace = TEST_TRACE) =>
  uc.handle({ ...VALID, ...input }, as(by), trace);

describe('FoundPolisUc', () => {
  it('полис внутри: ведёт названный, заводящий в него не входит; события', async () => {
    stand.seedOrganized();

    const res = await found({ description: 'Курсы', organizerIds: [LEADER] });

    const { polisId } = expectOk(res);
    const polis = stand.repo.restoredOrThrow(polisId);
    expect(polis.details()).toMatchObject({
      ...{ name: 'U7 School', kind: 'project', parentId: POLIS },
      ...{ since: T1, leaderId: VERA },
      description: { text: 'Курсы', since: T1 },
      members: [
        { personId: VERA, voice: true, organizerSince: T1 },
        { personId: LEADER, voice: true, organizerSince: T1 },
      ],
    });
    expect(polis.isOrganizedBy(MARAT)).toBe(false);
    const { basis } = VALID;
    const said = { at: T1, by: MARAT };
    const parent = { polisId: POLIS, name: 'u7-dev' };
    expect(stand.ctx.published).toMatchObject([
      {
        ...{ aggregateId: polisId, name: 'polis.polis.registered' },
        payload: {
          ...{ ...said, no: 1, name: 'U7 School', personId: VERA },
          ...{ polisKind: 'project', parent, basis },
        },
      },
      { name: 'polis.polis.described', payload: said },
      { name: 'polis.polis.accepted', payload: { ...said, basis } },
      { name: 'polis.polis.organizerAdded', payload: { ...said, basis } },
    ]);
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('хозяин назван — у полиса и в первой записи; не назван — нет, и у родителя не берётся', async () => {
    const parent = stand.seedOrganized();
    const choice = { ownerApp: 'polis', basis: 'ведём тут' } as const;
    expectOk(parent.setOwnerApp(choice, LEADER, T1));
    stand.repo.seed(parent.snapshot());

    const from = fromApp('polis');
    const school = { ownerApp: 'open-school' };
    const owned = expectOk(await found(school, MARAT, from));
    const plain = expectOk(await found({ name: 'Осень' }, MARAT, from));

    const ownerOf = (id: string) =>
      stand.repo.restoredOrThrow(id).details().ownerApp;
    expect(ownerOf(owned.polisId)).toBe('open-school');
    expect(ownerOf(plain.polisId)).toBeUndefined();
    const [first, second] = stand.ctx.published.map(({ payload }) => payload);
    expect(first).toMatchObject({ no: 1, ownerApp: 'open-school' });
    expect(second).not.toHaveProperty('ownerApp');
  });

  it('имени хозяина нет в списке — отказ называет верные', async () => {
    stand.seedOrganized();
    const res = await found({ ownerApp: 'openschool' });
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'ownerApp',
        message:
          'Нужно одно из значений: polis, open-users, open-school, u7-dev',
      },
    ]);
    stand.expectNothingWritten();
  });

  it.each([
    ['project', ['department', 'company']],
    ['department', ['company']],
  ] as const)(
    'внутри %s — проект можно, %j — POLIS_PLACE_FORBIDDEN',
    async (kind, forbidden) => {
      stand.seed();
      const parentId = stand.seedInside('цех', kind).uuid;
      for (const inner of forbidden) {
        const res = await found({ parentId, kind: inner }, LEADER);
        expectErr(res, 'POLIS_PLACE_FORBIDDEN');
      }
      stand.expectNothingWritten();
      expectOk(await found({ parentId }, LEADER));
    },
  );

  it.each(['department', 'company'])(
    '%s внутри компании — можно',
    async (inner) => {
      stand.seed();
      const { polisId } = expectOk(await found({ kind: inner }, LEADER));
      const { kind, parentId } = stand.repo.restoredOrThrow(polisId);
      expect({ kind, parentId }).toEqual({
        kind: inner as 'company',
        parentId: POLIS,
      });
    },
  );

  it('подразделение внутри подразделения — и ещё уровнем ниже', async () => {
    stand.seed();
    let parentId = stand.seedInside('цех', 'department').uuid;
    for (const name of ['участок', 'бригада']) {
      const place = { parentId, kind: 'department' };
      const input = { ...place, name, leaderId: LEADER };
      const { polisId } = expectOk(await found(input, LEADER));
      const inner = stand.repo.restoredOrThrow(polisId);
      expect([inner.kind, inner.parentId]).toEqual(['department', parentId]);
      parentId = polisId;
    }
  });

  it('id дало приложение — он и у полиса; не дало — свой у каждого', async () => {
    stand.seedOrganized();
    const polisId = testUuid('stream');
    expect(expectOk(await found({ polisId }))).toEqual({ polisId });
    expect(stand.repo.restoredOrThrow(polisId).details().name).toBe(VALID.name);
    const other = expectOk(await found({ name: 'Осень' }));
    expect([polisId, POLIS]).not.toContain(other.polisId);
  });

  it('id уже у полиса, хоть и у другого родителя, — POLIS_ID_TAKEN, и раньше места, имени и людей', async () => {
    stand.seedOrganized();
    const gis = { polisId: testUuid('gis'), name: 'gis-expert' };
    stand.seed(gis.name, gis.polisId);
    const alien = stand.seedInside('u7 school', 'project', gis).uuid;
    const own = stand.seedInside('цех', 'project');
    const taken = { kind: 'company', name: 'цех', leaderId: OLEG };
    for (const [polisId, by] of [
      [alien, MARAT],
      [POLIS, MARAT],
      [own.uuid, LEADER],
    ] as const) {
      const parentId = by === LEADER ? own.uuid : POLIS;
      const res = await found({ ...taken, polisId, parentId }, by);
      const { payload } = expectErr(res, 'POLIS_ID_TAKEN');
      expect(payload).toEqual({ polisId });
    }
    stand.expectNothingWritten();
  });

  it('id занят не полисом, а проектом: по нему есть записи — POLIS_ID_TAKEN', async () => {
    stand.seedOrganized();
    const polisId = testUuid('goal');
    await stand.recordOf(polisId);
    const { payload } = expectErr(await found({ polisId }), 'POLIS_ID_TAKEN');
    expect(payload).toEqual({ polisId });
    stand.expectNothingWritten();
    expectOk(await found({ polisId: testUuid('stream') }));
    expectOk(await found({ name: 'Осень' }));
  });

  it('id занят, а заводит не организатор — отказ права', async () => {
    stand.seedOrganized();
    expectErr(await found({ polisId: POLIS }, OLEG), 'ACCESS_DENIED');
  });

  it('не организатор родителя: член, посторонний, организатор родителя выше — ACCESS_DENIED', async () => {
    stand.seedOrganized();
    const parentId = stand.seedInside('цех').uuid;
    for (const res of [
      await found({}, OLEG),
      await found({}, testUuid('stranger')),
      await found({ parentId }, MARAT),
    ]) {
      expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
        rule: 'canOrganize',
      });
    }
    stand.expectNothingWritten();
  });

  it('причины, родителя, руководителя нет, вид незнакомый — INPUT_VALIDATION', async () => {
    stand.seedOrganized();
    const rejected = [
      [{ basis: undefined }, 'basis'],
      [{ basis: ' ' }, 'basis'],
      [{ parentId: undefined }, 'parentId'],
      [{ leaderId: undefined }, 'leaderId'],
      [{ kind: undefined }, 'kind'],
      [{ kind: 'club' }, 'kind'],
    ] as const;
    for (const [input, path] of rejected) {
      const issues = expectErr(await found(input), 'INPUT_VALIDATION').payload;
      expect(issues).toMatchObject({ issues: [{ path }] });
    }
    stand.expectNothingWritten();
  });

  it('родителя такого нет — POLIS_NOT_FOUND', async () => {
    const parentId = testUuid('missing');
    const error = expectErr(await found({ parentId }), 'POLIS_NOT_FOUND');
    expect(error.payload).toEqual({ polisId: parentId });
    stand.expectNothingWritten();
  });

  it('имя у того же родителя, нынешнее или прежнее, — POLIS_NAME_TAKEN', async () => {
    stand.seedOrganized();
    const school = stand.seedInside('u7 school');
    expectOk(school.rename('школа', LEADER, T1));
    stand.repo.seed(school.snapshot());
    for (const name of ['U7 School', 'Школа']) {
      expectErr(await found({ name }), 'POLIS_NAME_TAKEN');
    }
    stand.expectNothingWritten();
  });

  it('имя у другого родителя, у компании и у самого родителя — не помеха', async () => {
    stand.seedOrganized();
    const gis = { polisId: testUuid('gis'), name: 'gis-expert' };
    stand.seed(gis.name, gis.polisId);
    stand.seedInside('u7 school', 'project', gis);
    for (const name of ['U7 School', 'gis-expert', 'u7-dev']) {
      expectOk(await found({ name }));
    }
  });

  it('кого-то из названных сервис людей не знает — POLIS_PERSON_UNKNOWN', async () => {
    stand.seedOrganized();
    for (const input of [
      { leaderId: OLEG },
      { organizerIds: [OLEG, LEADER, OLEG] },
    ]) {
      const error = expectErr(await found(input), 'POLIS_PERSON_UNKNOWN');
      expect(error.payload).toEqual({ personIds: [OLEG] });
    }
    stand.expectNothingWritten();
  });

  it('сервис людей молчит — SERVICE_UNAVAILABLE, полиса нет', async () => {
    stand.seedOrganized();
    stand.silence();
    expectErr(await found(), 'SERVICE_UNAVAILABLE');
    stand.expectNothingWritten();
  });
});
