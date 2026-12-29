import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  ALONE,
  as,
  behind,
  fromApp,
  GOAL,
  GONE,
  GULNARA,
  LEADER,
  POLIS,
  REPORT,
  ReportUcStand,
  SCHOOL,
  VERA,
} from './report-uc.fixture';
import { WriteReportUc } from './write-report.uc';

let stand: ReportUcStand;
beforeEach(() => {
  stand = new ReportUcStand();
});

const said = {
  ...{ reportId: REPORT, polisId: POLIS, goalId: GOAL, day: '2027-01-10' },
  text: 'Сдала макет',
};
const write = (
  caller: Parameters<WriteReportUc['handle']>[1] = as(VERA),
  input: object = {},
  app: string | undefined = SCHOOL,
) =>
  new WriteReportUc(stand.deps, stand.module).handle(
    { ...said, ...input } as never,
    caller,
    fromApp(app),
  );

describe('WriteReportUc', () => {
  it('О120: id занят неделей — REPORT_ID_TAKEN', async () => {
    stand.seedWeek();
    expectErr(await write(), 'REPORT_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it.each([
    ['член', as(VERA), VERA],
    ['участник', as(GULNARA), GULNARA],
    ['человек через приложение', behind(VERA), VERA],
  ] as const)('%s — о себе: и труд, и запись его', async (_, caller, id) => {
    expect(expectOk(await write(caller))).toEqual({ recorded: true });
    const row = stand.stored();
    expect(row).toMatchObject({ personId: id, by: id, goalId: GOAL });
    expect(row).not.toHaveProperty('app');
    expect(stand.ctx.published).toEqual([]);
  });

  it.each([
    ['ушедший участник', as(GONE)],
    ['посторонний', as(ALIEN)],
    ['без человека', ALONE],
    [
      'гость через приложение',
      new SystemCaller(
        { module: 'lessons', kind: 'job', name: 'sync' },
        new GuestCaller(),
      ),
    ],
  ] as const)('%s — ACCESS_DENIED', async (_, caller) => {
    expectErr(await write(caller as never), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('полис ведёт школа: из другого приложения — отказ, раньше чем о цели', async () => {
    const goalId = testUuid('нет цели');
    const res = await write(as(VERA), { goalId }, 'u7-dev');
    const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: SCHOOL });
    stand.expectNothingWritten();
  });

  it('хозяин не назван — откуда угодно', async () => {
    stand.ownerApp = undefined;
    expectOk(await write(as(VERA), {}, 'u7-dev'));
  });

  it('повтор — recorded: false, и когда полис с тех пор отдали другому и закрыли', async () => {
    expectOk(await write());
    stand.ownerApp = 'u7-dev';
    stand.polisClosed = { at: 0 };
    expect(expectOk(await write())).toEqual({ recorded: false });
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('тот же id у другого человека — REPORT_ID_TAKEN', async () => {
    expectOk(await write());
    expectErr(await write(as(LEADER)), 'REPORT_ID_TAKEN');
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('полиса нет, цели нет, цель — проект, стоит не здесь, день поздний', async () => {
    const polisId = testUuid('нет');
    expectErr(await write(as(VERA), { polisId }), 'POLIS_NOT_FOUND');
    const goalId = testUuid('нет цели');
    expectErr(await write(as(VERA), { goalId }), 'PROJECT_NOT_FOUND');
    stand.goal = { ownPolisId: testUuid('team') };
    expectErr(await write(), 'PROJECT_HAS_OWN_POLIS');
    stand.goal = { polisId: testUuid('elsewhere') };
    expectErr(await write(), 'REPORT_GOAL_ELSEWHERE');
    stand.goal = {};
    stand.polisClosed = { at: Date.UTC(2027, 0, 8) };
    expectErr(await write(), 'REPORT_DAY_LATE');
    stand.expectNothingWritten();
  });

  it('чужой труд назвать нечем, строк о людях нет — INPUT_VALIDATION', async () => {
    const people = [{ personId: LEADER, text: 'Помог' }];
    expectErr(await write(as(VERA), { personId: LEADER }), 'INPUT_VALIDATION');
    expectErr(await write(as(VERA), { people }), 'INPUT_VALIDATION');
  });
});
