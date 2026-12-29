import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import {
  create,
  ID,
  LEADER,
  OLEG,
  POLIS,
  said,
  T0,
  T1,
  TEAM,
  VERA,
} from './project.ar.fixture';

describe('ProjectAr.create', () => {
  it('проект с заказчиком и сроком', () => {
    const project = create({ customer: 'Мастерские', due: '2027-06-01' });

    expect(project.details()).toEqual({
      projectId: ID,
      polisId: POLIS,
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: T0,
      customer: 'Мастерские',
      managerId: VERA,
      ownPolisId: undefined,
      due: '2027-06-01',
      firstDue: '2027-06-01',
      dueMoves: 0,
      resultChangedAt: undefined,
      state: 'open',
      closed: undefined,
    });
  });

  it('заказчик и срок не названы — их нет, а не пустая строка', () => {
    const { customer, due } = create().details();
    expect([customer, due]).toEqual([undefined, undefined]);
  });

  it('автор первой записи — кто завёл, а не руководитель проекта', () => {
    const mark = { kind: 'created', no: 1, at: T0, by: LEADER };
    expect(said(create())).toMatchObject([mark]);
  });
});

describe('ProjectAr.create: со своим полисом', () => {
  it('хранит полис, а не руководителя; первая запись — та же, с руководителем того дня', () => {
    const project = create({ ownPolisId: TEAM });
    const { managerId, ownPolisId, polisId } = project.details();
    expect({ managerId, ownPolisId, polisId }).toEqual({
      ...{ managerId: undefined, ownPolisId: TEAM, polisId: POLIS },
    });
    expect(project.ownPolisId).toBe(TEAM);
    expect(project.summary().ownPolisId).toBe(TEAM);
    expect(said(project)).toEqual(said(create()));
    expect(create().ownPolisId).toBeUndefined();
  });

  it('кто ведёт, сам не знает: руководителем не числит никого', () => {
    const project = create({ ownPolisId: TEAM });
    expect(project.isManagedBy(VERA)).toBe(false);
    expect(project.peopleIds()).toEqual([]);
    expectOk(project.stop('так', OLEG, T1));
    expect(project.peopleIds()).toEqual([OLEG]);
  });
});

describe('ProjectAr.peopleIds', () => {
  it('руководитель проекта, который ничего не записал', () => {
    expect(create().peopleIds()).toEqual([VERA]);
  });

  it('кто закрыл проект', () => {
    const project = create();
    expectOk(project.stop('так', OLEG, T1));
    expect(project.peopleIds()).toEqual([VERA, OLEG]);
  });
});
