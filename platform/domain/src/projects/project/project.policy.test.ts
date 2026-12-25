import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { Company } from './company';
import { ProjectAr } from './project.ar';
import { ProjectPolicy } from './project.policy';

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const MARAT = testUuid('marat');

/** Компания с названными членами; Нурболат и Марат в ней — организаторы. */
const company = (...members: string[]) =>
  new Company({
    members: [
      ...members.map((personId) => ({ personId, organizerSince: undefined })),
      { personId: LEADER, organizerSince: 0 },
      { personId: MARAT, organizerSince: 1 },
    ].map(({ personId, organizerSince }) => ({
      person: { personId },
      since: 0,
      voice: false,
      organizerSince,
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

const { canManage, canOrganize } = ProjectPolicy.rules;

describe('ProjectPolicy.canOrganize', () => {
  it('организатор, и не руководитель, — можно; день 0 — тоже день', () => {
    const ctx = { company: company(VERA) };
    for (const uuid of [LEADER, MARAT]) {
      expect(canOrganize.evaluate({ uuid }, ctx)).toEqual(allowed);
    }
  });

  it('другой член, хоть он и ведёт проект, — отказ правилом canOrganize', () => {
    const ctx = { company: company(VERA), project };
    expect(canOrganize.evaluate({ uuid: VERA }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canOrganize',
      denyMessage: 'Это может только организатор этой компании.',
    });
  });
});

describe('ProjectPolicy.canManage', () => {
  it('организатор и руководитель проекта, член компании, — можно', () => {
    const ctx = { company: company(VERA), project };
    for (const uuid of [LEADER, MARAT, VERA]) {
      expect(canManage.evaluate({ uuid }, ctx)).toEqual(allowed);
    }
  });

  it.each([
    ['руководитель проекта, который вышел из компании', VERA, company(OLEG)],
    ['член компании, который проект не ведёт', OLEG, company(VERA, OLEG)],
  ])('%s — отказ правилом canManage', (_, uuid, of) => {
    expect(
      canManage.evaluate({ uuid }, { company: of, project }),
    ).toMatchObject({
      allowed: false,
      rule: 'canManage',
      denyMessage:
        'Это может только организатор этой компании или руководитель проекта.',
    });
  });
});

describe('права после смены руководителя проекта', () => {
  const ALIEN = testUuid('stranger');
  const SAULE = testUuid('saule');
  /** Вела Вера, теперь ведёт Олег; запись 2 — Веры, запись 3 — о смене. */
  const handed = expectOk(
    ProjectAr.create(
      {
        uuid: testUuid('handed'),
        polisId: testUuid('polis'),
        name: 'open-school',
        result: 'Работает',
        managerId: VERA,
      },
      LEADER,
      0,
    ),
  );
  const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
  expectOk(handed.addStage(stage, VERA, 1));
  const change = { managerId: OLEG, reason: 'так' };
  expectOk(handed.assignManager(change, LEADER, 2));
  const all = company(VERA, OLEG, SAULE);

  it.each([
    ['руководитель компании', LEADER, all, true, true],
    ['организатор, не руководитель', MARAT, all, true, true],
    ['руководитель проекта', OLEG, all, false, true],
    ['бывший руководитель проекта', VERA, all, false, false],
    ['член компании', SAULE, all, false, false],
    ['посторонний', ALIEN, all, false, false],
    [
      'руководитель проекта, который вышел',
      OLEG,
      company(VERA, SAULE),
      false,
      false,
    ],
  ])('%s', (_, uuid, of, organize, manage) => {
    const ctx = { company: of, project: handed };
    expect(canOrganize.evaluate({ uuid }, ctx).allowed).toBe(organize);
    expect(canManage.evaluate({ uuid }, ctx).allowed).toBe(manage);
  });

  it('свою запись исправит и бывший руководитель проекта, новый прежнюю — нет', () => {
    const may = (uuid: string, record: number) =>
      ProjectPolicy.rules.canCorrect.evaluate(
        { uuid },
        { project: handed, record },
      ).allowed;
    expect([VERA, OLEG, LEADER].map((uuid) => may(uuid, 2))).toEqual([
      true,
      false,
      false,
    ]);
    expect([VERA, OLEG, LEADER].map((uuid) => may(uuid, 3))).toEqual([
      false,
      false,
      true,
    ]);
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
