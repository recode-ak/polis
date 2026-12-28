import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { ALONE, as, behind } from '../../report/uc/report-uc.fixture';
import {
  FLOW,
  FLOW_DEAL,
  LEADER,
  LESSON,
  MEMBER,
  ReportingMarkUcStand,
  SCHOOL,
} from './reporting-mark-uc.fixture';

let stand: ReportingMarkUcStand;
beforeEach(() => {
  stand = new ReportingMarkUcStand();
});
const markOf = (id: string) => stand.repo.restored(id)?.mark;

describe('setReportingMark', () => {
  const targets = [
    ['полис', { polisId: FLOW }, FLOW],
    ['цель', { goalId: LESSON }, LESSON],
    ['проект — на его полис', { goalId: FLOW_DEAL }, FLOW],
  ] as const;

  it.each(targets)(
    'О87: организатор, и закрытому: %s',
    async (_, target, id) => {
      expectOk(await stand.set(target, 'sensitive', behind(LEADER)));
      expect(stand.repo.saved.map(({ uuid }) => uuid)).toEqual([id]);
      const saved = stand.repo.restored(id);
      expect([saved?.mark, saved?.said.by]).toEqual(['sensitive', LEADER]);
      expect(stand.ctx.published).toEqual([]);
    },
  );

  it.each(targets)('О87: хозяин без человека: %s', async (_, target, id) => {
    expectOk(await stand.set(target, 'auto', ALONE));
    const { by, app } = stand.repo.restored(id)?.said ?? {};
    expect([by, app]).toEqual([undefined, SCHOOL]);
  });

  it.each([
    ['член, не организатор', as(MEMBER)],
    ['посторонний', as(testUuid('alien'))],
  ] as const)('О87: %s — ACCESS_DENIED', async (_, caller) => {
    const res = await stand.set({ goalId: LESSON }, 'auto', caller);
    expectErr(res, 'ACCESS_DENIED');
    expect(stand.repo.saved).toEqual([]);
  });

  it('гость — UNAUTHORIZED; хозяин не назван — без человека нельзя', async () => {
    const target = { polisId: FLOW };
    const guest = await stand.set(target, 'auto', new GuestCaller());
    expectErr(guest, 'UNAUTHORIZED');
    stand.ownerApp = undefined;
    expect((await stand.set(target, 'auto', ALONE)).ok).toBe(false);
    expectOk(await stand.set(target, 'auto', as(LEADER), 'u7-dev'));
  });

  it('О87: чужое приложение — POLIS_OWNER_APP_OTHER, и без человека; командой — человек', async () => {
    const target = { polisId: FLOW };
    for (const [caller, app] of [
      [as(LEADER), 'u7-dev'],
      [ALONE, 'u7-dev'],
      [ALONE, 'cli'],
    ] as const) {
      const res = await stand.set(target, 'auto', caller, app);
      const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
      expect(payload).toEqual({ ownerApp: SCHOOL });
    }
    expect(stand.repo.saved).toEqual([]);
    expectOk(await stand.set(target, 'auto', as(LEADER), 'cli'));
  });

  it('О87: та же метка второй раз и «снять» у непомеченного — ничего не изменилось', async () => {
    expectOk(await stand.set({ polisId: FLOW }, null));
    expect(stand.repo.saved).toEqual([]);
    expectOk(await stand.set({ polisId: FLOW }, 'auto', ALONE));
    const before = stand.repo.restored(FLOW)?.said;
    expectOk(await stand.set({ polisId: FLOW }, 'auto'));
    expect(stand.repo.restored(FLOW)?.said).toEqual(before as never);
    expectOk(await stand.set({ polisId: FLOW }, 'sensitive'));
    expect(markOf(FLOW)).toBe('sensitive');
    expectOk(await stand.set({ polisId: FLOW }, null));
    expect(markOf(FLOW)).toBeUndefined();
  });

  it('О85: помеченной цели дали полис — повтор ничего не пишет; снять — снята', async () => {
    expectOk(await stand.set({ goalId: LESSON }));
    const own = testUuid('lesson-polis');
    stand.polises.push({ polisId: own, name: 'Урок', parentId: FLOW });
    stand.deals.set(LESSON, { name: 'Урок', polisId: FLOW, ownPolisId: own });
    expectOk(await stand.set({ polisId: own }));
    expect(stand.repo.restored(own)).toBeUndefined();
    expect(expectOk(await stand.get({ polisId: own })).active?.polis).toEqual({
      ...{ polisId: own, name: 'Урок' },
    });
    expectOk(await stand.set({ polisId: own }, null));
    expect(expectOk(await stand.get({ polisId: own }))).toEqual({});
    expect(expectOk(await stand.get({ goalId: LESSON }))).toEqual({});
  });

  it('незнакомое и неверный вход', async () => {
    const no = testUuid('no');
    expectErr(await stand.set({ polisId: no }), 'POLIS_NOT_FOUND');
    expectErr(await stand.set({ goalId: no }), 'PROJECT_NOT_FOUND');
    for (const target of [{}, { polisId: FLOW, goalId: LESSON }]) {
      expectErr(await stand.set(target as never), 'INPUT_VALIDATION');
    }
    const wrong = await stand.set({ polisId: FLOW }, 'secret' as never);
    expectErr(wrong, 'INPUT_VALIDATION');
  });
});
