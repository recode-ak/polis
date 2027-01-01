import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { type PlaceDeeds, WeekSummaryAr } from '@polis/domain/reports';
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

const person = testUuid('вера');
/** Всё, что бывает в структуре: негодное поле роняет чтение недели. */
const deeds: PlaceDeeds = {
  state: { step: 'submitted', at: START, people: [person] },
  ...{ current: true, count: 2, goalsTotal: 1 },
  tasks: {
    done: [
      {
        ...{ taskId: testUuid('чек'), text: 'Чек', state: 'done' },
        ...{ personId: person, at: START },
      },
    ],
    open: [
      {
        taskId: testUuid('касса'),
        text: 'Касса',
        state: 'waiting',
        agent: true,
      },
    ],
    ...{ doneTotal: 1, total: 2 },
  },
  topics: [
    { topic: 'Чеки', text: 'Сверили', at: START, count: 2, people: [person] },
  ],
  goals: [
    {
      ...{ goalId: FAR, count: 0, due: '2027-02-01' },
      state: { step: 'accepted', at: START, earlier: true },
      tasks: { doneTotal: 1, total: 2, done: 1 },
    },
    { goalId: GOAL, state: { step: 'next', at: 0 }, count: 0, brief: 'Сдали' },
  ],
  outside: { count: 1, tasks: { done: 1, open: 0 } },
  steps: { submitted: 1 },
  blockers: [
    { polisId: POLIS, goalId: GOAL, text: 'Нет кассы', day: '2027-01-12' },
  ],
};

const create = (
  goalId?: string,
  to = '2027-01-17',
  polisId = POLIS,
  quiet = false,
) =>
  expectOk(
    WeekSummaryAr.create(
      {
        uuid: weekIdOf({ polisId, goalId }, to),
        place: {
          ...{ polisId, goalId, name: 'Место', standing: { total: 5 } },
          kind: goalId ? 'goal' : 'project',
        },
        week: { from: '2027-01-11', to },
        period: { from: START, to: END, timeZone: 'Asia/Oral' },
        ...{ deeds, quiet },
        entered: [{ kind: 'work', id: testUuid('work') }],
      },
      END,
    ),
  );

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

it.each([
  ['настоящий', () => new WeekSummarySqliteRepo(file())],
  ['фейк', () => new WeekSummaryRepoFake()],
] as const)(
  'тихая неделя последней не бывает — берётся та, что до неё: %s',
  async (_name, make) => {
    const repo: WeekSummaryRepo = make();
    const [busy, quiet, still] = ['2027-01-03', '2027-01-10', '2027-01-17'];
    for (const week of [
      ...[create(GOAL, busy), create(undefined, still)],
      ...[quiet, still].map((to) => create(GOAL, to, POLIS, true)),
      create(FAR, quiet, OTHER, true),
    ]) {
      await repo.save(week);
    }
    const found = await repo.findLatest([POLIS], [GOAL, FAR], '2027-01-24');
    const seen = found.map(({ place, to }) => [place.goalId, to]);
    expect(seen).toHaveLength(2);
    expect(seen).toContainEqual([GOAL, busy]);
    expect(seen).toContainEqual([undefined, still]);
    expect(await repo.findByGoals([GOAL], quiet, still)).toHaveLength(2);
  },
);

describe('прежние записи — словами, из итогов дней', () => {
  const words = {
    text: 'Сделали',
    blockers: [
      {
        ...{ polisId: POLIS, goalId: GOAL, topic: 'Чеки', text: 'Нет чека' },
        ...{ at: START, day: '2027-01-15' },
        maybeCleared: {
          day: '2027-01-16',
          entry: { kind: 'work', id: testUuid('work') },
        },
      },
      { polisId: POLIS, text: 'Нет кассы', at: START, day: '2027-01-15' },
    ],
  };
  it.each(['model', 'day', 'list'] as const)(
    '%s читается как лежит',
    async (made) => {
      const repo = new WeekSummarySqliteRepo(file());
      const week = create(GOAL);
      await repo.save(week);
      const { deeds: _, entered: _entered, ...rest } = week.snapshot();
      const old = {
        ...{ ...rest, made, words, weeks: [testUuid('sent')] },
        ...(made === 'model' && { model: 'm' }),
        days: [testUuid('day')],
      };
      const db = new Database(file());
      db.query('UPDATE weekSummary SET state = ?').run(
        Bun.zstdCompressSync(JSON.stringify(old)),
      );
      db.close();
      const read = await new WeekSummarySqliteRepo(file()).findById(week.uuid);
      expect(JSON.parse(JSON.stringify(read?.snapshot()))).toEqual(old);
      expect(await repo.checkRecords()).toBe(1);
    },
  );
});

it('рядом с итогами дня, в одном файле: каждый читает своё', async () => {
  await new WeekSummarySqliteRepo(file()).save(create());
  expect(await new WeekSummarySqliteRepo(file()).checkRecords()).toBe(1);
  expect(await new DaySummarySqliteRepo(file()).checkRecords()).toBe(0);
});
