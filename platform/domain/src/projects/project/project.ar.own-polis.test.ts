import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { Acceptors, Company } from './company';
import type { ProjectAr } from './project.ar';
import {
  accept,
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  POLIS,
  stageInput,
  T1,
  T2,
  T3,
  T4,
  TEAM,
  VERA,
  withFirst,
} from './project.ar.fixture';

// Цели дают свой полис: дальше это проект, а прошлое при ней.

const OWN = { polisId: TEAM, name: 'Команда' };
const reason = 'Выросла:\nнужна своя команда';
const GULNARA = testUuid('gulnara');

/** Кто в своём полисе вправе принимать. */
const acceptors = (...ids: string[]) =>
  new Acceptors(
    new Company({ members: [] }),
    ids.map((personId) => ({ person: { personId }, periods: [{}] })),
  );

/** Полис ведёт Олег, а цель вела Вера. */
const give = (project: ProjectAr, of = acceptors()) =>
  project.giveOwnPolis(
    { ownPolis: OWN, managerId: OLEG, reason, acceptors: of },
    LEADER,
    T4,
  );

const withAcceptor = (acceptorId: string) => {
  const project = create();
  expectOk(project.assignAcceptor({ acceptorId, reason }, LEADER, T1));
  return project;
};

describe('ProjectAr.giveOwnPolis', () => {
  it('свой полис назван, руководителя у дела больше нет; в записи — какой, кто ведёт, кто вёл и почему', () => {
    const project = create();

    expectOk(give(project));

    expect(project.ownPolisId).toBe(TEAM);
    expect(project.polisId).toBe(POLIS);
    expect(project.isManagedBy(VERA)).toBe(false);
    expect(lastRecord(project)).toEqual({
      ...{ kind: 'ownPolisGiven', no: 2, at: T4, by: LEADER, reason },
      ...{ ownPolis: OWN, managerId: OLEG, was: { managerId: VERA } },
    });
  });

  it('остальное то же: id, план, приёмка, сроки, счёт, имена, даты', () => {
    const said = { customer: 'Клиника', due: '2027-06-01' };
    const project = withFirst('accepted', said);
    const renamed = { name: 'polis', result: 'Работает', due: '2027-07-01' };
    expectOk(project.changeDetails({ ...renamed, reason }, LEADER, T1));
    expectOk(project.removeStage({ stage: 2, reason }, VERA, T3));
    const before = project.snapshot();
    expect(before).toMatchObject({
      ...{ formerNames: ['open-polis'], dueMoves: 1, resultChangedAt: T1 },
    });

    expectOk(give(project));

    const { managerId: _, ...rest } = before;
    expect(JSON.parse(JSON.stringify(project.snapshot()))).toEqual(
      JSON.parse(
        JSON.stringify({
          ...rest,
          ownPolisId: TEAM,
          lastRecord: before.lastRecord + 1,
          updatedAt: T4,
          version: project.snapshot().version,
        }),
      ),
    );
  });

  it('дальше живёт как проект: план меняют, стадию проходят, закрывают', () => {
    const project = create();
    expectOk(give(project));

    expectOk(project.addStage(stageInput('Показ'), OLEG, T4));
    accept(project, 1, { at: T4 });
    expectOk(project.complete(LEADER, T4));

    expect(project.isOpen).toBe(false);
    expect(project.ownPolisId).toBe(TEAM);
  });

  it('принимающий, которого в новом полисе нет, снят той же записью', () => {
    const project = withAcceptor(GULNARA);

    expectOk(give(project, acceptors(OLEG)));

    expect(project.acceptorId).toBeUndefined();
    expect(lastRecord(project)).toMatchObject({
      ...{ no: 3, acceptorId: null },
      was: { managerId: VERA, acceptorId: GULNARA },
    });
  });

  it('принимающий, который там есть, остался, и запись о нём молчит', () => {
    const project = withAcceptor(GULNARA);

    expectOk(give(project, acceptors(GULNARA)));

    expect(project.acceptorId).toBe(GULNARA);
    const record = lastRecord(project);
    expect(record).not.toHaveProperty('acceptorId');
    expect(record?.was).toEqual({ managerId: VERA });
  });

  it('причину исправляет автор — новой записью', () => {
    const project = create();
    expectOk(give(project));
    const fix = { record: 2, field: 'reason', text: 'Так решили' } as const;
    expectOk(project.correctWords({ ...fix, was: reason }, LEADER, T4));
    expect(lastRecord(project)).toMatchObject({ ...fix, no: 3 });
  });

  it('закрытая цель — отказ, записи нет', () => {
    const completed = allAccepted();
    expectOk(completed.complete(LEADER, T4));
    const cancelled = create();
    expectOk(cancelled.cancel(reason, LEADER, T2));

    for (const project of [completed, cancelled]) {
      const { lastRecord: records } = project.snapshot();
      expectErr(give(project), 'PROJECT_CLOSED');
      expect(project.ownPolisId).toBeUndefined();
      expectUntouched(project, records);
    }
  });
});
