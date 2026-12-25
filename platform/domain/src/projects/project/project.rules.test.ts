import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { Company } from './company';
import { ProjectAr } from './project.ar';
import { ProjectRules } from './project.rules';

const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const { managerIsMember, nameFree } = ProjectRules.rules;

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
