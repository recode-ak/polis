import { beforeEach, describe, expect, it } from 'bun:test';
import type { PolisAr } from '@polis/domain/polis';
import {
  type Caller,
  GuestCaller,
  type Identified,
  SystemCaller,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { EnterPolisUc } from './enter-polis.uc';
import {
  as,
  BASIS_MISSING,
  fromApp,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  REJECTED_DECISIONS,
  T0,
  T1,
  VERA,
  withoutBasis,
} from './polis-uc.fixture';

/** Поток внутри u7-dev и команда внутри потока: ведёт их Нурболат. */
const FLOW = testUuid('поток');
const TEAM = testUuid('команда');
const basis = 'ментор пропал';
const from = { polisId: POLIS, name: 'u7-dev' };

let stand: PolisUcStand;
let uc: EnterPolisUc;
let flow: PolisAr;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new EnterPolisUc(stand.deps, stand.module);
  // Организаторы u7-dev — Нурболат, Вера и Марат, Олег — член с голосом.
  stand.seedOrganized();
  flow = stand.seedInside('поток', 'project');
  const parent = { polisId: FLOW, name: 'поток' };
  stand.seedInside('команда', 'project', parent);
});

const act = (
  caller: Caller<Identified> = as(VERA),
  input: object = {},
  app?: string,
) => uc.handle({ polisId: FLOW, basis, ...input }, caller, fromApp(app));

describe('EnterPolisUc', () => {
  it('организатор родителя вошёл: организатор с голосом; запись — кто, откуда и почему', async () => {
    expect(expectOk(await act())).toEqual({});

    const polis = stand.repo.restoredOrThrow(FLOW);
    expect(polis.isOrganizedBy(VERA)).toBe(true);
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.entered',
        payload: { at: T1, by: VERA, personId: VERA, from, basis },
      },
    ]);
  });

  it('уже организатор — отказ, ничего не записано', async () => {
    expectErr(await act(as(LEADER)), 'POLIS_ORGANIZER_ALREADY');
    stand.expectNothingWritten();
  });

  it('член родителя, посторонний, гость, приложение без человека — ACCESS_DENIED', async () => {
    const guest = new GuestCaller<Identified>();
    expectErr(await act(guest), 'UNAUTHORIZED');
    const alone = new SystemCaller<Identified>({
      ...{ module: 'lessons', kind: 'job', name: 'endSilent' },
    });
    for (const caller of [as(OLEG), as(testUuid('stranger')), alone]) {
      expectErr(await act(caller), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
  });

  it('через уровень — по очереди: сначала в поток, потом в команду', async () => {
    expectErr(await act(as(MARAT), { polisId: TEAM }), 'ACCESS_DENIED');
    stand.expectNothingWritten();

    expectOk(await act(as(MARAT)));
    expectOk(await act(as(MARAT), { polisId: TEAM }));

    expect(stand.ctx.published.at(-1)).toMatchObject({
      payload: { from: { polisId: FLOW, name: 'поток' } },
    });
  });

  it('полис стоит сам — входить неоткуда, и его организатору тоже', async () => {
    for (const by of [LEADER, OLEG]) {
      const res = await act(as(by), { polisId: POLIS });
      expectErr(res, 'POLIS_PARENT_ABSENT');
    }
    stand.expectNothingWritten();
  });

  it('хозяина спрашивают у самого полиса, а не у родителя', async () => {
    const parent = stand.repo.restoredOrThrow(POLIS);
    const school = { ownerApp: 'open-school', basis };
    expectOk(parent.setOwnerApp(school, LEADER, T0));
    stand.repo.seed(parent.snapshot());
    expectOk(await act(as(VERA), {}, 'u7-dev'));

    const other = { ownerApp: 'u7-dev', basis };
    expectOk(flow.setOwnerApp(other, LEADER, T0));
    stand.repo.seed(flow.snapshot());
    const res = await act(as(MARAT), {}, 'open-school');
    expect(expectErr(res, 'POLIS_OWNER_APP_OTHER').payload).toEqual({
      ownerApp: 'u7-dev',
    });
    expectOk(await act(as(MARAT), {}, 'u7-dev'));
  });

  it('права нет — о чужом хозяине не говорят', async () => {
    const other = { ownerApp: 'u7-dev', basis };
    expectOk(flow.setOwnerApp(other, LEADER, T0));
    stand.repo.seed(flow.snapshot());
    expectErr(await act(as(OLEG), {}, 'open-school'), 'ACCESS_DENIED');
  });

  it('плохое основание и без него — INPUT_VALIDATION', async () => {
    for (const { extra, issue } of REJECTED_DECISIONS) {
      const res = await act(as(VERA), extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    const silent = withoutBasis({ polisId: FLOW, basis });
    const res = await uc.handle(silent, as(VERA), fromApp());
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      BASIS_MISSING,
    ]);
    stand.expectNothingWritten();
  });

  it('нет полиса — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const res = await act(as(VERA), { polisId });
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.expectNothingWritten();
  });
});
