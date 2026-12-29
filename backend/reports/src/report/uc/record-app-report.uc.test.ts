import { beforeEach, describe, expect, it } from 'bun:test';
import type { Trace } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { RecordAppReportUc } from './record-app-report.uc';
import {
  ALIEN,
  ALONE,
  behind,
  fromApp,
  GOAL,
  LEADER,
  POLIS,
  REPORT,
  ReportUcStand,
  SCHOOL,
  T0,
  VERA,
} from './report-uc.fixture';

// Правила дня и цели держит домен; здесь — кто вправе, повтор и порядок отказов.

let stand: ReportUcStand;
beforeEach(() => {
  stand = new ReportUcStand();
});

const said = {
  ...{ reportId: REPORT, polisId: POLIS, goalId: GOAL, day: '2027-01-10' },
  ...{ personId: ALIEN, text: 'Сдала макет' },
};
const { personId: _, ...common } = said;

/** Кто зовёт: приложение и след его подписи. */
type How = { readonly caller?: typeof ALONE; readonly trace?: Trace };

const record = (
  input: object = {},
  { caller = ALONE, trace = fromApp(SCHOOL) }: How = {},
) =>
  new RecordAppReportUc(stand.deps, stand.module).handle(
    { ...said, ...input } as never,
    caller,
    trace,
  );
const recordCommon = (input: object = {}) =>
  new RecordAppReportUc(stand.deps, stand.module).handle(
    { ...common, ...input } as never,
    ALONE,
    fromApp(SCHOOL),
  );

