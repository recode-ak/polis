import { describe, expect, it } from 'bun:test';
import { DaySummaryAr } from '@polis/domain/reports';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import type { DaySummaryRepo } from '../day-summary/day-summary.repo';
import { DaySummaryRepoFake } from '../day-summary/day-summary.repo.fake';
import { DaySummarySqliteRepo } from './day-summary.sqlite-repo';
import { ReportSqliteRepo } from './report.sqlite-repo';

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 11);
const [POLIS, OTHER, GOAL] = [
  testUuid('polis'),
  testUuid('other'),
  testUuid('goal'),
] as const;
const dir = useTempDir('day-summary-repo-');
const file = () => dir().file('reports.db');

const create = (name: string, to = T0, goalId?: string, polisId = POLIS) =>
  expectOk(
    DaySummaryAr.create(
      {
        uuid: testUuid(name),
        place: {
          ...{ polisId, goalId, name: 'Место' },
          kind: goalId ? 'goal' : 'project',
        },
        window: { from: to - DAY, to, hour: 5, timeZone: 'Asia/Oral' },
        summary: {
          ...{ text: `итог ${name}`, made: 'model', people: [] },
          blockers: [
            {
              ...{ polisId, goalId, topic: 'Чеки', text: 'Нет чека', at: 1 },
              maybeCleared: { kind: 'work', id: testUuid('work') },
            },
          ],
          entered: [{ kind: 'work', id: testUuid('work') }],
        },
        model: 'm',
      },
      T0,
    ),
  );

describe('DaySummarySqliteRepo', () => {
  it('итог читается тем же; второй с тем же id — конфликт', async () => {
    const summary = create('a', T0, GOAL);
    await new DaySummarySqliteRepo(file()).save(summary);
    const repo = new DaySummarySqliteRepo(file());
    const [stored] = await repo.findByIds([summary.uuid]);
    expect(stored?.snapshot()).toEqual(summary.snapshot());
    expect(await repo.checkRecords()).toBe(1);
    await expect(repo.save(create('a'))).rejects.toBeInstanceOf(
      VersionConflict,
    );
  });

  it('О54: итоги в базе отчётов чтению отчётов не мешают', async () => {
    await new DaySummarySqliteRepo(file()).save(create('a'));
    expect(await new ReportSqliteRepo(file()).checkRecords()).toBe(0);
  });

  const repos: [string, () => DaySummaryRepo][] = [
    ['база', () => new DaySummarySqliteRepo(file())],
    ['фейк', () => new DaySummaryRepoFake()],
  ];
  it.each(repos)('выборки: %s', async (_, make) => {
    const repo = make();
    for (const summary of [
      create('поздний', T0 + DAY),
      create('ранний', T0),
      create('цель', T0 + 2 * DAY, GOAL),
      create('чужой', T0 + 3 * DAY, undefined, OTHER),
    ]) {
      await repo.save(summary);
    }
    const last = await repo.findLastOfPolis(POLIS);
    expect(last?.uuid).toBe(testUuid('поздний'));
    expect(await repo.findLastOfPolis(GOAL)).toBeUndefined();
    const asked = [testUuid('цель'), testUuid('ранний'), testUuid('нет')];
    const found = await repo.findByIds(asked);
    expect(found.map(({ uuid }) => uuid).toSorted()).toEqual(
      asked.slice(0, 2).toSorted(),
    );
    expect(await repo.findByIds([])).toEqual([]);
  });
});
