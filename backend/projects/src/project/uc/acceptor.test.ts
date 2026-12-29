import { beforeEach, describe, expect, it } from 'bun:test';
import { GetParticipantsUcDef } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  as,
  GOALS,
  GULNARA,
  LEADER,
  MARAT,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Назван принимающий — кто вправе и кого спрашивают. У вложенной — `nested-goals.test`.

const reason = 'Её слово решает';
const words = 'Удобно';
const input = { projectId: PROJECT, words };
const uc = 'completeProject';

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
});

const act = (uc: string, input: object, by: string) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    TEST_TRACE,
  );

const name = (acceptorId = GULNARA) =>
  stand.given((p) => p.assignAcceptor({ acceptorId, reason }, LEADER, T0));

describe('completeProject: принимающий назван', () => {
  it('участница вправе, организатор и руководитель — нет; о ней спросили полис, где стоит цель', async () => {
    stand.seed();
    name();
    stand.participants({ [POLIS]: [GULNARA] });

    for (const by of [LEADER, MARAT, VERA]) {
      const { payload } = expectErr(await act(uc, input, by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'isAcceptor' });
    }
    stand.expectNothingWritten();

    expectOk(await act(uc, input, GULNARA));
    expect(stand.recorded().at(-1)).toMatchObject({ by: GULNARA, words });
    expect(
      stand.polis.received.slice(-2).map((one) => [one.def.name, one.input]),
    ).toEqual([
      ['getPolis', { polisId: POLIS }],
      ['getParticipants', { polisId: POLIS }],
    ]);
  });

  it('у проекта — участница его полиса, а не компании', async () => {
    stand.seed({ ownPolisId: TEAM });
    stand.team();
    name();
    stand.participants({ [POLIS]: [GULNARA] });
    const { payload } = expectErr(
      await act(uc, input, GULNARA),
      'ACCESS_DENIED',
    );
    expect(payload).toMatchObject({ rule: 'acceptorHere' });

    stand.participants({ [TEAM]: [GULNARA] });
    expectOk(await act(uc, input, GULNARA));
  });

  it('назван организатор — он вправе и без участия, другой организатор — нет', async () => {
    stand.seed();
    name(MARAT);
    stand.participants({});
    expectErr(await act(uc, input, LEADER), 'ACCESS_DENIED');
    expectOk(await act(uc, input, MARAT));
  });

  it('об участниках «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    name();
    stand.polis.answer(GetParticipantsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await act(uc, input, GULNARA), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});

describe.each(['stopProject', 'cancelProject'])(
  '%s: принимающий назван',
  (uc) => {
    it('решает по-прежнему организатор, а не он', async () => {
      stand.seed();
      name();
      stand.participants({ [POLIS]: [GULNARA] });
      const input = { projectId: PROJECT, reason: 'Передумали' };

      const denied = await act(uc, input, GULNARA);
      const { payload } = expectErr(denied, 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'canOrganize' });
      stand.expectNothingWritten();

      expectOk(await act(uc, input, LEADER));
      expect(stand.recorded().at(-1)?.by).toBe(LEADER);
    });
  },
);

describe('чьи слова', () => {
  it.each(['acceptGoal', 'returnGoal'])(
    '%s: со слов заказчика — кто сказал; без них saidBy — отказ ввода',
    async (uc) => {
      stand.seedGoals({ customer: 'Клиника' });
      const said = { projectId: GOALS.submitted, words, saidBy: 'Гульнара' };
      for (const basis of uc === 'acceptGoal' ? ['own'] : ['own', undefined]) {
        const res = await act(uc, { ...said, basis }, VERA);
        const { issues } = expectErr(res, 'INPUT_VALIDATION').payload;
        expect(issues.map(({ message }) => message)).toEqual([
          'saidBy — чьи слова — только вместе с basis: customer, со слов заказчика',
        ]);
      }
      stand.expectNothingWritten();

      expectOk(await act(uc, { ...said, basis: 'customer' }, VERA));
      const decided = { customer: 'Клиника', saidBy: 'Гульнара' };
      expect(
        stand.repo.restoredOrThrow(GOALS.submitted).snapshot(),
      ).toMatchObject({
        nested: {
          [uc === 'acceptGoal' ? 'acceptance' : 'returned']: decided,
        },
      });
    },
  );
});
