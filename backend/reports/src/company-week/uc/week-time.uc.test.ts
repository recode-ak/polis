import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  COMPANY,
  DEPARTMENT,
  LEADER,
  MEMBER,
  NESTED,
  NESTED_PROJECT,
  PROJECT,
  T0,
} from '../../company-day/uc/company-day-uc.fixture';
import { ALONE, as, behind } from '../../report/uc/report-uc.fixture';
import { CompanyWeekUcStand, FRIDAY_9 } from './company-week-uc.fixture';

const at = (moment: string) => Date.parse(`${moment}+05:00`);
const USUAL_WEEK = {
  ...{ from: '2027-01-11', to: '2027-01-17' },
  gatherAt: at('2027-01-18T09:00'),
};
const FRIDAY_WEEK = {
  ...{ from: '2027-01-11', to: '2027-01-14' },
  gatherAt: at('2027-01-15T09:00'),
};
let stand: CompanyWeekUcStand;
beforeEach(() => {
  stand = new CompanyWeekUcStand();
});

describe('getWeekTime', () => {
  it('О114: не называли — понедельник, 9:00; named нет, чтение ничего не пишет', async () => {
    expect(expectOk(await stand.getWeek())).toStrictEqual({
      company: { polisId: COMPANY, name: 'Мастерская' },
      ...{ weekday: 1, hour: 9, timeZone: 'Asia/Oral', week: USUAL_WEEK },
    });
    expect(stand.weeks.saved).toEqual([]);
  });

  it('назвали — кто, когда и какая неделя вышла; ответ действия тот же', async () => {
    const set = expectOk(await stand.setWeek());
    expect(set).toStrictEqual({ week: FRIDAY_WEEK });
    expect(expectOk(await stand.getWeek())).toStrictEqual({
      company: { polisId: COMPANY, name: 'Мастерская' },
      ...{ ...FRIDAY_9, timeZone: 'Asia/Oral', week: FRIDAY_WEEK },
      named: { by: { personId: LEADER, name: 'Анна' }, at: T0 },
    });
  });

  it('О116: час и пояс — от итога дня: сдвинули его, неделя ждёт', async () => {
    expectOk(await stand.set({ hour: 10, timeZone: 'Europe/Berlin' }));
    const { timeZone, week } = expectOk(await stand.getWeek());
    expect(timeZone).toBe('Europe/Berlin');
    const gatherAt = Date.parse('2027-01-18T10:00+01:00');
    expect(week).toEqual({ ...USUAL_WEEK, gatherAt });
  });

  it('О119: у всего внутри — неделя компании; у вложенной компании — своя', async () => {
    expectOk(await stand.setWeek());
    for (const polisId of [DEPARTMENT, PROJECT]) {
      expect(expectOk(await stand.getWeek(polisId))).toMatchObject({
        ...{ company: { polisId: COMPANY }, week: FRIDAY_WEEK },
      });
    }
    for (const polisId of [NESTED, NESTED_PROJECT]) {
      const time = expectOk(await stand.getWeek(polisId));
      const company = { polisId: NESTED, name: 'Школа' };
      expect(time).toMatchObject({ company, week: USUAL_WEEK });
      expect(time).not.toHaveProperty('named');
    }
  });

  it('сервис людей молчит — расписание есть, назвавший без имени', async () => {
    expectOk(await stand.setWeek());
    stand.silence();
    const { named } = expectOk(await stand.getWeek());
    expect(named).toStrictEqual({ by: { personId: LEADER }, at: T0 });
  });

  it('полиса нет — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('no');
    const res = await stand.getWeek(polisId);
    expect(expectErr(res, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
  });
});

describe('setWeekTime', () => {
  const expectNothingWritten = () => expect(stand.weeks.saved).toEqual([]);

  it('человек через приложение — назвал он; событий нет', async () => {
    expectOk(await stand.setWeek({}, behind(LEADER)));
    expect(stand.weeks.restoredOrThrow(COMPANY).named?.by).toBe(LEADER);
    expect(stand.ctx.published).toEqual([]);
  });

  it('вернули обычное — неделя обычная, назвавшего нет', async () => {
    expectOk(await stand.setWeek());
    const { week } = expectOk(await stand.setWeek({ time: null }));
    expect(week).toEqual(USUAL_WEEK);
    expect(expectOk(await stand.getWeek())).not.toHaveProperty('named');
  });

  it('последний день — по часу дня этой компании: в 5:00 четверг, в 10:00 среда', async () => {
    expectOk(await stand.set({ hour: 10 }));
    const { week } = expectOk(await stand.setWeek());
    expect(week).toEqual({ ...FRIDAY_WEEK, to: '2027-01-13' });
  });

  it.each([
    ['член, не организатор', as(MEMBER), 'ACCESS_DENIED'],
    ['посторонний', as(testUuid('alien')), 'ACCESS_DENIED'],
    ['приложение без человека', ALONE, 'ACCESS_DENIED'],
    ['гость', new GuestCaller(), 'UNAUTHORIZED'],
  ] as const)('О117: %s — отказ', async (_, caller, code) => {
    expectErr(await stand.setWeek({}, caller), code);
    expectNothingWritten();
  });

  it.each([
    ['подразделение', DEPARTMENT],
    ['проект', PROJECT],
  ])('О117: %s — COMPANY_WEEK_NOT_COMPANY', async (_, polisId) => {
    expectErr(await stand.setWeek({ polisId }), 'COMPANY_WEEK_NOT_COMPANY');
    expectNothingWritten();
  });

  it('О117: чужое приложение и без подписи — POLIS_OWNER_APP_OTHER; хозяин и команда — можно', async () => {
    stand.ownerApp = 'open-school';
    for (const app of ['u7-dev', undefined]) {
      const res = await stand.setWeek({}, as(LEADER), app);
      const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
      expect(payload).toEqual({ ownerApp: 'open-school' });
    }
    expectNothingWritten();
    expectOk(await stand.setWeek({}, as(LEADER), 'open-school'));
    expectOk(await stand.setWeek({ time: null }, as(LEADER), 'cli'));
  });

  it('О117: такое уже стоит — COMPANY_WEEK_TIME_SAME', async () => {
    const same = 'COMPANY_WEEK_TIME_SAME';
    expectErr(await stand.setWeek({ time: null }), same);
    expectOk(await stand.setWeek());
    expectErr(await stand.setWeek(), same);
    expect(stand.weeks.saved).toHaveLength(1);
  });

  it('О117: полиса нет, компания закрыта', async () => {
    const polisId = testUuid('no');
    expectErr(await stand.setWeek({ polisId }), 'POLIS_NOT_FOUND');
    stand.closed = true;
    expectErr(await stand.setWeek(), 'POLIS_CLOSED');
    expectNothingWritten();
  });

  it.each([
    ['день 0', { time: { weekday: 0, hour: 9 } }],
    ['день 8', { time: { weekday: 8, hour: 9 } }],
    ['час 24', { time: { weekday: 1, hour: 24 } }],
    ['часа нет', { time: { weekday: 1 } }],
    ['с поясом', { time: { ...FRIDAY_9, timeZone: 'Asia/Oral' } }],
    ['не сказано, что вернуть', { time: undefined }],
  ])('%s — INPUT_VALIDATION', async (_, input) => {
    expectErr(await stand.setWeek(input), 'INPUT_VALIDATION');
  });
});
