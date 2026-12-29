import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { EraseReportUc } from '../../report/uc/erase-report.uc';
import {
  ALONE,
  as,
  behind,
  fromApp,
  GOAL,
  LEADER,
  REPORT,
  ReportUcStand,
  SCHOOL,
  T0,
  T1,
  VERA,
} from '../../report/uc/report-uc.fixture';
import { ReviseReportUc } from '../../report/uc/revise-report.uc';

// О123: присланную неделю правят и стирают те же операции, что и отчёт о дне.

let stand: ReportUcStand;
beforeEach(() => {
  stand = new ReportUcStand();
  stand.ctx.setNow(T1);
});

type Caller = Parameters<ReviseReportUc['handle']>[1];
type Who = readonly [caller: Caller, app?: string];

const school: Who = [ALONE, SCHOOL];
const revise = ([caller, app]: Who, input: object = {}) =>
  new ReviseReportUc(stand.deps, stand.module).handle(
    { reportId: REPORT, text: 'Приняли', ...input } as never,
    caller,
    fromApp(app),
  );
const erase = ([caller, app]: Who) =>
  new EraseReportUc(stand.deps, stand.module).handle(
    { reportId: REPORT },
    caller,
    fromApp(app),
  );

it('записавшее исправило: прежние слова рядом, полис и цель не спрошены', async () => {
  stand.ownerApp = 'u7-dev';
  stand.seedWeek();
  expect(expectOk(await revise(school))).toEqual({});
  expect(stand.storedWeek().words).toEqual({
    ...{ text: 'Приняли', at: T1 },
    previous: [{ text: 'Сдала макет', at: T0 }],
  });
  expect(stand.repo.saved).toEqual([]);
  expect(stand.ctx.published).toEqual([]);
  expect(stand.polis.received).toEqual([]);
  expect(stand.projects.received).toEqual([]);
});

it('записавшее стёрло: след без слов; повтор — успех, второй записи нет', async () => {
  stand.seedWeek();
  expect(expectOk(await erase(school))).toEqual({});
  const row = stand.storedWeek();
  expect(row).toMatchObject({ app: SCHOOL, erasedAt: T1 });
  expect(row).not.toHaveProperty('words');
  expect(expectOk(await erase(school))).toEqual({});
  expect(stand.weekRepo.saved).toHaveLength(1);
  expect(stand.repo.saved).toEqual([]);
});

it('стёрта, строки о людях, минуты, те же слова — отказы домена', async () => {
  stand.seedWeek({}, (it) => it.erase(T0));
  expectErr(await revise(school), 'REPORT_ERASED');
  stand.seedWeek();
  const people = [{ personId: VERA, text: 'Макет' }];
  expectErr(await revise(school, { people }), 'REPORT_NOT_SUMMARY');
  expectErr(await revise(school, { minutes: 90 }), 'REPORT_NO_MINUTES');
  const same = { text: 'Сдала макет' };
  expectErr(await revise(school, same), 'REPORT_NOTHING_CHANGED');
  stand.expectNothingWritten();
});

describe.each([
  ['исправить', revise],
  ['стереть', erase],
] as const)('кто не вправе: %s', (_name, amend) => {
  it.each<[string, Who]>([
    ['другое приложение', [ALONE, 'u7-dev']],
    ['без подписи', [ALONE]],
    ['организатор', [as(LEADER), SCHOOL]],
    ['человек, о котором она', [as(VERA), SCHOOL]],
    ['он же через школу', [behind(VERA), SCHOOL]],
  ])('%s — ACCESS_DENIED', async (_, who) => {
    stand.seedWeek({ goalId: GOAL, personId: VERA });
    const { payload } = expectErr(await amend(who), 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'canAmend' });
    stand.expectNothingWritten();
  });
});
