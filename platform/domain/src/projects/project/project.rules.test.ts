import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { Company } from './company';
import { ProjectAr } from './project.ar';
import { ProjectRules } from './project.rules';
import { RepoAddress } from './repo-address';

const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const { managerIsMember, nameFree, repoFree } = ProjectRules.rules;

const project = (name: string) =>
  expectOk(
    ProjectAr.create(
      {
        uuid: testUuid(name),
        polisId: testUuid('polis'),
        name,
        result: 'Работает',
        managerId: VERA,
      },
      VERA,
      0,
    ),
  );

describe('ProjectRules.nameFree', () => {
  const portal = project('Портал');
  const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
  expectOk(portal.addStage(stage, VERA, 1));
  const others = [project('open-polis'), portal];

  it('имени нет ни у кого; имя чужой стадии — не занято', () => {
    expectOk(nameFree.check({ name: 'open-school', others }));
    expectOk(nameFree.check({ name: 'Замысел', others }));
    expectOk(nameFree.check({ name: 'Портал', others: [] }));
    expectOk(nameFree.check({ name: undefined, others }));
  });

  it('прежнее имя и имя закрытого — заняты', () => {
    const renamed = project('Витрина');
    const change = { name: 'Касса', reason: 'так' };
    expectOk(renamed.changeDetails(change, VERA, 1));
    expectOk(renamed.stop('так', VERA, 2));
    for (const name of ['Витрина', 'Касса']) {
      const res = nameFree.check({ name, others: [renamed] });
      expectErr(res, 'PROJECT_NAME_TAKEN');
    }
  });

  it('имя стоит у другого, хоть в другом регистре, — PROJECT_NAME_TAKEN', () => {
    const res = nameFree.check({ name: 'пОРТАЛ', others });

    expect(expectErr(res, 'PROJECT_NAME_TAKEN').payload).toEqual({
      name: 'пОРТАЛ',
    });
  });
});

describe('ProjectRules.repoFree', () => {
  const repo = RepoAddress.parse('github.com/recode-ak/polis') as RepoAddress;
  const other = RepoAddress.parse('gitlab.com/team/app') as RepoAddress;
  const holding = (name: string) => {
    const holder = project(name);
    expectOk(holder.connectRepo(repo, VERA, 1));
    return holder;
  };

  it('занят открытым — PROJECT_REPO_TAKEN с его нынешним именем', () => {
    const holder = holding('Портал');
    const change = { name: 'Витрина', reason: 'так' };
    expectOk(holder.changeDetails(change, VERA, 2));

    const others = [project('Касса'), holder];
    const { payload } = expectErr(
      repoFree.check({ repo, others }),
      'PROJECT_REPO_TAKEN',
    );
    expect(payload).toEqual({
      repo: 'github.com/recode-ak/polis',
      projectId: holder.uuid,
      name: 'Витрина',
    });
    expectOk(repoFree.check({ repo: other, others }));
  });

  it('ни у кого, отключён или проект закрыт — свободен', () => {
    const left = holding('Портал');
    expectOk(left.disconnectRepo({ repo, reason: 'так' }, VERA, 2));
    const closed = holding('Касса');
    expectOk(closed.stop('так', VERA, 2));
    expectOk(repoFree.check({ repo, others: [] }));
    expectOk(repoFree.check({ repo, others: [left, closed] }));
  });
});

describe('ProjectRules.managerIsMember', () => {
  const company = new Company({
    leader: { personId: VERA },
    members: [{ person: { personId: VERA }, since: 0, voice: false }],
  });

  it('член компании, и без голоса, — можно', () => {
    expectOk(managerIsMember.check({ managerId: VERA, company }));
  });

  it('не член — PROJECT_MANAGER_NOT_MEMBER', () => {
    const res = managerIsMember.check({ managerId: OLEG, company });

    expect(expectErr(res, 'PROJECT_MANAGER_NOT_MEMBER').payload).toEqual({
      managerId: OLEG,
    });
  });
});
