import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { type ComposedSummary, DaySummaryAr } from '@polis/domain/reports';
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

const told = (name: string, goalId?: string): ComposedSummary => ({
  words: {
    ...{ text: `итог ${name}`, people: [{ personId: testUuid('вера') }] },
    blockers: [
      {
        ...{ polisId: POLIS, goalId, topic: 'Чеки', text: 'Нет чека', at: 1 },
        maybeCleared: { kind: 'work', id: testUuid('work') },
      },
    ],
  },
  ...{ made: 'app', alone: true },
  entered: [{ kind: 'work', id: testUuid('work') }],
});
/** Структура компании: строки проектов бывают только у неё и отдела. */
const deeds: ComposedSummary['deeds'] = {
  ...{ count: 2, goalsTotal: 1, outside: { count: 1 } },
  state: { step: 'started', at: 1, people: [testUuid('вера')] },
  topics: [{ topic: 'Чеки', text: 'Сверили', at: 1, count: 2 }],
  projects: [
    {
      ...{ polisId: OTHER, count: 2, goalsTotal: 1, blockersTotal: 1 },
      goals: [{ goalId: GOAL, state: { step: 'next', at: 0 }, count: 0 }],
    },
  ],
};

const create = (
  name: string,
  to = T0,
  goalId?: string,
  polisId = POLIS,
  about: Partial<ComposedSummary> = {},
) =>
  expectOk(
    DaySummaryAr.create(
      {
        uuid: testUuid(name),
        place: {
          ...{ polisId, goalId, name: 'Место' },
          kind: goalId ? 'goal' : 'project',
        },
        window: { from: to - DAY, to, hour: 5, timeZone: 'Asia/Oral' },
        summary: { ...told(name, goalId), ...about },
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

  it.each([
    ['deeds', { made: 'deeds', words: undefined, deeds }],
    ['none', { made: 'none', words: undefined, entered: [] }],
  ] as const)('новый итог читается тем же: %s', async (_, about) => {
    const summary = create('a', T0, undefined, POLIS, {
      ...{ ...about, entered: [] },
      alone: undefined,
    });
    await new DaySummarySqliteRepo(file()).save(summary);
    const repo = new DaySummarySqliteRepo(file());
    const read = await repo.findById(summary.uuid);
    expect(read?.snapshot()).toEqual(summary.snapshot());
    expect(read?.composed()).toMatchObject({ made: about.made });
  });

  it.each(['model', 'record', 'list', 'app', 'none'] as const)(
    'прежний итог словами читается как записан: %s',
    async (made) => {
      const repo = new DaySummarySqliteRepo(file());
      const summary = create('a');
      await repo.save(summary);
      const { alone: _, ...state } = summary.snapshot();
      const old = {
        ...{ ...state, made },
        words: { text: 'Данных нет', people: [], blockers: [] },
        ...(made === 'model' && { model: 'm' }),
      };
      const db = new Database(file());
      db.query('UPDATE daySummary SET state = ?').run(
        Bun.zstdCompressSync(JSON.stringify(old)),
      );
      db.close();
      const read = await new DaySummarySqliteRepo(file()).findById(old.uuid);
      expect(JSON.parse(JSON.stringify(read?.snapshot()))).toEqual(old);
    },
  );

  it('О103: рядом с итогом без минут, как у v0.21.0, — с минутами: читаются оба', async () => {
    const repo = new DaySummarySqliteRepo(file());
    await repo.save(create('a'));
    await repo.save(create('b', T0, undefined, POLIS, { minutes: 120 }));
    const again = new DaySummarySqliteRepo(file());
    expect(await again.checkRecords()).toBe(2);
    const minutes = async (name: string) =>
      (await again.findById(testUuid(name)))?.view().minutes;
    expect(await minutes('a')).toBeUndefined();
    expect(await minutes('b')).toBe(120);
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

    expect((await repo.findById(testUuid('цель')))?.place.goalId).toBe(GOAL);
    expect(await repo.findById(testUuid('нет'))).toBeUndefined();
    const named = (rows: readonly DaySummaryAr[]) =>
      rows.map(({ uuid }) => uuid).toSorted();
    const uuids = (...names: string[]) => names.map(testUuid).toSorted();
    // День итога — тот, в котором его промежуток начался.
    const [from, to] = ['2027-01-10', '2027-01-12'];
    expect(named(await repo.findByPolis(POLIS, from, to))).toEqual(
      uuids('ранний', 'поздний', 'цель'),
    );
    expect(named(await repo.findByPolis(POLIS, from, from))).toEqual(
      uuids('ранний'),
    );
    expect(named(await repo.findByGoal(GOAL, from, to))).toEqual(uuids('цель'));
    expect(await repo.findByGoal(GOAL, from, from)).toEqual([]);
  });
});
