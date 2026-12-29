import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { EraseReportUc } from './erase-report.uc';
import {
  ALIEN,
  ALONE,
  as,
  behind,
  fromApp,
  GONE,
  LEADER,
  REPORT,
  ReportUcStand,
  SCHOOL,
  T0,
  T1,
  VERA,
} from './report-uc.fixture';
import { ReviseReportUc } from './revise-report.uc';

// Правка и стирание: право одно — записавший. Полис и цель не спрашивают:
// обращение к соседу здесь уронило бы тест.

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
    { reportId: REPORT, text: 'Макет приняли', ...input } as never,
    caller,
    fromApp(app),
  );
const erase = ([caller, app]: Who, reportId = REPORT) =>
  new EraseReportUc(stand.deps, stand.module).handle(
    { reportId },
    caller,
    fromApp(app),
  );

const expectNobodyAsked = (): void => {
  expect(stand.polis.received).toEqual([]);
  expect(stand.projects.received).toEqual([]);
};

describe('ReviseReportUc', () => {
  it('приложение исправляет своё: прежние слова рядом, событий нет', async () => {
    stand.seed();
    expect(expectOk(await revise(school))).toEqual({});
    expect(stand.stored().words).toEqual({
      ...{ text: 'Макет приняли', at: T1 },
      previous: [{ text: 'Сдала макет', at: T0 }],
    });
    expect(stand.ctx.published).toEqual([]);
    expectNobodyAsked();
  });

  it('строки общего отчёта меняются вместе с текстом', async () => {
    stand.seed();
    const people = [{ personId: VERA, text: 'Макет' }];
    expectOk(await revise(school, { people }));
    expect(stand.stored().words?.people).toEqual(people);
  });

  it('О95: минуты добавляют к тем же словам; не назвали — их больше нет', async () => {
    stand.seed();
    const text = 'Сдала макет';
    expectOk(await revise(school, { text, minutes: 90 }));
    expect(stand.stored().words).toEqual({
      ...{ text, minutes: 90, at: T1 },
      previous: [{ text, at: T0 }],
    });
    expectOk(await revise(school, { text }));
    expect(stand.stored().words).not.toHaveProperty('minutes');
  });

  it('О96: минуты в отчёте о человеке и от человека — REPORT_NO_MINUTES, не записано', async () => {
    stand.seed({ personId: VERA });
    expectErr(await revise(school, { minutes: 90 }), 'REPORT_NO_MINUTES');
    stand.seed({ personId: VERA, by: VERA });
    expectErr(await revise([as(VERA)], { minutes: 90 }), 'REPORT_NO_MINUTES');
    stand.expectNothingWritten();
  });

  it('стёрт, об одном человеке, те же слова — отказы домена, не записано', async () => {
    stand.seed({}, (it) => it.erase(T0));
    expectErr(await revise(school), 'REPORT_ERASED');
    stand.seed({ personId: VERA });
    const people = [{ personId: VERA, text: 'Макет' }];
    expectErr(await revise(school, { people }), 'REPORT_NOT_SUMMARY');
    const same = { text: 'Сдала макет' };
    expectErr(await revise(school, same), 'REPORT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it.each<[string, object]>([
    ['пусто', { text: ' ' }],
    ['длиннее 4000', { text: 'я'.repeat(4001) }],
    ['строк ни одной', { people: [] }],
    ['О93: ноль минут', { minutes: 0 }],
    ['О93: больше миллиона минут', { minutes: 1_000_001 }],
  ])('%s — INPUT_VALIDATION', async (_, input) => {
    stand.seed();
    expectErr(await revise(school, input), 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });
});

describe('EraseReportUc', () => {
  it('слов нет, след есть, событий нет; повтор — успех, миг прежний', async () => {
    stand.seed({ personId: VERA }, (it) => it.revise({ text: 'Приняли' }, T0));
    expect(expectOk(await erase(school))).toEqual({});
    const row = stand.stored();
    expect(row).toMatchObject({ personId: VERA, app: SCHOOL, erasedAt: T1 });
    expect(row).not.toHaveProperty('words');

    stand.ctx.setNow(T1 + 1);
    expect(expectOk(await erase(school))).toEqual({});
    expect(stand.stored()).toEqual(row);
    expect(stand.repo.saved).toHaveLength(1);
    expect(stand.ctx.published).toEqual([]);
    expectNobodyAsked();
  });
});

describe.each([
  ['исправить', revise],
  ['стереть', erase],
] as const)('кто вправе: %s', (_name, amend) => {
  const guest = new SystemCaller(
    { module: 'lessons', kind: 'job', name: 'sync' },
    new GuestCaller(),
  ) as Caller;

  it('отчёта нет — REPORT_NOT_FOUND', async () => {
    const { payload } = expectErr(await amend(school), 'REPORT_NOT_FOUND');
    expect(payload).toEqual({ reportId: REPORT });
  });

  it('человек — свой, откуда угодно, хотя бы и вышел', async () => {
    for (const who of [
      [as(GONE), 'u7-dev'],
      [behind(GONE), SCHOOL],
      [as(GONE)],
    ] satisfies Who[]) {
      stand.seed({ personId: GONE, by: GONE });
      expectOk(await amend(who));
    }
    expectNobodyAsked();
  });

  it.each<[string, Who]>([
    ['организатор', [as(LEADER), SCHOOL]],
    ['посторонний', [as(ALIEN), SCHOOL]],
    ['школа, без человека', [ALONE, SCHOOL]],
    ['без подписи и без человека', [ALONE]],
    ['гость через школу', [guest, SCHOOL]],
  ])('отчёт человека — %s: ACCESS_DENIED', async (_, who) => {
    stand.seed({ personId: VERA, by: VERA });
    const { payload } = expectErr(await amend(who), 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'canAmend' });
    stand.expectNothingWritten();
  });

  it.each<[string, Who]>([
    ['сам этот человек', [as(VERA), SCHOOL]],
    ['он же через школу', [behind(VERA), SCHOOL]],
    ['другое приложение', [ALONE, 'u7-dev']],
    ['командная строка', [ALONE, 'cli']],
    ['без подписи', [ALONE]],
  ])('отчёт школы о Вере — %s: ACCESS_DENIED', async (_, who) => {
    stand.seed({ personId: VERA });
    expectErr(await amend(who), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('полис с тех пор ведёт другое приложение и закрыт — записавшее вправе', async () => {
    stand.ownerApp = 'u7-dev';
    stand.polisClosed = { at: 0 };
    stand.seed();
    expectOk(await amend(school));
  });
});

it('чужой id — не найден и у стирания', async () => {
  stand.seed();
  const other = testUuid('другой');
  expectErr(await erase(school, other), 'REPORT_NOT_FOUND');
});
