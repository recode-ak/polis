import { beforeEach, describe, expect, it } from 'bun:test';
import { GetParticipantsUcDef } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  as,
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

// Назван принимающий — кто вправе и кого спрашивают; у всех трёх действий одно.

const reason = 'Её слово решает';
const first = { projectId: PROJECT, stage: 1 };
const ACTIONS = [
  ['acceptStage', 'submitted', { ...first, words: 'Да', basis: 'own' }],
  ['returnStage', 'submitted', { ...first, words: 'Нет цен' }],
  ['completeProject', 'accepted', { projectId: PROJECT }],
] as const;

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

describe.each(ACTIONS)('%s: принимающий назван', (uc, reached, input) => {
  it('участница вправе, организатор и руководитель — нет; о ней спросили полис, где стоит цель', async () => {
    stand.seed(reached);
    name();
    stand.participants({ [POLIS]: [GULNARA] });

    for (const by of [LEADER, MARAT, VERA]) {
      const { payload } = expectErr(await act(uc, input, by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'isAcceptor' });
    }
    stand.expectNothingWritten();

    expectOk(await act(uc, input, GULNARA));
    expect(stand.recorded().at(-1)?.by).toBe(GULNARA);
    expect(
      stand.polis.received.slice(-2).map((one) => [one.def.name, one.input]),
    ).toEqual([
      ['getPolis', { polisId: POLIS }],
      ['getParticipants', { polisId: POLIS }],
    ]);
  });

  it('у проекта — участница его полиса, а не компании', async () => {
    stand.seed(reached, { ownPolisId: TEAM });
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
    stand.seed(reached);
    name(MARAT);
    stand.participants({});
    expectErr(await act(uc, input, LEADER), 'ACCESS_DENIED');
    expectOk(await act(uc, input, MARAT));
  });

  it('об участниках «Полис» не ответил — его отказ как есть', async () => {
    stand.seed(reached);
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
      stand.seed('submitted');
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

describe('стадий нет, принимающий назван', () => {
  it('закрывает словами он: организатору — отказ права', async () => {
    stand.seedOther({}, (p) =>
      p.assignAcceptor({ acceptorId: GULNARA, reason }, LEADER, T0),
    );
    stand.participants({ [POLIS]: [GULNARA] });
    const input = { projectId: testUuid('other-project'), words: 'Удобно' };

    const denied = await act('completeProject', input, LEADER);
    const { payload } = expectErr(denied, 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'isAcceptor' });
    stand.expectNothingWritten();

    expectOk(await act('completeProject', input, GULNARA));
    expect(stand.recorded().at(-1)).toMatchObject({
      ...{ by: GULNARA, words: 'Удобно' },
    });
  });
});

describe('чьи слова', () => {
  it.each(ACTIONS.slice(0, 2))(
    '%s: со слов заказчика — кто сказал; без них saidBy — отказ ввода',
    async (uc, reached, input) => {
      stand.seed(reached, { customer: 'Клиника' });
      for (const basis of uc === 'acceptStage' ? ['own'] : ['own', undefined]) {
        const said = { ...input, basis, saidBy: 'Гульнара' };
        const res = await act(uc, said, LEADER);
        const { issues } = expectErr(res, 'INPUT_VALIDATION').payload;
        expect(issues.map(({ message }) => message)).toEqual([
          'saidBy — чьи слова — только вместе с basis: customer, со слов заказчика',
        ]);
      }
      stand.expectNothingWritten();

      const said = { ...input, basis: 'customer', saidBy: 'Гульнара' };
      expectOk(await act(uc, said, LEADER));
      expect(stand.recorded().at(-1)).toMatchObject({
        ...{ by: LEADER, customer: 'Клиника', saidBy: 'Гульнара' },
      });
    },
  );
});
