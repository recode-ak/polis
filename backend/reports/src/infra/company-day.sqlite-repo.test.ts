import { describe, expect, it } from 'bun:test';
import { CompanyDayAr, ReportAr } from '@polis/domain/reports';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { CompanyDayRepo } from '../company-day/company-day.repo';
import { CompanyDayRepoFake } from '../company-day/company-day.repo.fake';
import { CompanyDaySqliteRepo } from './company-day.sqlite-repo';
import { ReportSqliteRepo } from './report.sqlite-repo';

// Сжатие, стирание и ошибки чтения держит `SqliteRepo`. Здесь — своя таблица
// рядом с отчётами.

const T0 = Date.UTC(2027, 0, 11);
const [COMPANY, ANNA] = [testUuid('company'), testUuid('anna')];
const dir = useTempDir('company-day-repo-');
const file = () => dir().file('reports.db');
const create = (hour = 5) => {
  const day = expectOk(CompanyDayAr.create(COMPANY, T0));
  expectOk(day.setTime({ hour, timeZone: 'Asia/Oral' }, ANNA, T0));
  return day;
};

describe.each([
  ['настоящий', () => new CompanyDaySqliteRepo(file())],
  ['фейк', () => new CompanyDayRepoFake()],
] as const)('CompanyDayRepo: %s', (_name, make) => {
  it('час, докуда собрано и начатое читаются теми же; у другой компании записи нет', async () => {
    const repo: CompanyDayRepo = make();
    expect(await repo.findById(COMPANY)).toBeUndefined();
    await repo.save(create());
    const read = await repo.findById(COMPANY);
    if (!read) throw new Error('час записан');
    const evening = { hour: 19, timeZone: 'Asia/Almaty' };
    expectOk(read.setTime(evening, ANNA, T0 + 1));
    expectOk(read.begin(read.window(T0), T0 + 1));
    await repo.save(read);
    const again = await repo.findById(COMPANY);
    expect(again?.snapshot()).toEqual(read.snapshot());
    expect(await repo.findById(testUuid('other'))).toBeUndefined();
  });

  it('двое назвали разом — второму VersionConflict', async () => {
    const repo: CompanyDayRepo = make();
    await repo.save(create(5));
    await expect(repo.save(create(6))).rejects.toBeInstanceOf(VersionConflict);
    expect((await repo.findById(COMPANY))?.named?.hour).toBe(5);
  });
});

describe('CompanyDaySqliteRepo', () => {
  it('в базе, где уже лежат отчёты: таблица появляется рядом, отчёты целы', async () => {
    const input = {
      ...{ uuid: testUuid('report'), polisId: COMPANY },
      ...{ day: '2027-01-10', text: 'Макет' },
    };
    const report = expectOk(ReportAr.create(input, ANNA, T0));
    await new ReportSqliteRepo(file()).save(report);
    await new CompanyDaySqliteRepo(file()).save(create());
    const repo = new CompanyDaySqliteRepo(file());
    expect(await repo.checkRecords()).toBe(1);
    expect(await new ReportSqliteRepo(file()).checkRecords()).toBe(1);
  });

  it('базы ещё нет — часа нет, и чтение её не заводит', async () => {
    const repo = new CompanyDaySqliteRepo(file());
    expect(await repo.findById(COMPANY)).toBeUndefined();
    expect(await Bun.file(file()).exists()).toBe(false);
  });
});
