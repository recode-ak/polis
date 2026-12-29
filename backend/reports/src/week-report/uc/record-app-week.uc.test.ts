import { beforeEach, describe, expect, it } from 'bun:test';
import type { Trace } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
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
} from '../../report/uc/report-uc.fixture';
import { RecordAppWeekUc } from './record-app-week.uc';

// Правила дней и цели держит домен; здесь — кто вправе, повтор и порядок отказов.

let stand: ReportUcStand;
beforeEach(() => {
  stand = new ReportUcStand();
});

const said = {
  ...{ reportId: REPORT, polisId: POLIS, goalId: GOAL, personId: ALIEN },
  ...{ from: '2027-01-04', to: '2027-01-10', text: 'Сдала макет' },
};

/** Кто зовёт: приложение и след его подписи. */
type How = { readonly caller?: typeof ALONE; readonly trace?: Trace };

const record = (
  input: object = {},
  { caller = ALONE, trace = fromApp(SCHOOL) }: How = {},
) =>
  new RecordAppWeekUc(stand.deps, stand.module).handle(
    { ...said, ...input } as never,
    caller,
    trace,
  );

describe('RecordAppWeekUc', () => {
  it('хозяин о человеке, даже постороннем: записало приложение, событий нет', async () => {
    expect(expectOk(await record())).toEqual({ recorded: true });
    const { reportId: _, text, ...place } = said;
    expect(stand.storedWeek()).toMatchObject({
      ...{ ...place, app: SCHOOL, at: T0, words: { text, at: T0 } },
    });
    expect(stand.repo.saved).toEqual([]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('к самому полису — «Проекты» не спрошены', async () => {
    expectOk(await record({ goalId: undefined, personId: undefined }));
    const row = stand.storedWeek();
    expect(row).not.toHaveProperty('goalId');
    expect(row).not.toHaveProperty('personId');
    expect(stand.projects.received).toEqual([]);
  });

  it('О120: то же ещё раз — recorded: false, и когда дело с тех пор закрыли', async () => {
    expectOk(await record());
    stand.goal = { closed: { at: 0 } };
    stand.polisClosed = { at: 0 };
    const asked = stand.projects.received.length;
    expect(expectOk(await record())).toEqual({ recorded: false });
    expect(stand.weekRepo.saved).toHaveLength(1);
    expect(stand.projects.received).toHaveLength(asked);
  });

  it('О120: другой текст, другие дни — REPORT_ID_TAKEN, прежняя цела', async () => {
    expectOk(await record());
    for (const other of [{ text: 'Другое' }, { from: '2027-01-05' }]) {
      const { payload } = expectErr(await record(other), 'REPORT_ID_TAKEN');
      expect(payload).toEqual({ reportId: REPORT });
    }
    expect(stand.storedWeek().words?.text).toBe('Сдала макет');
  });

  it('О120: id занят отчётом о дне, хотя бы и стёртым, — REPORT_ID_TAKEN', async () => {
    stand.seed();
    expectErr(await record(), 'REPORT_ID_TAKEN');
    stand.seed({}, (it) => it.erase(T0));
    expectErr(await record(), 'REPORT_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it('О123: стёртую шлют снова — REPORT_ERASED', async () => {
    stand.seedWeek({ goalId: GOAL, personId: ALIEN }, (it) => it.erase(T0));
    expectErr(await record(), 'REPORT_ERASED');
    stand.expectNothingWritten();
  });

  it.each<[string, How]>([
    ['чужое приложение', { trace: fromApp('u7-dev') }],
    ['командная строка', { trace: fromApp('cli') }],
    ['без подписи', { trace: fromApp() }],
    ['за вызовом руководитель', { caller: behind(LEADER) }],
  ])(
    'О121: %s — ACCESS_DENIED, и повтором ответа не узнать',
    async (_, how) => {
      stand.seedWeek({ goalId: GOAL, personId: ALIEN });
      const { payload } = expectErr(await record({}, how), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'ownerAlone' });
      stand.expectNothingWritten();
    },
  );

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

  it('О121: отказы по порядку — свой полис, чужой полис цели, поздний день', async () => {
    const late = { to: '2027-01-17' };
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

  it('О122: дело закрыли в среду — неделя с понедельника по воскресенье записана', async () => {
    const closed = { at: Date.UTC(2027, 0, 6, 12) };
    stand.goal = { closed };
    expectOk(await record());
    stand.polisClosed = closed;
    const reportId = testUuid('поздняя');
    const next = { reportId, from: '2027-01-08', to: '2027-01-10' };
    const { payload } = expectErr(await record(next), 'REPORT_DAY_LATE');
    expect(payload).toEqual({ latest: '2027-01-07' });
  });
});

describe('RecordAppWeekUc: вход', () => {
  it.each<[string, object]>([
    ['О121: человек без цели', { goalId: undefined }],
    ['последний день раньше первого', { to: '2027-01-03' }],
    ['день не день', { from: '2027-02-30' }],
    ['текст пуст', { text: '  ' }],
    ['текст длиннее 4000', { text: 'я'.repeat(4001) }],
    ['строки о людях', { people: [{ personId: VERA, text: 'Макет' }] }],
    ['минуты', { minutes: 90 }],
  ])('%s — INPUT_VALIDATION', async (_, part) => {
    expectErr(await record(part), 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });

  it('предел включён: 4000 знаков; неделя в один день — можно', async () => {
    const text = 'я'.repeat(4000);
    expectOk(await record({ text, from: said.to }));
  });
});
