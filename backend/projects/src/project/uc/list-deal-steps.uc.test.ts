import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import type { ProjectAr } from '@polis/domain/projects';
import { type Caller, type Identified, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListDealStepsUc } from './list-deal-steps.uc';
import {
  as,
  GOALS,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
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
const SCHOOL = { app: 'open-school' };
const sent = { ready: 'Каталог', where: 'figma' };
const system = new SystemCaller<Identified>({
  ...{ module: 'reports', kind: 'job', name: 'collectDaySummaries' },
});

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
});
const ask = (input: object, caller: Caller<Identified> = system) =>
  new ListDealStepsUc(stand.deps, stand.module).handle(
    input as never,
    caller,
    TEST_TRACE,
  );
const list = async (input: object) => expectOk(await ask(input));
const one = async (projectId: string) =>
  (await list({ projectIds: [projectId] }))[0];
const submit = (at: number) => (goal: ProjectAr) =>
  goal.submitGoal(sent, OLEG, at);
const giveBack = (at: number) => (goal: ProjectAr) =>
  goal.returnGoal({ words: 'Нет цен' }, {}, VERA, at);
const accept = (at: number) => (goal: ProjectAr) =>
  goal.acceptGoal({ words: 'Годится', basis: 'own' }, {}, VERA, at);
const asked = () => stand.polis.received.map(({ def }) => def.name);

