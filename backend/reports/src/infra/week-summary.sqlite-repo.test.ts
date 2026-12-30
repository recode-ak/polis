import { describe, expect, it } from 'bun:test';
import { WeekSummaryAr } from '@polis/domain/reports';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { weekIdOf } from '../week-summary/week-id';
import type { WeekSummaryRepo } from '../week-summary/week-summary.repo';
import { WeekSummaryRepoFake } from '../week-summary/week-summary.repo.fake';
import { DaySummarySqliteRepo } from './day-summary.sqlite-repo';
import { WeekSummarySqliteRepo } from './week-summary.sqlite-repo';

// Сжатие и ошибки чтения держит `SqliteRepo`. Здесь — своя таблица рядом с
// итогами дня и выборки по последнему дню недели.

const [START, END] = [Date.UTC(2027, 0, 11), Date.UTC(2027, 0, 18)];
const [POLIS, OTHER] = [testUuid('polis'), testUuid('other')];
const [GOAL, FAR] = [testUuid('goal'), testUuid('far')];
const dir = useTempDir('week-summary-repo-');
const file = () => dir().file('reports.db');

const create = (goalId?: string, to = '2027-01-17', polisId = POLIS) => {
  const about = { polisId, goalId, day: '2027-01-15', at: START };
  const entry = { kind: 'work', id: testUuid('work') } as const;
  return expectOk(
    WeekSummaryAr.create(
      {
        uuid: weekIdOf({ polisId, goalId }, to),
        place: {
          ...{ polisId, goalId, name: 'Место', standing: { total: 5 } },
          kind: goalId ? 'goal' : 'project',
        },
        week: { from: '2027-01-11', to },
        period: { from: START, to: END, timeZone: 'Asia/Oral' },
        report: {
          ...{ made: 'model', text: 'Сделали' },
          blockers: [
            {
              ...{ ...about, topic: 'Чеки', text: 'Нет чека' },
              maybeCleared: { day: '2027-01-16', entry },
            },
            { ...about, text: 'Нет кассы', maybeCleared: { day: to } },
          ],
          ...{ days: [testUuid('day')], weeks: [testUuid('sent')] },
        },
        model: 'm',
      },
      END,
    ),
  );
};

describe.each([
  ['настоящий', () => new WeekSummarySqliteRepo(file())],
  ['фейк', () => new WeekSummaryRepoFake()],
] as const)('WeekSummaryRepo: %s', (_name, make) => {
  it('отчёт читается тем же; второй о той же неделе — конфликт', async () => {
    const repo: WeekSummaryRepo = make();
    const week = create(GOAL);
    await repo.save(week);
    await repo.save(create(FAR));
    const [read, ...more] = await repo.findByIds([week.uuid, testUuid('нет')]);
    expect(read?.snapshot()).toEqual(week.snapshot());
    expect(more).toEqual([]);
    expect((await repo.findById(week.uuid))?.uuid).toBe(week.uuid);
    await expect(repo.save(create(GOAL))).rejects.toBeInstanceOf(
      VersionConflict,
    );
  });

  it('цель передали в другой полис — неделя та же: id от места не меняется', async () => {
    const repo: WeekSummaryRepo = make();
    await repo.save(create(GOAL));
    const moved = create(GOAL, '2027-01-17', OTHER);
    await expect(repo.save(moved)).rejects.toBeInstanceOf(VersionConflict);
  });

  it('по полисам и по целям — с последним днём в этих пределах, от ранних', async () => {
    const repo: WeekSummaryRepo = make();
    for (const week of [
      ...[create(GOAL, '2027-01-24'), create(GOAL), create()],
      create(FAR, '2027-01-17', OTHER),
    ]) {
      await repo.save(week);
    }
    const seen = (weeks: WeekSummaryAr[]) =>
      weeks.map(({ place, to }) => `${place.goalId ?? place.polisId} ${to}`);
    const [first, last] = ['2027-01-17', '2027-01-24'];
    const ofPolis = seen(await repo.findByPolises([POLIS], first, last));
    expect(ofPolis.toSorted()).toEqual(
      [`${GOAL} ${first}`, `${GOAL} ${last}`, `${POLIS} ${first}`].toSorted(),
    );
    expect(ofPolis.at(-1)).toBe(`${GOAL} ${last}`);
    expect(await repo.findByPolises([POLIS, OTHER], first, first)).toHaveLength(
      3,
    );
    expect(seen(await repo.findByGoals([GOAL], first, last))).toEqual([
      ...[`${GOAL} ${first}`, `${GOAL} ${last}`],
    ]);
    expect(await repo.findByGoals([GOAL, FAR], first, first)).toHaveLength(2);
    expect(await repo.findByGoals([], first, last)).toEqual([]);
    expect(
      await repo.findByPolises([POLIS], '2027-01-18', '2027-01-23'),
    ).toEqual([]);
  });
});

it.each([
  ['настоящий', () => new WeekSummarySqliteRepo(file())],
  ['фейк', () => new WeekSummaryRepoFake()],
] as const)(
  'последняя неделя каждого места до этого дня: %s',
  async (_name, make) => {
    const repo: WeekSummaryRepo = make();
    const [older, last, next] = ['2027-01-10', '2027-01-17', '2027-01-24'];
    for (const week of [
      ...[create(GOAL, older), create(GOAL, last), create(GOAL, next)],
      ...[create(undefined, older), create(FAR, older, OTHER)],
      ...[create(undefined, older, OTHER), create(undefined, last, OTHER)],
    ]) {
      await repo.save(week);
    }
    const latest = async (...about: Parameters<typeof repo.findLatest>) =>
      (await repo.findLatest(...about))
        .map(({ place, to }) => [place.goalId ?? place.polisId, to].join(' '))
        .toSorted();
    expect(await latest([POLIS, OTHER], [GOAL, FAR], next)).toEqual(
      [
        ...[`${GOAL} ${last}`, `${FAR} ${older}`],
        ...[`${POLIS} ${older}`, `${OTHER} ${last}`],
      ].toSorted(),
    );
    expect(await latest([POLIS], [], next)).toEqual([`${POLIS} ${older}`]);
    expect(await latest([POLIS], [GOAL], older)).toEqual([]);
  },
);

it('рядом с итогами дня, в одном файле: каждый читает своё', async () => {
  await new WeekSummarySqliteRepo(file()).save(create());
  expect(await new WeekSummarySqliteRepo(file()).checkRecords()).toBe(1);
  expect(await new DaySummarySqliteRepo(file()).checkRecords()).toBe(0);
});
