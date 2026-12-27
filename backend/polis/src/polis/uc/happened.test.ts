import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  type PolisAr,
} from '@polis/domain/polis';
import {
  type Caller,
  type Identified,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import {
  as,
  BASIS_MISSING,
  fromApp,
  LEADER,
  OLEG,
  POLIS,
  PolisUcStand,
  T0,
  T1,
  VERA,
  withoutBasis,
} from './polis-uc.fixture';

// День события на входе команд полиса: кто его называет, где он нужен с
// пометкой «перенесено», что без неё. Порядок дней — в тесте домена.

const OWNER = 'open-school';
const NEW = testUuid('saule');
const ERMEK = testUuid('ermek');
const PERIOD = testUuid('p1');
const why = 'оплатил';
const TEAM = testUuid('поток-2025');
const day = '2026-12-24';
const late = { day, approximate: true };
const imported = { day, approximate: true, imported: true };
const nobody = new SystemCaller<Identified>({
  ...{ module: 'lessons', kind: 'job', name: 'import' },
});

/** От кого и с чем; `late` — можно ли без «перенесено», `imported` — с ним. */
const DATED = {
  foundPolis: {
    by: LEADER,
    input: {
      ...{ polisId: TEAM, parentId: POLIS, kind: 'project', name: 'Поток' },
      ...{ leaderId: VERA, basis: why },
    },
    can: ['imported'],
  },
  joinPolis: { by: NEW, input: {}, can: ['late'] },
  leaveParticipation: { by: ERMEK, input: {}, can: ['late'] },
  addParticipant: {
    by: LEADER,
    input: { personId: NEW },
    can: ['late', 'imported'],
  },
  endParticipation: {
    by: LEADER,
    input: { personId: ERMEK, basis: why },
    can: ['late', 'imported'],
  },
  setOutcome: {
    by: LEADER,
    input: { personId: ERMEK, outcome: 'Прошёл' },
    can: ['imported'],
  },
} as const;
const SAID = { late, imported };
const ROWS = Object.entries(DATED).flatMap(([uc, { by, input, can }]) =>
  can.map((mark) => ({ uc, by, input, mark, happened: SAID[mark] })),
);

let stand: PolisUcStand;
beforeEach(() => {
  stand = new PolisUcStand();
  stand.know({ [NEW]: 'Сауле', [LEADER]: 'Нурболат', [VERA]: 'Вера' });
});

/** Набор открыт, Ермек — участник; хозяин — если назван. */
const seed = (ownerApp: string | undefined = OWNER): PolisAr => {
  const polis = stand.seedOrganized();
  expectOk(polis.openEnrollment(LEADER, T0));
  const ermek = { personId: ERMEK, periodId: PERIOD, basis: why };
  expectOk(polis.addParticipant(ermek, LEADER, T0));
  if (ownerApp !== undefined) {
    expectOk(polis.setOwnerApp({ ownerApp, basis: 'там' }, LEADER, T0));
  }
  stand.repo.seed(polis.snapshot());
  return polis;
};
const seedFree = () => {
  const polis = stand.seedOrganized();
  expectOk(polis.openEnrollment(LEADER, T0));
  const ermek = { personId: ERMEK, periodId: PERIOD, basis: why };
  expectOk(polis.addParticipant(ermek, LEADER, T0));
  stand.repo.seed(polis.snapshot());
};

const act = (
  uc: string,
  input: object,
  caller: Caller<Identified>,
  app: string | undefined = OWNER,
) =>
  createPolisModule(stand.deps).dispatch(
    { uc, input: { polisId: POLIS, ...input } } as never,
    caller,
    fromApp(app),
  );
const issues = (error: { payload?: unknown }) =>
  (error.payload as { issues: { path: string }[] }).issues;

describe('день события: кто называет', () => {
  it.each(ROWS)('$uc, $mark: хозяин и команда — день в записи', async (row) => {
    for (const app of [OWNER, 'cli']) {
      stand = new PolisUcStand();
      stand.know({ [NEW]: 'Сауле', [LEADER]: 'Нурболат', [VERA]: 'Вера' });
      seed();
      const { happened } = row;
      const input = { ...row.input, happened };
      expectOk(await act(row.uc, input, as(row.by), app));
      const [first, ...rest] = stand.ctx.published;
      expect(first?.payload).toMatchObject({ at: T1, happened });
      expect(JSON.stringify(rest)).not.toContain('happened');
    }
  });

  it.each(ROWS)(
    '$uc, $mark: чужое приложение и безымянное — отказ называет хозяина',
    async ({ uc, by, input, happened }) => {
      seed();
      for (const app of ['u7-dev', '']) {
        const res = await createPolisModule(stand.deps).dispatch(
          { uc, input: { polisId: POLIS, ...input, happened } } as never,
          as(by),
          fromApp(app === '' ? undefined : app),
        );
        const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
        expect(payload).toEqual({ ownerApp: OWNER });
      }
      stand.expectNothingWritten();
    },
  );

  it.each(ROWS)(
    '$uc, $mark: хозяин не назван — отказ и команде; без дня — можно',
    async ({ uc, by, input, happened }) => {
      seedFree();
      for (const app of [OWNER, 'cli']) {
        const res = await act(uc, { ...input, happened }, as(by), app);
        expectErr(res, 'POLIS_OWNER_APP_ABSENT');
      }
      stand.expectNothingWritten();
      expectOk(await act(uc, input, as(by)));
    },
  );

  it('право и «id занят» — раньше хозяина', async () => {
    seedFree();
    const { input } = DATED.addParticipant;
    const denied = await act(
      'addParticipant',
      { ...input, happened: late },
      as(OLEG),
    );
    expectErr(denied, 'ACCESS_DENIED');
    stand.seedInside('поток-2025', 'project');
    const again = { ...DATED.foundPolis.input, happened: imported };
    const res = await act('foundPolis', again, as(LEADER));
    expectErr(res, 'POLIS_ID_TAKEN');
  });
});

describe('день события: пометка «перенесено»', () => {
  it.each(
    Object.entries(DATED).flatMap(([uc, { by, input, can }]) =>
      (['late', 'imported'] as const)
        .filter((mark) => !can.some((it) => it === mark))
        .map((mark) => ({ uc, by, input, mark, happened: SAID[mark] })),
    ),
  )('$uc: $mark — ввод отвергнут', async ({ uc, by, input, happened }) => {
    seed();
    const res = await act(uc, { ...input, happened }, as(by));
    const error = expectErr(res, 'INPUT_VALIDATION');
    expect(issues(error)).toMatchObject([{ path: 'happened.imported' }]);
    stand.expectNothingWritten();
  });

  it('хозяин без человека: перенесённому причина не нужна, опоздавшему нужна', async () => {
    const outcome = { personId: ERMEK, outcome: 'Прошёл' };
    const add = { personId: NEW };
    seed();
    expectErr(
      await act('addParticipant', { ...add, happened: late }, nobody),
      'POLIS_BASIS_REQUIRED',
    );
    expectErr(await act('setOutcome', outcome, nobody), 'POLIS_BASIS_REQUIRED');
    stand.expectNothingWritten();

    for (const [uc, input] of [
      ['addParticipant', add],
      ['endParticipation', { personId: ERMEK }],
      ['setOutcome', outcome],
    ] as const) {
      expectOk(await act(uc, { ...input, happened: imported }, nobody));
      const said = stand.ctx.published.at(-1)?.payload;
      expect(said).toMatchObject({ app: OWNER, happened: imported });
      expect(said).not.toHaveProperty('basis');
      expect(said).not.toHaveProperty('by');
    }
  });

  it('хозяин без человека, а он не назван или приложение чужое — нет права, что бы ни несли', async () => {
    const input = { personId: NEW, happened: imported };
    seed();
    expectErr(
      await act('addParticipant', input, nobody, 'u7-dev'),
      'ACCESS_DENIED',
    );
    seedFree();
    expectErr(await act('addParticipant', input, nobody), 'ACCESS_DENIED');
  });

  it('прекратить без причины можно только перенесённому: иначе — отказ у поля', async () => {
    seed();
    const bare = withoutBasis(DATED.endParticipation.input);
    for (const happened of [undefined, late, { day, imported: false }]) {
      const res = await act(
        'endParticipation',
        { ...bare, happened },
        as(LEADER),
      );
      expect(issues(expectErr(res, 'INPUT_VALIDATION'))).toEqual([
        BASIS_MISSING,
      ]);
    }
    const empty = { ...bare, basis: '', happened: imported };
    const res = await act('endParticipation', empty, as(LEADER));
    expect(issues(expectErr(res, 'INPUT_VALIDATION'))).toMatchObject([
      { path: 'basis' },
    ]);
    expectOk(
      await act(
        'endParticipation',
        { ...bare, happened: imported },
        as(LEADER),
      ),
    );
  });
});

describe('день события в ответах', () => {
  it('участники и итог: день события рядом с днём записи', async () => {
    seed();
    const about = { personId: NEW, happened: imported };
    const gone = { day: '2027-01-20', imported: true };
    expectOk(await act('addParticipant', about, nobody));
    expectOk(
      await act('endParticipation', { ...about, happened: gone }, nobody),
    );
    const outcome = { ...about, outcome: 'Ушла', happened: gone };
    expectOk(await act('setOutcome', outcome, nobody));

    const { participants } = expectOk(
      await createPolisModule(stand.deps).dispatch(
        GetParticipantsUcDef.command({ polisId: POLIS }),
        as(LEADER),
        fromApp(),
      ),
    );
    expect(participants[1]).toMatchObject({
      periods: [
        {
          came: { at: T1, how: 'added', happened: imported },
          gone: { at: T1, how: 'ended', happened: gone },
        },
      ],
      outcome: { text: 'Ушла', at: T1, app: OWNER, happened: gone },
    });
    expect(participants[0]?.periods[0]?.came).not.toHaveProperty('happened');
  });

  const read = async (polisId: string) =>
    expectOk(
      await createPolisModule(stand.deps).dispatch(
        GetPolisUcDef.command({ polisId }),
        as(LEADER),
        fromApp(),
      ),
    );

  it('перенесённый полис закрыт вслед за делом: оба дня — у него и у родителя внутри', async () => {
    seed();
    // Сауле в родителе нет: закрытие её переводит.
    const people = { leaderId: NEW, organizerIds: [LEADER] };
    const founding = {
      ...DATED.foundPolis.input,
      ...people,
      happened: imported,
    };
    expectOk(await act('foundPolis', founding, as(LEADER)));
    expect(await read(TEAM)).toMatchObject({ since: T1, happened: imported });

    const byProjects = new SystemCaller<Identified>(
      { kind: 'useCase', module: 'projects', name: 'completeProject' },
      new UserCaller({ uuid: LEADER }),
    );
    const happened = { day: '2027-01-20', imported: true };
    const input = { polisId: TEAM, basis: 'Проект выполнен', happened };
    expectOk(await act('closePolis', input, byProjects));

    const closed = { at: T1, basis: input.basis, happened };
    expect((await read(TEAM)).closed).toStrictEqual(closed);
    expect((await read(POLIS)).inside[0]?.closed).toStrictEqual(closed);
    const [moved, last] = stand.ctx.published.slice(-2);
    expect(moved?.name).toBe('polis.polis.moved');
    expect(moved?.payload).not.toHaveProperty('happened');
    expect(last).toMatchObject({
      name: 'polis.polis.closed',
      payload: { happened },
    });
  });
});
