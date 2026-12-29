import { beforeEach, describe, expect, it } from 'bun:test';
import { ListDealsUcDef } from '@polis/domain/projects';
import { type Caller, type Identified, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { ListDealsUc } from './list-deals.uc';
import {
  as,
  GOALS,
  LEADER,
  OUTER,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

const OTHER = testUuid('other-project');
const NEXT = testUuid('next-polis');
const system = new SystemCaller<Identified>({
  ...{ module: 'reports', kind: 'useCase', name: 'listReports' },
});

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
});
const ask = (input: object, caller: Caller<Identified> = system) =>
  new ListDealsUc(stand.deps, stand.module).handle(
    input as never,
    caller,
    TEST_TRACE,
  );
const ids = async (input: object) =>
  expectOk(await ask(input))
    .map(({ projectId }) => projectId)
    .toSorted();

describe('ListDealsUc', () => {
  it('цель: имя, где стоит, стадии по плану; по полису и по себе — одно и то же', async () => {
    stand.seed('started');
    const deal = {
      ...{ projectId: PROJECT, name: 'open-polis', polisId: POLIS },
      result: 'Любая компания живёт полисом',
      stages: [{ stage: 1, name: 'Замысел' }],
      stageCount: { accepted: 0, total: 1 },
    };
    expect(expectOk(await ask({ polisId: POLIS }))).toEqual([deal]);
    expect(expectOk(await ask({ projectIds: [PROJECT] }))).toEqual([deal]);
  });

  it('по нескольким полисам — дела всех; ни одного полиса — пусто', async () => {
    stand.seed();
    stand.seedOther({ polisId: NEXT });
    stand.seedOther({ uuid: testUuid('alien'), polisId: testUuid('third') });
    const both = await ids({ polisIds: [POLIS, NEXT, NEXT] });
    expect(both).toEqual([PROJECT, OTHER].toSorted());
    expect(await ids({ polisIds: [] })).toEqual([]);
  });

  it('срок и счёт стадий: ушедшая из плана не в счёт; нет их — нет и полей', async () => {
    const next = { name: 'Показ', result: 'Есть', check: 'Открыть' };
    stand.seed('accepted');
    stand.given(
      (project) => project.addStage(next, VERA, T0),
      (project) => project.addStage({ ...next, name: 'Лишнее' }, VERA, T0),
      (project) =>
        project.removeStage({ stage: 3, reason: 'лишняя' }, VERA, T0),
      (project) => project.changeDetails({ due: '2027-02-15' }, VERA, T0),
    );
    stand.seedOther();
    const deals = expectOk(await ask({ polisId: POLIS }));
    const [ours, other] = deals.toSorted((a) =>
      a.projectId === PROJECT ? -1 : 1,
    );
    expect(ours).toMatchObject({
      ...{ due: '2027-02-15', stageCount: { accepted: 1, total: 2 } },
    });
    expect(other).not.toHaveProperty('due');
    expect(other).not.toHaveProperty('stageCount');
    expect(other).not.toHaveProperty('ownPolisId');
  });

  it('вложенная — с прямой внешней, верхняя — без неё', async () => {
    stand.seedGoals();
    const [outer, nested] = expectOk(
      await ask({ projectIds: [OUTER, GOALS.next] }),
    );
    expect(outer?.goalId).toBeUndefined();
    expect(nested).toMatchObject({ projectId: GOALS.next, goalId: OUTER });
    expect(await ids({ polisId: POLIS })).toHaveLength(4);
  });

  it('О29: стадию убрали — она последней, с именем', async () => {
    stand.seed();
    const next = { name: 'Показ', result: 'Есть', check: 'Открыть' };
    stand.given(
      (project) => project.addStage(next, VERA, T0),
      (project) =>
        project.removeStage({ stage: 1, reason: 'лишняя' }, VERA, T0),
    );
    const [deal] = expectOk(await ask({ polisId: POLIS }));
    expect(deal?.stages).toEqual([
      { stage: 2, name: 'Показ' },
      { stage: 1, name: 'Замысел' },
    ]);
  });

  it('О29: стадию переименовали — номер прежний, имя нынешнее', async () => {
    const news = { stage: 1, name: 'Рамка' };
    stand.seed('started');
    stand.given((project) => project.changeStage(news, VERA, T0));
    const [deal] = expectOk(await ask({ projectIds: [PROJECT] }));
    expect(deal?.stages).toEqual([news]);
  });

  it('О23: у дела свой полис — оно его, а у того, где стоит, нет', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    expect(await ids({ polisId: POLIS })).toEqual([]);
    expect(expectOk(await ask({ polisId: TEAM }))).toMatchObject([
      { projectId: PROJECT, polisId: TEAM, ownPolisId: TEAM },
    ]);
    expect(expectOk(await ask({ projectIds: [PROJECT] }))).toMatchObject([
      { polisId: TEAM },
    ]);
  });

  it('О28: полис менял вид и вернулся — оба дела его, и закрытое', async () => {
    const own = { polisId: POLIS, ownPolisId: TEAM };
    stand.seedOther(own, (project) =>
      project.become('department', 'без срока', LEADER, T0),
    );
    stand.seed('next', { ownPolisId: TEAM });
    expect(await ids({ polisId: TEAM })).toEqual([PROJECT, OTHER].toSorted());
  });

  it('закрытые входят, чужие — нет', async () => {
    stand.seedOther({}, (p) => p.stop('передумали', LEADER, T0));
    stand.seedOther({ uuid: testUuid('alien'), polisId: NEXT });
    expect(await ids({ polisId: POLIS })).toEqual([OTHER]);
  });

  it('счёт вложенных — прямых и у каждой свой; дело названо по id — тот же; стадий нет', async () => {
    stand.seedGoals();
    const leaf = testUuid('leaf');
    const goal = { projectId: GOALS.started, name: 'Каталог' };
    const inside = { goal, order: 1 };
    stand.seedOther({ uuid: leaf, name: 'Фильтр', inside }, (p) =>
      p.stop('передумали', LEADER, T0),
    );
    const none = { accepted: 0, done: 0, submitted: 0, started: 0 };
    const outer = { ...none, submitted: 1, started: 1, total: 3, stopped: 0 };
    const deals = expectOk(await ask({ polisId: POLIS }));
    const counts = new Map(deals.map((d) => [d.projectId, d.goals]));
    expect(counts.get(OUTER)).toEqual(outer);
    expect(counts.get(GOALS.started)).toEqual({
      ...none,
      total: 0,
      stopped: 1,
    });
    const [named, last] = expectOk(await ask({ projectIds: [OUTER, leaf] }));
    expect(named?.goals).toEqual(outer);
    expect(named).not.toHaveProperty('stageCount');
    expect(last).not.toHaveProperty('goals');
  });

  it('О80: закрытое помечено, у открытого поля нет', async () => {
    stand.seedOther({}, (p) => p.stop('передумали', LEADER, T0));
    const [other] = expectOk(await ask({ projectIds: [OTHER] }));
    expect(other?.closed).toBe(true);
    stand.seed();
    const [open] = expectOk(await ask({ projectIds: [PROJECT] }));
    expect(open).not.toHaveProperty('closed');
  });

  it('goalId в договоре необязательный: у верхней цели его нет', async () => {
    stand.seed();
    const deals = expectOk(await ask({ polisId: POLIS }));
    expect(deals[0]).not.toHaveProperty('goalId');
    const nested = deals.map((deal) => ({ ...deal, goalId: OTHER }));
    expect(v.parse(ListDealsUcDef.output, nested)).toEqual(nested);
  });

  it('незнакомых просто нет', async () => {
    stand.seed();
    expect(await ids({ polisId: testUuid('no') })).toEqual([]);
    const projectIds = [PROJECT, testUuid('no')];
    expect(await ids({ projectIds })).toEqual([PROJECT]);
  });

  it('названо одно из трёх, и не человеком', async () => {
    expectErr(await ask({}), 'INPUT_VALIDATION');
    const both = { polisId: POLIS, projectIds: [PROJECT] };
    expectErr(await ask(both), 'INPUT_VALIDATION');
    const polises = { polisId: POLIS, polisIds: [POLIS] };
    expectErr(await ask(polises), 'INPUT_VALIDATION');
    expectErr(await ask({ polisId: POLIS }, as(LEADER)), 'UNAUTHORIZED');
  });
});
