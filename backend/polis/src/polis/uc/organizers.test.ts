import { beforeEach, describe, expect, it } from 'bun:test';
import { PolisModuleDef } from '@polis/domain/polis';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import {
  as,
  DANA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  T0,
  VERA,
} from './polis-uc.fixture';

// Организатор ведёт компанию наравне с руководителем. Что делает каждое
// действие — в его тесте, здесь — кто вправе.

const NEW = testUuid('saule');
/** Участник с самого начала. */
const ERMEK = testUuid('ermek');
const basis = 'так решили';
const RULE = 'canOrganize';

/** Вход каждого действия организатора; Марат — второй организатор. */
const INPUTS: Readonly<Record<string, object>> = {
  foundPolis: {
    ...{ parentId: POLIS, kind: 'project', name: 'U7 School' },
    ...{ leaderId: NEW, basis },
  },
  renamePolis: { name: 'u7' },
  describePolis: { description: 'Живём как полис' },
  setVoicePath: { text: 'Сдать стадию.' },
  acceptMember: { personId: NEW, voice: false, basis },
  grantVoice: { personId: DANA, basis },
  revokeVoice: { personId: OLEG, basis },
  excludeMember: { personId: OLEG, basis },
  addOrganizer: { personId: OLEG, basis },
  removeOrganizer: { personId: MARAT, basis },
  changeLeader: { personId: MARAT, basis },
  setOwnerApp: { ownerApp: 'open-school', basis },
  openEnrollment: {},
  closeEnrollment: {},
  addParticipant: { personId: NEW },
  endParticipation: { personId: ERMEK, basis },
  setOutcome: { personId: ERMEK, outcome: 'Пройден' },
};

/** Из описаний модуля: новое действие без входа выше не пройдёт. */
const ACTIONS = PolisModuleDef.useCases
  .filter(({ policy }) => 'name' in policy && policy.name === RULE)
  .map(({ name }) => String(name));

let stand: PolisUcStand;
beforeEach(() => {
  stand = new PolisUcStand();
  stand.know({ [NEW]: 'Сауле' });
  const polis = stand.seedWithDana();
  const ermek = { personId: ERMEK, periodId: testUuid('p1') };
  expectOk(polis.addParticipant(ermek, LEADER, T0));
  stand.repo.seed(polis.snapshot());
});

/** Заводят внутри компании — она родитель; прочее — о ней самой. */
const act = (uc: string, by: string) => {
  if (uc === 'closeEnrollment') {
    const polis = stand.repo.restoredOrThrow(POLIS);
    expectOk(polis.openEnrollment(LEADER, T0));
    stand.repo.seed(polis.snapshot());
  }
  const input = {
    ...(uc !== 'foundPolis' && { polisId: POLIS }),
    ...INPUTS[uc],
  };
  return createPolisModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    TEST_TRACE,
  );
};

describe('действия организатора компании', () => {
  it('все действия, кроме регистрации, того, что зовут «Проекты», входа из родителя, правки своих слов и того, что каждый делает за себя', () => {
    expect([...ACTIONS].sort()).toEqual(Object.keys(INPUTS).sort());
    const others = PolisModuleDef.useCases
      .filter(({ type, name }) => type === 'command' && !(name in INPUTS))
      .map(({ name }) => String(name));
    expect(others.sort()).toEqual([
      'closePolis',
      'correctBasis',
      'enterPolis',
      'joinPolis',
      'leaveParticipation',
      'leavePolis',
      'registerPolis',
      'setPolisKind',
    ]);
  });

  it.each(ACTIONS)(
    '%s: организатор, не руководитель, — можно, автор — он',
    async (uc) => {
      expectOk(await act(uc, VERA));
      expect(stand.ctx.published).toMatchObject([{ payload: { by: VERA } }]);
    },
  );

  it.each(ACTIONS)(
    '%s: член с голосом — отказ говорит, кто может',
    async (uc) => {
      const { payload } = expectErr(await act(uc, OLEG), 'ACCESS_DENIED');
      expect(payload).toEqual({
        rule: RULE,
        denyMessage: 'Это может только организатор этого полиса.',
      });
      stand.expectNothingWritten();
    },
  );
});
