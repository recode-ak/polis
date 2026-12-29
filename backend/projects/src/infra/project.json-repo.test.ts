import { expect, it } from 'bun:test';
import { ProjectAr, type ProjectArDef } from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, RepoContract, testUuid, useTempDir } from 'dmg-core/testing';
import type { ProjectRepo } from '../project/project.repo';
import { ProjectRepoFake } from '../project/project.repo.fake';
import { ProjectJsonRepo } from './project.json-repo';

type ProjectRow = StateOf<typeof ProjectArDef>;

const LEADER = testUuid('nurbolat');
const T0 = Date.UTC(2026, 11, 23);
const [U1, U2, U3] = [testUuid(1), testUuid(2), testUuid(3)];
const [POLIS, OTHER] = [testUuid('polis'), testUuid('other')];

const create = (uuid: string, polisId = POLIS, ownPolisId?: string) =>
  expectOk(
    ProjectAr.create(
      {
        uuid,
        polisId,
        name: 'open-polis',
        result: 'Работает',
        managerId: LEADER,
        ownPolisId,
      },
      LEADER,
      T0,
    ),
  );

new RepoContract<ProjectAr, ProjectRow, ProjectRepo>({
  name: 'ProjectJsonRepo',
  real: (path) => new ProjectJsonRepo(path),
  fake: () => new ProjectRepoFake(),
  sample: (uuid) => create(uuid),
  restore: ProjectAr.restore,
  queries: [
    {
      name: 'findAll: проекты всех компаний',
      rows: [create(U1), create(U2, OTHER)].map((project) =>
        project.snapshot(),
      ),
      ask: (repo) => repo.findAll(),
      expect: [U1, U2],
    },
    {
      name: 'findByPolis: только проекты этой компании',
      rows: [create(U1), create(U2, OTHER), create(U3)].map((project) =>
        project.snapshot(),
      ),
      ask: (repo) => repo.findByPolis(POLIS),
      expect: [U1, U3],
    },
    {
      name: 'findByIds: названные, из любых полисов; незнакомого id нет',
      rows: [create(U1), create(U2, OTHER), create(U3)].map((project) =>
        project.snapshot(),
      ),
      ask: (repo) => repo.findByIds([U2, U1, testUuid('нет')]),
      expect: [U1, U2],
    },
  ],
}).describe();

const dir = useTempDir('projects-repo-');

const reason = 'так нужно';
const words = (text: string) => ({
  ...{ text, at: T0 },
  previous: [{ text: 'было', at: T0 }],
});
const said = { record: 5, by: LEADER, at: T0 };
const promise = {
  ...{ name: 'Замысел', result: 'Текст', check: 'Прочесть' },
  ...{ due: '2027-02-15', firstDue: '2027-02-15', changedAt: T0 },
};
const path = {
  started: { by: LEADER, at: T0 },
  returned: { ...said, times: 1, words: words('нет') },
};
/** Стадии, какими их записал прежний сервис: новых нет, а эти читаются. */
const PAST: Partial<ProjectRow> = {
  stages: [
    {
      ...{ ...promise, ...path, stage: 1, state: 'accepted' },
      submission: { ...said, ready: words('Текст'), where: words('docs') },
      acceptance: { ...said, words: words('принято'), basis: 'own' },
    },
    { ...promise, stage: 3, splitFrom: 2, state: 'next' },
  ],
  dropped: [
    {
      ...promise,
      ...path,
      stage: 2,
      state: 'split',
      ...said,
      reason: words('Делим'),
    },
  ],
  ...{ stageDueMoves: 1, addedAfterStart: 1 },
};

/** Остановленный проект, в состоянии которого есть всё, что в нём бывает. */
const full = (): ProjectRow => {
  const project = create(U1);
  const news = { result: 'Живёт', customer: 'Мастерские', due: '2027-06-01' };
  expectOk(project.changeDetails({ name: 'polis', ...news }, LEADER, T0));
  expectOk(project.stop(reason, LEADER, T0));
  const fix = { field: 'reason', was: reason, text: 'передумали' } as const;
  const record = project.snapshot().lastRecord;
  expectOk(project.correctWords({ ...fix, record }, LEADER, T0));
  return { ...project.snapshot(), ...PAST };
};