describe('RecordAppReportUc', () => {
  it('хозяин о человеке, даже постороннем: труд — его, записало приложение', async () => {
    expect(expectOk(await record())).toEqual({ recorded: true });
    const { polisId, goalId, day, personId, app, at, words, ...rest } =
      stand.stored();
    expect({ polisId, goalId, day, personId, app, at, words }).toEqual({
      ...{ polisId: POLIS, goalId: GOAL, day: '2027-01-10', at: T0 },
      ...{ personId: ALIEN, app: SCHOOL },
      words: { text: 'Сдала макет', at: T0 },
    });
    expect(rest).not.toHaveProperty('by');
    expect(stand.ctx.published).toEqual([]);
  });

  it('общий со строками; к самому полису — «Проекты» не спрошены', async () => {
    const people = [
      { personId: VERA, text: 'Макет' },
      { personId: ALIEN, text: 'Вёрстка' },
    ];
    expectOk(await recordCommon({ goalId: undefined, people }));
    const row = stand.stored();
    expect(row.words).toEqual({ text: 'Сдала макет', people, at: T0 });
    expect(row).not.toHaveProperty('personId');
    expect(row).not.toHaveProperty('goalId');
    expect(stand.projects.received).toEqual([]);
  });

  it('то же ещё раз — recorded: false, записи второй нет; и когда цель с тех пор закрыли', async () => {
    expectOk(await record());
    stand.goal = { closed: { at: 0 } };
    stand.polisClosed = { at: 0 };
    const asked = stand.projects.received.length;
    expect(expectOk(await record())).toEqual({ recorded: false });
    expect(stand.repo.saved).toHaveLength(1);
    expect(stand.projects.received).toHaveLength(asked);
  });

  it('тот же id, а слова другие — REPORT_ID_TAKEN, прежние целы', async () => {
    expectOk(await record());
    expectErr(await record({ text: 'Другое' }), 'REPORT_ID_TAKEN');
    expect(stand.stored().words?.text).toBe('Сдала макет');
  });

  it('О94: минуты общего записаны; повтор с ними — recorded: false, с другими и без них — REPORT_ID_TAKEN', async () => {
    const minutes = 90;
    expectOk(await recordCommon({ minutes }));
    expect(stand.stored().words).toEqual({
      ...{ text: 'Сдала макет', minutes, at: T0 },
    });
    expect(expectOk(await recordCommon({ minutes }))).toEqual({
      recorded: false,
    });
    expectErr(await recordCommon({ minutes: 60 }), 'REPORT_ID_TAKEN');
    expectErr(await recordCommon(), 'REPORT_ID_TAKEN');
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('О120: id занят неделей, хотя бы и стёртой, — REPORT_ID_TAKEN', async () => {
    stand.seedWeek();
    const { payload } = expectErr(await record(), 'REPORT_ID_TAKEN');
    expect(payload).toEqual({ reportId: REPORT });
    stand.seedWeek({}, (it) => it.erase(T0));
    expectErr(await record(), 'REPORT_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it('стёртый повтором не вернуть — REPORT_ERASED', async () => {
    stand.seed({ goalId: GOAL, personId: ALIEN }, (it) => it.erase(T0));
    expectErr(await record(), 'REPORT_ERASED');
    stand.expectNothingWritten();
  });

  it.each<[string, How]>([
    ['чужое приложение', { trace: fromApp('u7-dev') }],
    ['командная строка', { trace: fromApp('cli') }],
    ['без подписи', { trace: fromApp() }],
    ['за вызовом руководитель', { caller: behind(LEADER) }],
  ])('%s — ACCESS_DENIED, и повтором ответа не узнать', async (_, how) => {
    stand.seed({ goalId: GOAL, personId: ALIEN });
    const { payload } = expectErr(await record({}, how), 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'ownerAlone' });
    stand.expectNothingWritten();
  });

  it('хозяин не назван — ACCESS_DENIED и с подписью, и без', async () => {
    stand.ownerApp = undefined;
    expectErr(await record(), 'ACCESS_DENIED');
    expectErr(await record({}, { trace: fromApp() }), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('полиса нет, цели нет — о них и сказано', async () => {
    const polisId = testUuid('нет');
    const nowhere = expectErr(await record({ polisId }), 'POLIS_NOT_FOUND');
    expect(nowhere.payload).toEqual({ polisId });
    const goalId = testUuid('нет цели');
    expectErr(await record({ goalId }), 'PROJECT_NOT_FOUND');
    stand.expectNothingWritten();
  });

  it('отказы по порядку: свой полис, чужой полис цели, поздний день', async () => {
    const late = { day: '2027-01-20' };
    const elsewhere = testUuid('elsewhere');
    stand.goal = { polisId: elsewhere, ownPolisId: testUuid('team') };
    expectErr(await record(late), 'PROJECT_HAS_OWN_POLIS');
    stand.goal = { polisId: elsewhere };
    const { payload } = expectErr(await record(late), 'REPORT_GOAL_ELSEWHERE');
    expect(payload).toEqual({ polisId: elsewhere });
    stand.goal = {};
    const day = expectErr(await record(late), 'REPORT_DAY_LATE');
    expect(day.payload).toEqual({ latest: '2027-01-12' });
    stand.expectNothingWritten();
  });

  it('день после закрытия — цели или полиса — последний годный', async () => {
    const closed = { at: Date.UTC(2027, 0, 8, 12) };
    stand.goal = { closed };
    expectErr(await record(), 'REPORT_DAY_LATE');
    stand.goal = {};
    stand.polisClosed = closed;
    expectErr(await record(), 'REPORT_DAY_LATE');
    expectOk(await record({ day: '2027-01-09' }));
  });
});

describe('RecordAppReportUc: вход', () => {
  const line = { personId: VERA, text: 'Макет' };
  it.each<[string, object]>([
    ['текст пуст', { text: '  ' }],
    ['текст длиннее 4000', { text: 'я'.repeat(4001) }],
    ['день не день', { day: '2027-02-30' }],
    ['человек назван дважды', { people: [line, { ...line, text: 'Ещё' }] }],
    ['строка длиннее 500', { people: [{ ...line, text: 'я'.repeat(501) }] }],
    ['строка в две строки', { people: [{ ...line, text: 'а\nб' }] }],
    ['строк ни одной', { people: [] }],
    ['незнакомое поле', { mood: 'ok' }],
    ['О93: ноль минут', { minutes: 0 }],
    ['О93: полторы минуты', { minutes: 1.5 }],
    ['О93: минус пять минут', { minutes: -5 }],
    ['О93: больше миллиона минут', { minutes: 1_000_001 }],
  ])('%s — INPUT_VALIDATION', async (_, part) => {
    expectErr(await recordCommon(part), 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });

  it('и человек, и строки о людях — INPUT_VALIDATION', async () => {
    expectErr(await record({ people: [line] }), 'INPUT_VALIDATION');
  });

  it('О109: о человеке 1441 минута — INPUT_VALIDATION, не записано', async () => {
    expectErr(await record({ minutes: 1441 }), 'INPUT_VALIDATION');
    expectErr(await record({ minutes: 0 }), 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });

  it.each([1, 1440])(
    'О109: о человеке %d — записаны; повтор — recorded: false, без них — REPORT_ID_TAKEN',
    async (minutes) => {
      expectOk(await record({ minutes }));
      expect(stand.stored()).toMatchObject({
        ...{ personId: ALIEN, words: { minutes } },
      });
      expect(expectOk(await record({ minutes }))).toEqual({ recorded: false });
      expectErr(await record(), 'REPORT_ID_TAKEN');
    },
  );

  it.each([1, 1_000_000])(
    'предел включён: минут %d — можно',
    async (minutes) => {
      expectOk(await recordCommon({ minutes }));
    },
  );

  it('предел включён: 4000 и 500 — можно', async () => {
    const text = 'я'.repeat(4000);
    const people = [{ ...line, text: 'я'.repeat(500) }];
    expectOk(await recordCommon({ text, people }));
  });
});
