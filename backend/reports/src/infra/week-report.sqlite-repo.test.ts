import { describe, expect, it } from 'bun:test';
import { ReportAr, WeekReportAr } from '@polis/domain/reports';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { WeekReportRepo } from '../week-report/week-report.repo';
import { WeekReportRepoFake } from '../week-report/week-report.repo.fake';
import { ReportSqliteRepo } from './report.sqlite-repo';
import { WeekReportSqliteRepo } from './week-report.sqlite-repo';

// Сжатие, стирание и ошибки чтения держит `SqliteRepo`. Здесь — своя таблица
// рядом с отчётами о дне и выборки по последнему дню недели.

const T0 = Date.UTC(2027, 0, 18);
const [POLIS, OTHER] = [testUuid('polis'), testUuid('other')];
const [GOAL, FAR] = [testUuid('goal'), testUuid('far')];
const SCHOOL = { app: 'open-school' } as const;
const dir = useTempDir('week-report-repo-');
const file = () => dir().file('reports.db');

const create = (
  name: string,
  more: Partial<Parameters<typeof WeekReportAr.create>[0]> = {},
  at = T0,
) => {
  const days = { from: '2027-01-04', to: '2027-01-10' };
  const input = { uuid: testUuid(name), polisId: POLIS, ...days, text: name };
  return expectOk(WeekReportAr.create({ ...input, ...more }, SCHOOL, at));
};

describe.each([
  ['настоящий', () => new WeekReportSqliteRepo(file())],
  ['фейк', () => new WeekReportRepoFake()],
] as const)('WeekReportRepo: %s', (_name, make) => {
  it('неделя читается той же, и стёртая; вторая с тем же id — конфликт', async () => {
    const repo: WeekReportRepo = make();
    const week = create('a', { goalId: GOAL, personId: testUuid('vera') });
    await repo.save(week);
    const read = await repo.findById(week.uuid);
    if (!read) throw new Error('неделя записана');
    expect(read.snapshot()).toEqual(week.snapshot());
    await expect(repo.save(create('a'))).rejects.toBeInstanceOf(
      VersionConflict,
    );
    expectOk(read.erase(T0 + 1));
    await repo.save(read);
    const again = await repo.findById(week.uuid);
    expect(again?.snapshot()).toEqual(read.snapshot());
    expect(await repo.findById(testUuid('нет'))).toBeUndefined();
  });

  it('О125: неделя — у своего последнего дня; о потоке две — обе, по порядку записи', async () => {
    const repo: WeekReportRepo = make();
    const saturday = { from: '2027-01-09', to: '2027-01-15' };
    for (const week of [
      create('с субботы', saturday, T0 + 2),
      create('вторая', { goalId: GOAL }, T0 + 9),
      create('первая', { goalId: GOAL }, T0 + 5),
      create('чужая', { polisId: OTHER, goalId: FAR }, T0),
    ]) {
      await repo.save(week);
    }
    const names = (weeks: WeekReportAr[]) =>
      weeks.map((week) => week.snapshot().words?.text);
    const [mon, sun, next] = ['2027-01-04', '2027-01-10', '2027-01-17'];
    const polis = (ids: string[], from: string, to: string) =>
      repo.findByPolises(ids, from, to).then(names);
    expect(await polis([POLIS], mon, sun)).toEqual(['первая', 'вторая']);
    expect(await polis([POLIS], '2027-01-11', next)).toEqual(['с субботы']);
    expect(await polis([POLIS, OTHER], mon, next)).toEqual([
      ...['чужая', 'первая', 'вторая', 'с субботы'],
    ]);
    expect(await polis([], mon, next)).toEqual([]);

    const goal = (ids: string[], from: string, to: string) =>
      repo.findByGoals(ids, from, to).then(names);
    expect(await goal([GOAL], sun, sun)).toEqual(['первая', 'вторая']);
    expect(await goal([GOAL, FAR], mon, next)).toEqual([
      ...['чужая', 'первая', 'вторая'],
    ]);
    expect(await goal([GOAL], mon, '2027-01-09')).toEqual([]);
  });
});

it('рядом с отчётом о дне, в одном файле: каждый читает своё', async () => {
  const input = { uuid: testUuid('день'), polisId: POLIS, day: '2027-01-10' };
  const day = expectOk(ReportAr.create({ ...input, text: 'д' }, SCHOOL, T0));
  await new ReportSqliteRepo(file()).save(day);
  await new WeekReportSqliteRepo(file()).save(create('a'));
  expect(await new ReportSqliteRepo(file()).checkRecords()).toBe(1);
  expect(await new WeekReportSqliteRepo(file()).checkRecords()).toBe(1);
});
