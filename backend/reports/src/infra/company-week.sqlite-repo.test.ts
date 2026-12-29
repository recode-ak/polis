import { describe, expect, it } from 'bun:test';
import { CompanyDayAr, CompanyWeekAr } from '@polis/domain/reports';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { CompanyWeekRepo } from '../company-week/company-week.repo';
import { CompanyWeekRepoFake } from '../company-week/company-week.repo.fake';
import { CompanyDaySqliteRepo } from './company-day.sqlite-repo';
import { CompanyWeekSqliteRepo } from './company-week.sqlite-repo';

// Сжатие, стирание и ошибки чтения держит `SqliteRepo`. Здесь — своя таблица
// рядом с отчётами и часом дня.

const T0 = Date.UTC(2027, 0, 13);
const DAY = { hour: 5, timeZone: 'Asia/Oral' };
const [COMPANY, ANNA] = [testUuid('company'), testUuid('anna')];
const dir = useTempDir('company-week-repo-');
const file = () => dir().file('reports.db');
const create = (weekday = 5) => {
  const week = expectOk(CompanyWeekAr.create(COMPANY, T0, DAY));
  expectOk(week.setTime({ weekday, hour: 9 }, ANNA, T0, DAY));
  return week;
};

describe.each([
  ['настоящий', () => new CompanyWeekSqliteRepo(file())],
  ['фейк', () => new CompanyWeekRepoFake()],
] as const)('CompanyWeekRepo: %s', (_name, make) => {
  it('правила, названное и начатая читаются теми же; у другой компании записи нет', async () => {
    const repo: CompanyWeekRepo = make();
    expect(await repo.findById(COMPANY)).toBeUndefined();
    await repo.save(create());
    const read = await repo.findById(COMPANY);
    if (!read) throw new Error('расписание записано');
    const friday = Date.UTC(2027, 0, 15, 4);
    expectOk(read.begin(friday, DAY));
    expect(read.isStarted).toBe(true);
    await repo.save(read);
    const again = await repo.findById(COMPANY);
    expect(again?.snapshot()).toEqual(read.snapshot());
    expect(await repo.findById(testUuid('other'))).toBeUndefined();
  });

  it('двое назвали разом — второму VersionConflict', async () => {
    const repo: CompanyWeekRepo = make();
    await repo.save(create(5));
    await expect(repo.save(create(6))).rejects.toBeInstanceOf(VersionConflict);
    expect((await repo.findById(COMPANY))?.named?.weekday).toBe(5);
  });
});

describe('CompanyWeekSqliteRepo', () => {
  it('в базе, где уже лежит час дня: таблица появляется рядом, час цел', async () => {
    const day = expectOk(CompanyDayAr.create(COMPANY, T0));
    await new CompanyDaySqliteRepo(file()).save(day);
    await new CompanyWeekSqliteRepo(file()).save(create());
    const repo = new CompanyWeekSqliteRepo(file());
    expect(await repo.checkRecords()).toBe(1);
    expect(await new CompanyDaySqliteRepo(file()).checkRecords()).toBe(1);
  });

  it('базы ещё нет — расписания нет, и чтение её не заводит', async () => {
    const repo = new CompanyWeekSqliteRepo(file());
    expect(await repo.findById(COMPANY)).toBeUndefined();
    expect(await Bun.file(file()).exists()).toBe(false);
  });
});