describe('ListDealStepsUc', () => {
  it('верхняя цель: имя, чей полис, место, срок и кто ведёт; хода у неё нет', async () => {
    stand.seed({ current: true });
    stand.given((project) =>
      project.changeDetails({ due: '2027-02-15' }, VERA, T0),
    );
    const deal = {
      ...{ projectId: PROJECT, name: 'open-polis', polisId: POLIS },
      ...{ current: true as const, due: '2027-02-15', managerId: VERA },
      since: { at: T0 },
    } as const;
    expect(await list({ polisIds: [POLIS] })).toEqual([deal]);
    expect(await list({ projectIds: [PROJECT] })).toEqual([deal]);
    expect(asked()).toEqual([]);
  });

  it('проект со своим полисом — его, и ведущего в деле нет', async () => {
    stand.seed({ ownPolisId: TEAM });
    expect(await list({ polisIds: [POLIS] })).toEqual([]);
    const [deal] = await list({ polisIds: [TEAM] });
    expect(deal).toMatchObject({ polisId: TEAM, ownPolisId: TEAM });
    expect(deal).not.toHaveProperty('managerId');
  });

  it('вложенные: внешняя, кто вправе принять, начало и сдача — у кого были', async () => {
    stand.seedGoals();
    const acceptorIds = [VERA];
    const nested = { goalId: OUTER, polisId: POLIS, managerId: OLEG };
    const did = { at: T0, by: OLEG };
    const next = await one(GOALS.next);
    expect(next).toMatchObject({ ...nested, acceptorIds });
    expect(next).not.toHaveProperty('started');
    const started = await one(GOALS.started);
    expect(started).toMatchObject({ acceptorIds, started: did });
    expect(started).not.toHaveProperty('submitted');
    expect(await one(GOALS.submitted)).toMatchObject({
      ...{ acceptorIds, started: did, submitted: did },
    });
  });

  it('возвращённая: видны и возврат, и сдача до него', async () => {
    stand.seedGoals();
    stand.givenGoal(GOALS.started, submit(T0 + 1), giveBack(T0 + 2));
    expect(await one(GOALS.started)).toMatchObject({
      started: { at: T0, by: OLEG },
      submitted: { at: T0 + 1, by: OLEG },
      returned: { at: T0 + 2, by: VERA },
    });
  });

  it('принятая: кто и когда закрыл, а кто был вправе — виден и после', async () => {
    stand.seedGoals();
    stand.givenGoal(GOALS.submitted, accept(T0 + 3));
    const goal = await one(GOALS.submitted);
    expect(goal?.closed).toStrictEqual({ at: T0 + 3, by: VERA });
    expect(goal?.acceptorIds).toEqual([VERA]);
  });

  it('закрыло приложение — оно и названо, человека нет', async () => {
    stand.seedOther({}, (p) => p.complete(SCHOOL, T0 + 1, 'Поток прошёл'));
    const deal = await one(OTHER);
    expect(deal?.closed).toStrictEqual({ at: T0 + 1, app: 'open-school' });
  });

  it('остановлено — с пометкой, не «выполнено»', async () => {
    stand.seedOther({}, (p) => p.stop('передумали', LEADER, T0 + 1));
    expect((await one(OTHER))?.closed).toStrictEqual({
      ...{ at: T0 + 1, by: LEADER, stopped: true },
    });
  });

  it('перенесённое прошлое: рядом с мигом записи — его день', async () => {
    const happened = { day: '2025-05-14', imported: true } as const;
    stand.seedOther({ happened }, (p) =>
      p.stop('поздно', LEADER, T0 + 1, happened),
    );
    expect(await one(OTHER)).toMatchObject({
      since: { at: T0, happened },
      closed: { at: T0 + 1, happened },
    });
  });

  it('начало от приложения: в цели его нет — миг и день берутся из записи', async () => {
    stand.seedGoals();
    stand.givenGoal(GOALS.next, (goal) => goal.startGoal(SCHOOL, T0 + 5));
    // Записей нет и там: известно лишь, что цель уже идёт.
    expect((await one(GOALS.next))?.started).toStrictEqual({ at: T0 });
    const happened = { day: '2026-12-20', imported: true } as const;
    const said = { no: 2, at: T0 + 5, app: 'open-school', happened };
    await stand.events.put([
      {
        eventId: crypto.randomUUID(),
        aggregateId: GOALS.next,
        name: 'projects.project.goalStarted',
        payload: said,
      },
    ]);
    expect((await one(GOALS.next))?.started).toStrictEqual({
      ...{ at: T0 + 5, happened },
    });
  });

  it('назван принимающий — он и вправе; участников спрашивают один раз', async () => {
    stand.participants({ [POLIS]: [GULNARA] });
    stand.seedGoals({ acceptorId: GULNARA });
    const deals = await list({ polisIds: [POLIS] });
    expect(deals).toHaveLength(4);
    const nested = deals.filter(({ goalId }) => goalId);
    expect(nested.map(({ acceptorIds }) => acceptorIds)).toEqual([
      ...[[GULNARA], [GULNARA], [GULNARA]],
    ]);
    expect(asked().toSorted()).toEqual(['getParticipants', 'getPolis']);
  });

  it('внешняя без ведущего — вправе любой организатор', async () => {
    stand.seed({ ownPolisId: TEAM });
    const goal = { projectId: PROJECT, name: 'open-polis' };
    stand.seedOther({ inside: { goal, order: 1 } });
    const nested = await one(OTHER);
    expect(nested?.acceptorIds?.toSorted()).toEqual([LEADER, MARAT].toSorted());
  });

  it('дела нескольких полисов — все; незнакомых просто нет', async () => {
    stand.seed();
    stand.seedOther({ polisId: NEXT });
    const ids = async (input: object) =>
      (await list(input)).map(({ projectId }) => projectId).toSorted();
    const both = [PROJECT, OTHER].toSorted();
    expect(await ids({ polisIds: [POLIS, NEXT] })).toEqual(both);
    expect(await ids({ polisIds: [] })).toEqual([]);
    expect(await ids({ projectIds: [PROJECT, testUuid('no')] })).toEqual([
      PROJECT,
    ]);
  });

  it('«Полис» не ответил — отказ, а не «принять некому»', async () => {
    stand.seedGoals();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await ask({ polisIds: [POLIS] }), 'POLIS_NOT_FOUND');
  });

  it('названо одно из двух, и не человеком', async () => {
    expectErr(await ask({}), 'INPUT_VALIDATION');
    const both = { polisIds: [POLIS], projectIds: [PROJECT] };
    expectErr(await ask(both), 'INPUT_VALIDATION');
    expectErr(await ask({ polisIds: [POLIS] }, as(LEADER)), 'UNAUTHORIZED');
  });
});
