import { beforeEach, describe, expect, it } from 'bun:test';
import { ClosePolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { ok, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  as,
  GULNARA,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Проект закрыт — закрыт и его полис: что говорят «Полису», когда и чего ему
// не говорят. Что делает сам полис — в тестах «Полиса».

const reason = 'Передумали';
const WAYS = [
  ['completeProject', {}, 'Проект «open-polis» выполнен'],
  ['stopProject', { reason }, 'Проект «open-polis» остановлен'],
  ['cancelProject', { reason }, 'Проект «open-polis» отменён'],
] as const;
const closed = { at: T0, basis: 'Проект «Заказ» выполнен' };
const moved = [{ personId: OLEG, voice: true }];

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.team();
  stand.polis.answer(ClosePolisUcDef, () => ok({ moved }));
});

const act = (uc: string, input: object = {}, by = VERA) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input: { projectId: PROJECT, ...input } } as never,
    as(by),
    TEST_TRACE,
  );
const closings = () =>
  stand.polis.received.filter(({ def }) => def.name === 'closePolis');

describe.each(WAYS)('%s', (uc, input, basis) => {
  it('проект: свой полис закрыт от имени человека, основание — чем кончилось; в ответе — кто перешёл', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });

    expect(expectOk(await act(uc, input))).toEqual({ moved });

    const [call, ...rest] = closings();
    expect(rest).toEqual([]);
    expect(call?.input).toEqual({ polisId: TEAM, basis });
    expect(call?.caller).toBeInstanceOf(SystemCaller);
    expect(call?.caller.subject()?.uuid).toBe(VERA);
    expect(stand.recorded()).toMatchObject([{ by: VERA }]);
  });

  it('цель: полиса не касается, ответ пуст', async () => {
    stand.seed('accepted');
    stand.seedOther({ name: 'Соседняя' });

    expect(expectOk(await act(uc, input, LEADER))).toEqual({});

    expect(closings()).toEqual([]);
  });

  it('«Полис» не закрылся — дело открыто, записи нет', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    stand.polis.answer(ClosePolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: TEAM }),
    );
    expectErr(await act(uc, input), 'POLIS_NOT_FOUND');
    stand.expectNothingWritten();
  });

  it('право, повтор — отказ раньше полиса', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    expectErr(await act(uc, input, LEADER), 'ACCESS_DENIED');
    stand.given((p) => p.stop('так', VERA, T0));
    expectErr(await act(uc, input), 'PROJECT_CLOSED');
    expect(closings()).toEqual([]);
    stand.expectNothingWritten();
  });

  it('полис сменил вид, внутри открытая цель — дело закрыто, а не «внутри открыто»', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    stand.given((p) => p.become('department', 'так', VERA, T0));
    stand.seedOther({ polisId: TEAM });
    const { payload } = expectErr(await act(uc, input), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped', became: 'department' });
    expect(closings()).toEqual([]);
    stand.expectNothingWritten();
  });

  it('внутри открыто — отказ с перечнем: дела, и полис без дела; закрытое не мешает', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    const [goal, deal] = [testUuid('goal'), testUuid('deal')];
    const [shop, bare] = [testUuid('shop'), testUuid('bare')];
    const [done, shut] = [testUuid('done'), testUuid('shut')];
    const at = { polisId: TEAM };
    stand.seedOther({ ...at, uuid: goal, name: 'Цель' });
    stand.seedOther({ ...at, uuid: deal, name: 'Касса', ownPolisId: shop });
    stand.seedOther({ ...at, uuid: done, name: 'Было' }, (p) =>
      p.stop('так', OLEG, T0),
    );
    const polis = { kind: 'project', parentId: TEAM };
    const inside = [
      { ...polis, polisId: shop, name: 'Касса' },
      { ...polis, polisId: bare, name: 'Без дела' },
      { ...polis, polisId: shut, name: 'Было', closed },
      { ...polis, polisId: testUuid('deep'), name: 'Г', parentId: bare },
    ];
    stand.team(VERA, 'project', POLIS, { inside });

    const { payload } = expectErr(await act(uc, input), 'PROJECT_INSIDE_OPEN');

    expect(payload).toEqual({
      projects: [
        { projectId: goal, name: 'Цель' },
        { projectId: deal, name: 'Касса' },
      ],
      polises: [{ polisId: bare, name: 'Без дела' }],
      tasks: [],
    });
    expect(closings()).toEqual([]);
    stand.expectNothingWritten();
  });
});

describe('закрыть нельзя — полис не тронут', () => {
  it('стадии не приняты', async () => {
    stand.seed('submitted', { ownPolisId: TEAM });
    expectErr(await act('completeProject'), 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(closings()).toEqual([]);
    stand.expectNothingWritten();
  });

  it('закрывает принимающий — участник, не организатор: полис закрыт от его имени', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    const acceptor = { acceptorId: GULNARA, reason };
    stand.given((p) => p.assignAcceptor(acceptor, VERA, T0));
    stand.participants({ [TEAM]: [GULNARA] });

    expectOk(await act('completeProject', {}, GULNARA));

    expect(closings()[0]?.caller.subject()?.uuid).toBe(GULNARA);
  });
});

describe('закрытый полис дел не берёт', () => {
  const NEW = { polisId: TEAM, name: 'Касса', result: 'Есть', managerId: VERA };
  const create = (input: object = {}) =>
    createProjectsModule(stand.deps).dispatch(
      { uc: 'createProject', input: { ...NEW, ...input } } as never,
      as(VERA),
      TEST_TRACE,
    );

  it('завести — POLIS_CLOSED; повтор с занятым id слышит «id занят»', async () => {
    stand.team(VERA, 'project', POLIS, { closed });
    stand.seed();
    expectErr(await create(), 'POLIS_CLOSED');
    const again = await create({ projectId: PROJECT });
    expectErr(again, 'PROJECT_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it('передать туда — POLIS_CLOSED', async () => {
    stand.team(VERA, 'project', POLIS, { closed, organizers: [LEADER, VERA] });
    stand.seed();
    const res = await act('transferProject', { polisId: TEAM, reason }, LEADER);
    expectErr(res, 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });
});
