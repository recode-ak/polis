import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CreateProjectUc } from './create-project.uc';
import {
  as,
  LEADER,
  noText,
  oneLine,
  POLIS,
  ProjectUcStand,
  REJECTED_FIELDS,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: CreateProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new CreateProjectUc(stand.deps, stand.module);
});

const VALID = {
  polisId: POLIS,
  name: 'Портал',
  result: 'Запись к врачу без звонка\nи напоминание',
  managerId: VERA,
  customer: 'Частная клиника',
  due: '2027-06-01',
};

const create = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

const issuesOf = async (input: object) =>
  expectErr(await create(LEADER, input), 'INPUT_VALIDATION').payload.issues;

describe('CreateProjectUc', () => {
  it('проект записан: автор — вызывающий, день — часы; «Полис» спрошен один раз', async () => {
    const { projectId } = expectOk(await create());

    const project = stand.repo.restoredOrThrow(projectId);
    const { polisId, ...said } = VALID;
    expect(project.details()).toMatchObject({ polisId, ...said, since: T1 });
    expect(project.snapshot().records).toMatchObject([
      { kind: 'created', at: T1, by: LEADER },
    ]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId },
    ]);
  });

  it('у каждого проекта компании свой projectId, не polisId', async () => {
    const first = expectOk(await create());
    const second = expectOk(await create(LEADER, { name: 'Касса' }));

    expect(first.projectId).not.toBe(second.projectId);
    expect([first.projectId, second.projectId]).not.toContain(POLIS);
  });

  it('заказчик и срок не названы — проект заведён без них', async () => {
    const empty = { customer: undefined, due: undefined };
    const { projectId } = expectOk(await create(LEADER, empty));

    const { records } = stand.repo.restoredOrThrow(projectId).snapshot();
    expect(JSON.stringify(records)).not.toMatch(/customer|due/);
  });

  it('имя и заказчик — в одну строку', async () => {
    for (const field of ['name', 'customer']) {
      expect(await issuesOf({ [field]: 'раз\nдва' })).toEqual([oneLine(field)]);
    }
  });

  it('свой день, автор или процент; пустой результат; дня нет — отказ', async () => {
    for (const { extra, issue } of REJECTED_FIELDS) {
      expect(await issuesOf(extra)).toEqual([issue]);
    }
    expect(await issuesOf({ result: ' ' })).toEqual([noText('result')]);
    expect(await issuesOf({ customer: '' })).toEqual([noText('customer')]);
    expect(await issuesOf({ due: '2027-02-30' })).toEqual([
      { path: 'due', message: 'Нужен день в виде ГГГГ-ММ-ДД' },
    ]);
    stand.expectNothingWritten();
  });

  it('не руководитель — отказ права, даже когда имя занято', async () => {
    stand.seed();
    const res = await create(VERA, { name: 'open-polis' });
    expectErr(res, 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('ведущий не член компании — PROJECT_MANAGER_NOT_MEMBER', async () => {
    const res = await create(LEADER, { managerId: testUuid('stranger') });
    expectErr(res, 'PROJECT_MANAGER_NOT_MEMBER');
    stand.expectNothingWritten();
  });

  it('имя у другого проекта компании, и у закрытого, — PROJECT_NAME_TAKEN', async () => {
    stand.seed();
    stand.seedOther({ name: 'Касса' }, (p) => p.stop('так', LEADER, T1));
    for (const name of ['Open-Polis', 'касса']) {
      const res = await create(LEADER, { name });
      expect(expectErr(res, 'PROJECT_NAME_TAKEN').payload).toEqual({ name });
    }
    stand.expectNothingWritten();
  });

  it('то же имя в другой компании — можно', async () => {
    stand.seed();
    const polisId = testUuid('other');
    expectOk(await create(LEADER, { polisId, name: 'open-polis' }));
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await create(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await create(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
