import { expect, it } from 'bun:test';
import {
  ProjectAr,
  type ProjectArDef,
  RepoAddress,
} from '@polis/domain/projects';
import type { StateOf } from 'dmg-core';
import { expectOk, RepoContract, testUuid, useTempDir } from 'dmg-core/testing';
import type { ProjectRepo } from '../project/project.repo';
import { ProjectRepoFake } from '../project/project.repo.fake';
import { ProjectJsonRepo } from './project.json-repo';

type ProjectRow = StateOf<typeof ProjectArDef>;

const LEADER = testUuid('nurbolat');
const T0 = Date.UTC(2026, 11, 23);
const [U1, U2, U3] = [testUuid(1), testUuid(2), testUuid(3)];
const [POLIS, OTHER] = [testUuid('polis'), testUuid('other')];
const ACCEPTED = { stage: 1, words: 'да', basis: 'own' } as const;

const create = (uuid: string, polisId = POLIS) =>
  expectOk(
    ProjectAr.create(
      {
        uuid,
        polisId,
        name: 'open-polis',
        result: 'Работает',
        managerId: LEADER,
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
  ],
}).describe();

const dir = useTempDir('projects-repo-');

/** Проект, где есть записи каждого вида, кроме «выполнен». */
const full = () => {
  const project = create(U1);
  const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
  const reason = 'так нужно';
  expectOk(project.addStage(plan, LEADER, T0));
  expectOk(project.addStage(plan, LEADER, T0));
  const split = { stage: 2, parts: [plan, plan], reason };
  expectOk(project.splitStage(split, LEADER, T0));
  expectOk(project.removeStage({ stage: 3, reason }, LEADER, T0));
  const change = { stage: 1, name: 'Суть', reason };
  expectOk(project.changeStage(change, LEADER, T0));
  const move = { stage: 1, due: '2027-03-01', reason };
  expectOk(project.moveStageDue(move, LEADER, T0));
  expectOk(project.moveStageDue({ ...move, due: null }, LEADER, T0));
  expectOk(project.startStage(1, LEADER, T0));
  const done = { stage: 1, ready: 'Текст', where: 'docs/concept.md' };
  expectOk(project.submitStage(done, LEADER, T0));
  expectOk(project.returnStage({ stage: 1, words: 'нет' }, LEADER, T0));
  const fixed = { record: 4, field: 'reason', text: 'иначе' } as const;
  expectOk(project.correctWords(fixed, LEADER, T0));
  expectOk(project.submitStage(done, LEADER, T0));
  expectOk(project.acceptStage(ACCEPTED, LEADER, T0));
  const cleared = { name: 'polis', customer: 'Мастерские', due: '2027-06-01' };
  expectOk(project.changeDetails({ ...cleared, reason }, LEADER, T0));
  const nobody = { customer: null, due: null, reason };
  expectOk(project.changeDetails(nobody, LEADER, T0));
  const managerId = testUuid('vera');
  expectOk(project.assignManager({ managerId, reason }, LEADER, T0));
  const repo = RepoAddress.parse('github.com/recode-ak/polis') as RepoAddress;
  expectOk(project.connectRepo(repo, LEADER, T0));
  expectOk(project.disconnectRepo({ repo, reason }, LEADER, T0));
  expectOk(project.stop(reason, LEADER, T0));
  return project.snapshot();
};

/** Выполненный проект: последняя запись — «выполнен». */
const completed = () => {
  const project = create(U1);
  const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
  expectOk(project.addStage(plan, LEADER, T0));
  expectOk(project.startStage(1, LEADER, T0));
  const done = { stage: 1, ready: 'Текст', where: 'docs/concept.md' };
  expectOk(project.submitStage(done, LEADER, T0));
  expectOk(project.acceptStage(ACCEPTED, LEADER, T0));
  expectOk(project.complete(LEADER, T0));
  return project.snapshot();
};

it('незнакомый вид записи или поле — отказ чтения, а не потеря', async () => {
  const path = dir().file('projects.project.json');
  const repo = new ProjectJsonRepo(path);
  const row = full();
  const done = completed();
  for (const stored of [row, done]) {
    await Bun.write(path, JSON.stringify([stored]));
    expect((await repo.findById(U1))?.snapshot()).toEqual(stored);
  }

  const frozen = {
    kind: 'stageFrozen',
    no: row.records.length + 1,
    at: T0,
    by: LEADER,
    stage: 1,
  };
  const changed = [
    [{ ...row, records: [...row.records, frozen] }, 'stageFrozen'],
    [{ ...row, percent: 90 }, 'percent'],
    ...row.records.map((record, i) => {
      const records = row.records.with(i, { ...record, ...{ percent: 90 } });
      return [{ ...row, records }, 'percent'] as const;
    }),
    [
      {
        ...done,
        records: done.records.with(-1, {
          ...done.records[5],
          ...{ percent: 90 },
        } as (typeof done.records)[number]),
      },
      'percent',
    ],
  ] as const;
  for (const [stored, named] of changed) {
    await Bun.write(path, JSON.stringify([stored]));
    await expect(repo.findById(U1)).rejects.toThrow(named);
  }
});