/** То же значение, где в одном из объектов, на любой глубине, — лишнее поле. */
const spoiled = (value: unknown): unknown[] => {
  if (typeof value !== 'object' || value === null) return [];
  const inside = Object.entries(value).flatMap(([key, part]) =>
    spoiled(part).map((bad) =>
      Array.isArray(value)
        ? value.with(Number(key), bad)
        : { ...value, [key]: bad },
    ),
  );
  return Array.isArray(value) ? inside : [{ ...value, percent: 90 }, ...inside];
};

it('пачка пишется целиком: одна версия разошлась — в файле всё прежнее', async () => {
  const path = dir().file('projects.project.json');
  const repo = new ProjectJsonRepo(path);
  await repo.saveAll([create(U1), create(U2)]);
  expect((await repo.findAll()).map(({ uuid }) => uuid)).toEqual([U1, U2]);

  const before = await Bun.file(path).text();
  await expect(repo.saveAll([create(U3), create(U2)])).rejects.toThrow(
    VersionConflict,
  );
  expect(await Bun.file(path).text()).toBe(before);
});

it('пачка и одиночная запись разом — целы обе', async () => {
  const repo = new ProjectJsonRepo(dir().file('projects.project.json'));
  const all = [repo.saveAll([create(U1), create(U2)]), repo.save(create(U3))];
  await Promise.all(all);
  expect(await repo.findAll()).toHaveLength(3);
});

it('проект возвращается тем же; лишнее поле на любой глубине — отказ, а не потеря', async () => {
  const path = dir().file('projects.project.json');
  const repo = new ProjectJsonRepo(path);
  const row = JSON.parse(JSON.stringify(full()));
  await Bun.write(path, JSON.stringify([row]));
  expect((await repo.findById(U1))?.snapshot()).toEqual(row);

  const bad = spoiled(row);
  // Проект, закрытие, три прежние стадии, у них — сказанное и слова.
  expect(bad.length).toBeGreaterThan(20);
  for (const stored of bad) {
    await Bun.write(path, JSON.stringify([stored]));
    await expect(repo.findById(U1)).rejects.toThrow('percent');
  }
});

it('у цели хранится руководитель, у проекта — его полис; оба возвращаются теми же', async () => {
  const path = dir().file('projects.project.json');
  const repo = new ProjectJsonRepo(path);
  const rows = [create(U1), create(U2, POLIS, OTHER)].map((project) =>
    JSON.parse(JSON.stringify(project.snapshot())),
  );
  const kept = rows.map(({ managerId, ownPolisId }) => [managerId, ownPolisId]);
  expect(kept).toEqual([
    [LEADER, undefined],
    [undefined, OTHER],
  ]);
  await Bun.write(path, JSON.stringify(rows));
  const read = (await repo.findAll()).map((project) => project.snapshot());
  expect(read).toEqual(rows);
});

it('нет ни руководителя, ни своего полиса или есть оба — отказ чтения', async () => {
  const path = dir().file('projects.project.json');
  const row = JSON.parse(JSON.stringify(create(U1).snapshot()));
  const { managerId: _, ...nobody } = row;
  for (const stored of [nobody, { ...row, ownPolisId: OTHER }]) {
    await Bun.write(path, JSON.stringify([stored]));
    await expect(new ProjectJsonRepo(path).findAll()).rejects.toThrow(
      'ровно одно',
    );
  }
});

it('файл прежнего вида, с записями в проекте, — отказ чтения', async () => {
  const path = dir().file('projects.project.json');
  await Bun.write(path, JSON.stringify([{ ...full(), records: [] }]));
  await expect(new ProjectJsonRepo(path).findAll()).rejects.toThrow('records');
});
