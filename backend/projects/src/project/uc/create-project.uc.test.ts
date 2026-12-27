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
  PROJECT,
  ProjectUcStand,
  T1,
  TEAM,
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
    expect(stand.recorded()).toMatchObject([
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

    expect(JSON.stringify(stand.recorded())).not.toMatch(/customer|due/);
    const { customer, due } = stand.repo.restoredOrThrow(projectId).details();
    expect([customer, due]).toEqual([undefined, undefined]);
  });

  it('цель сразу в «Текущих»; у проекта со своим полисом места нет', async () => {
    const { projectId } = expectOk(await create(LEADER, { current: true }));
    expect(stand.repo.restoredOrThrow(projectId).isCurrent).toBe(true);
    expect(stand.recorded()).toMatchObject([{ current: true }]);

    const own = { managerId: undefined, ownPolisId: TEAM, current: true };
    expect(await issuesOf(own)).toEqual([
      {
        path: '',
        message:
          'current — только у цели: проект со своим полисом в «Текущих» не стоит',
      },
    ]);
    expect(await issuesOf({ current: false })).toMatchObject([
      { path: 'current' },
    ]);
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('имя и заказчик — в одну строку', async () => {
    for (const field of ['name', 'customer']) {
      expect(await issuesOf({ [field]: 'раз\nдва' })).toEqual([oneLine(field)]);
    }
  });

  it('пустой результат; дня нет — отказ', async () => {
    expect(await issuesOf({ result: ' ' })).toEqual([noText('result')]);
    expect(await issuesOf({ customer: '' })).toEqual([noText('customer')]);
    expect(await issuesOf({ due: '2027-02-30' })).toEqual([
      { path: 'due', message: 'Такого дня нет в календаре' },
    ]);
    stand.expectNothingWritten();
  });

  it('не организатор компании — отказ права, даже когда имя занято', async () => {
    stand.seed();
    const res = await create(VERA, { name: 'open-polis' });
    expectErr(res, 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('руководитель проекта не член компании — PROJECT_MANAGER_NOT_MEMBER', async () => {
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

  it('id дало приложение — он и у проекта', async () => {
    const projectId = testUuid('deal');
    const res = await create(LEADER, { projectId });
    expect(expectOk(res)).toEqual({ projectId });
    expect(stand.repo.restoredOrThrow(projectId).name).toBe(VALID.name);
  });

  it('id уже у проекта, и в другой компании, — PROJECT_ID_TAKEN раньше имени и руководителя', async () => {
    stand.seed();
    const { uuid } = stand.seedOther({ polisId: testUuid('other') });
    const wrong = { name: 'open-polis', managerId: testUuid('stranger') };
    for (const projectId of [PROJECT, uuid]) {
      const res = await create(LEADER, { ...wrong, projectId });
      const { payload } = expectErr(res, 'PROJECT_ID_TAKEN');
      expect(payload).toEqual({ projectId });
    }
    expectErr(await create(VERA, { projectId: PROJECT }), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('id занят не проектом, а полисом: по нему есть записи — PROJECT_ID_TAKEN', async () => {
    await stand.recordOf(POLIS);
    const res = await create(LEADER, { projectId: POLIS });
    const { payload } = expectErr(res, 'PROJECT_ID_TAKEN');
    expect(payload).toEqual({ projectId: POLIS });
    expectOk(await create(LEADER, { projectId: testUuid('deal') }));
    expectOk(await create(LEADER, { name: 'Касса' }));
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

describe('CreateProjectUc: проект со своим полисом', () => {
  const OWN = { managerId: undefined, ownPolisId: TEAM };
  beforeEach(() => stand.team());

  it('записан свой полис, а не руководитель; в событии — тот, кто ведёт полис; «Полис» спрошен один раз', async () => {
    const { projectId } = expectOk(await create(LEADER, OWN));

    const state = stand.repo.restoredOrThrow(projectId).snapshot();
    expect(state).toMatchObject({ polisId: POLIS, ownPolisId: TEAM });
    expect(state.managerId).toBeUndefined();
    expect(stand.recorded()).toMatchObject([
      { kind: 'created', by: LEADER, managerId: VERA },
    ]);
    expect(stand.recorded()[0]).not.toHaveProperty('ownPolisId');
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
  });

  it('id дало приложение, и он не id полиса, — проект под ним', async () => {
    const projectId = testUuid('deal');
    const res = await create(LEADER, { ...OWN, projectId });
    expect(expectOk(res)).toEqual({ projectId });
  });

  it('руководитель полиса в компании не состоит — не помеха', async () => {
    stand.team(testUuid('stranger'));
    expectOk(await create(LEADER, OWN));
  });

  it('назван и руководитель, и полис; ни того ни другого; id проекта — id полиса: отказ', async () => {
    const one =
      'Нужно одно из двух: managerId — цель, её ведёт этот человек; ownPolisId — проект, его ведёт свой полис';
    const cases = [
      [{ ownPolisId: TEAM }, one],
      [{ managerId: undefined }, one],
      [
        { ...OWN, projectId: TEAM },
        'projectId и ownPolisId — разные: у проекта и у его полиса своя история',
      ],
    ] as const;
    for (const [input, message] of cases) {
      const [issue] = await issuesOf(input);
      expect(issue?.message).toBe(message);
    }
    stand.expectNothingWritten();
  });

  it('забытое поле отказ называет по имени, как раньше', async () => {
    for (const path of ['name', 'result', 'polisId']) {
      const [issue] = await issuesOf({ [path]: undefined });
      expect(issue?.path).toBe(path);
    }
  });

  it('полис не проект, стоит не там, такого нет — отказ, и раньше имени', async () => {
    stand.seed();
    const input = { ...OWN, name: 'open-polis' };
    stand.team(VERA, 'department');
    const kind = await create(LEADER, input);
    expectErr(kind, 'PROJECT_OWN_POLIS_WRONG_KIND');
    stand.team(VERA, 'project', testUuid('school'));
    const deep = await create(LEADER, input);
    expectErr(deep, 'PROJECT_OWN_POLIS_WRONG_PLACE');
    stand.team();
    for (const ownPolisId of [testUuid('missing'), POLIS]) {
      const res = await create(LEADER, { ...input, ownPolisId });
      expectErr(res, 'PROJECT_OWN_POLIS_WRONG_PLACE');
    }
    stand.expectNothingWritten();
  });

  it('у полиса уже есть проект, и закрытый, — PROJECT_OWN_POLIS_BUSY', async () => {
    const { uuid } = stand.seedOther({ ownPolisId: TEAM }, (p) =>
      p.stop('так', VERA, T1),
    );
    const { payload } = expectErr(
      await create(LEADER, OWN),
      'PROJECT_OWN_POLIS_BUSY',
    );
    expect(payload).toEqual({ projectId: uuid });
  });

  it('имя сверяется там, где проект стоит, — PROJECT_NAME_TAKEN', async () => {
    stand.seed();
    const res = await create(LEADER, { ...OWN, name: 'open-polis' });
    expectErr(res, 'PROJECT_NAME_TAKEN');
  });

  it('организатор самого полиса, но не компании, — отказ права', async () => {
    const { payload } = expectErr(await create(VERA, OWN), 'ACCESS_DENIED');
    expect(payload).toMatchObject({
      denyMessage: expect.stringContaining(
        'Завести дело может организатор полиса, где оно будет стоять',
      ),
    });
    stand.expectNothingWritten();
  });
});
