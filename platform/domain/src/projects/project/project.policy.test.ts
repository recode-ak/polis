import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { Company } from './company';
import { ProjectAr } from './project.ar';
import { ProjectPolicy } from './project.policy';

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');

/** Компания Нурболата с названными членами. */
const company = (...members: string[]) =>
  new Company({
    leader: { personId: LEADER },
    members: [...members, LEADER].map((personId) => ({
      person: { personId },
      since: 0,
      voice: false,
    })),
  });

/** Проект, который ведёт Вера. */
const project = expectOk(
  ProjectAr.create(
    {
      uuid: testUuid('project'),
      polisId: testUuid('polis'),
      name: 'open-polis',
      result: 'Работает',
      managerId: VERA,
    },
    LEADER,
    0,
  ),
);

const { canLead, canManage } = ProjectPolicy.rules;

describe('ProjectPolicy.canLead', () => {
  it('руководитель компании — можно', () => {
    const ctx = { company: company(VERA) };
    expect(canLead.evaluate({ uuid: LEADER }, ctx)).toEqual(allowed);
  });

  it('другой член, хоть он и ведёт проект, — отказ правилом canLead', () => {
    const ctx = { company: company(VERA), project };
    expect(canLead.evaluate({ uuid: VERA }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canLead',
    });
  });
});

describe('ProjectPolicy.canManage', () => {
  it('руководитель и ведущий-член — можно', () => {
    const ctx = { company: company(VERA), project };
    for (const uuid of [LEADER, VERA]) {
      expect(canManage.evaluate({ uuid }, ctx)).toEqual(allowed);
    }
  });

  it.each([
    ['ведущий, который вышел из компании', VERA, company(OLEG)],
    ['член компании, который проект не ведёт', OLEG, company(VERA, OLEG)],
  ])('%s — отказ правилом canManage', (_, uuid, of) => {
    expect(
      canManage.evaluate({ uuid }, { company: of, project }),
    ).toMatchObject({ allowed: false, rule: 'canManage' });
  });
});

describe('ProjectPolicy.canCorrect', () => {
  const evaluate = (uuid: string, record: number) =>
    ProjectPolicy.rules.canCorrect.evaluate({ uuid }, { project, record });

  it('автор записи — можно; о компании право не спрашивает', () => {
    expect(evaluate(LEADER, 1)).toEqual(allowed);
  });

  it('чужая запись — отказ, хоть проект и ведёшь', () => {
    expect(evaluate(VERA, 1)).toMatchObject({
      allowed: false,
      rule: 'canCorrect',
    });
  });
});
