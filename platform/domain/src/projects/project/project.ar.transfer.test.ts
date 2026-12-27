import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { Acceptors, Company } from './company';
import type { ProjectAr } from './project.ar';
import {
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  POLIS,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withFirst,
} from './project.ar.fixture';

const GIS = { polisId: testUuid('gis-expert'), name: 'gis-expert' };
const U7 = { polisId: POLIS, name: 'u7-dev' };
const reason = 'Делает его\nуже gis-expert';

const GULNARA = testUuid('gulnara');

/** Кто в новом полисе вправе принимать. */
const acceptors = (...ids: string[]) =>
  new Acceptors(
    new Company({ members: [] }),
    ids.map((personId) => ({ person: { personId }, periods: [{}] })),
  );

const transfer = (
  project: ProjectAr,
  polis = GIS,
  fromName = U7.name,
  of = acceptors(),
) => project.transfer({ polis, fromName, reason, acceptors: of }, OLEG, T4);

describe('ProjectAr.transfer', () => {
  it('новый полис; в записи — причина, автор, день, куда и откуда', () => {
    const project = create();

    expectOk(transfer(project));

    expect(project.polisId).toBe(GIS.polisId);
    expect(lastRecord(project)).toEqual({
      ...{ kind: 'changed', no: 2, at: T4, by: OLEG, reason },
      ...{ polis: GIS, was: { polis: U7 } },
    });
  });

  it('остальное то же: план, приёмка, сроки, счёт, правка результата, руководитель, имена', () => {
    const said = { customer: 'Клиника', due: '2027-06-01' };
    const project = withFirst('accepted', said);
    const renamed = { name: 'polis', result: 'Работает', due: '2027-07-01' };
    expectOk(project.changeDetails({ ...renamed, reason }, LEADER, T1));
    const dropped = { stage: 2, reason };
    expectOk(project.removeStage(dropped, VERA, T3));
    const before = project.snapshot();
    expect(before).toMatchObject({
      ...{ formerNames: ['open-polis'], dueMoves: 1, resultChangedAt: T1 },
      ...{ stages: [{ state: 'accepted' }], dropped: [{ stage: 2 }] },
    });

    expectOk(transfer(project));

    expect(project.snapshot()).toEqual({
      ...before,
      polisId: GIS.polisId,
      lastRecord: before.lastRecord + 1,
      updatedAt: T4,
      version: expect.any(Number),
    });
  });

  it('вернули обратно — каждая запись говорит, откуда', () => {
    const project = create();
    expectOk(transfer(project));

    expectOk(transfer(project, U7, GIS.name));

    expect(project.polisId).toBe(POLIS);
    expect(lastRecord(project)).toMatchObject({
      polis: U7,
      was: { polis: GIS },
    });
  });

  it('уже там — PROJECT_NOTHING_CHANGED', () => {
    const project = create();
    expectErr(transfer(project, U7), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 1);
  });

  it('закрыт, выполнен или остановлен, — PROJECT_CLOSED, и в том же полисе', () => {
    const completed = allAccepted();
    expectOk(completed.complete(LEADER, T3));
    const stopped = create();
    expectOk(stopped.stop('так', LEADER, T2));

    for (const [project, state] of [
      [completed, 'completed'],
      [stopped, 'stopped'],
    ] as const) {
      const records = project.snapshot().lastRecord;
      for (const polis of [GIS, U7]) {
        const { payload } = expectErr(
          transfer(project, polis),
          'PROJECT_CLOSED',
        );
        expect(payload).toEqual({ state });
      }
      expect(project.polisId).toBe(POLIS);
      expectUntouched(project, records);
    }
  });

  it('принимающего в новом полисе нет — снят той же записью, и видно, кто был', () => {
    const project = create();
    const named = { acceptorId: GULNARA, reason };
    expectOk(project.assignAcceptor(named, LEADER, T1));

    expectOk(transfer(project, GIS, U7.name, acceptors(OLEG)));

    expect(project.acceptorId).toBeUndefined();
    expect(lastRecord(project)).toEqual({
      ...{ kind: 'changed', no: 3, at: T4, by: OLEG, reason, polis: GIS },
      ...{ acceptorId: null, was: { polis: U7, acceptorId: GULNARA } },
    });
  });

  it('принимающий есть и в новом полисе — остался, запись о нём молчит', () => {
    const project = create();
    const named = { acceptorId: GULNARA, reason };
    expectOk(project.assignAcceptor(named, LEADER, T1));

    expectOk(transfer(project, GIS, U7.name, acceptors(OLEG, GULNARA)));

    expect(project.acceptorId).toBe(GULNARA);
    expect(lastRecord(project)).toEqual({
      ...{ kind: 'changed', no: 3, at: T4, by: OLEG, reason },
      ...{ polis: GIS, was: { polis: U7 } },
    });
  });

  it('правка проекта полиса не называет', () => {
    const project = create();
    expectOk(project.changeDetails({ name: 'polis' }, LEADER, T1));
    const record = lastRecord(project);
    expect(record).not.toHaveProperty('polis');
    expect(record?.was).toEqual({ name: 'open-polis' });
  });
});
