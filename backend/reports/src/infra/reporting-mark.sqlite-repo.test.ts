import { describe, expect, it } from 'bun:test';
import { ReportingMarkAr } from '@polis/domain/reports';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { ReportingMarkRepo } from '../reporting-mark/reporting-mark.repo';
import { ReportingMarkRepoFake } from '../reporting-mark/reporting-mark.repo.fake';
import { DaySummarySqliteRepo } from './day-summary.sqlite-repo';
import { ReportSqliteRepo } from './report.sqlite-repo';
import { ReportingMarkSqliteRepo } from './reporting-mark.sqlite-repo';

const [GOAL, POLIS, ANNA] = [
  testUuid('goal'),
  testUuid('polis'),
  testUuid('anna'),
] as const;
const dir = useTempDir('reporting-mark-repo-');
const file = () => dir().file('reports.db');
const create = (uuid: string) =>
  expectOk(
    ReportingMarkAr.create({ uuid, mark: 'auto' }, { app: 'school' }, 1),
  );

describe('ReportingMarkSqliteRepo', () => {
  it('О88: рядом с отчётами и итогами; их чтению метка не мешает', async () => {
    await new ReportingMarkSqliteRepo(file()).save(create(GOAL));
    expect(await new ReportSqliteRepo(file()).checkRecords()).toBe(0);
    expect(await new DaySummarySqliteRepo(file()).checkRecords()).toBe(0);
    expect(await new ReportingMarkSqliteRepo(file()).checkRecords()).toBe(1);
  });

  const repos: [string, () => ReportingMarkRepo][] = [
    ['база', () => new ReportingMarkSqliteRepo(file())],
    ['фейк', () => new ReportingMarkRepoFake()],
  ];
  it.each(repos)('все, и снятая: %s', async (_, make) => {
    const repo = make();
    expect(await repo.findAll()).toEqual([]);
    for (const id of [GOAL, POLIS]) await repo.save(create(id));
    const saved = await repo.findAll();
    const goal = saved.find(({ uuid }) => uuid === GOAL);
    if (!goal) throw new Error('метки нет');
    expectOk(goal.set(undefined, ANNA, 2));
    await repo.save(goal);
    const all = await repo.findAll();
    expect(
      new Map(all.map(({ uuid, mark, said }) => [uuid, [mark, said]])),
    ).toEqual(
      new Map([
        [GOAL, [undefined, { by: ANNA, app: undefined, at: 2 }]],
        [POLIS, ['auto', { by: undefined, app: 'school', at: 1 }]],
      ]),
    );
  });
});
