import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetPolisUcDef,
  PolisErrors,
  SetPolisKindUcDef,
} from '@polis/domain/polis/contract';
import { ok, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  ALIEN,
  as,
  fromApp,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  polisAnswer,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Полис меняет вид: кто вправе, что говорят «Полису» и что с делом, чей это
// полис. Куда какому виду можно — в тестах «Полиса», всё вместе — в сборке.

const basis = 'Школа работает дальше, без срока';
const BOTH = [VERA, MARAT];

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.team(VERA, 'project', POLIS, { organizers: BOTH });
});

const change = (input: object = {}, by = MARAT) =>
  createProjectsModule(stand.deps).dispatch(
    {
      uc: 'changePolisKind',
      input: { polisId: TEAM, kind: 'department', basis, ...input },
    } as never,
    as(by),
    // Новый запрос каждый раз: на тот же самый платформа повторит ответ.
    fromApp(),
  );
const settings = () =>
  stand.polis.received.filter(({ def }) => def === SetPolisKindUcDef);

describe('ChangePolisKindUc', () => {
  it.each(['department', 'company'])(
    '%s: полису — вид от имени человека, делу — конец с признаком; стадии как были',
    async (kind) => {
      const before = stand.seed('submitted', { ownPolisId: TEAM }).snapshot();

      expect(expectOk(await change({ kind }))).toEqual({});

      const [call, ...rest] = settings();
      expect(rest).toEqual([]);
      expect(call?.input).toEqual({ polisId: TEAM, kind, basis });
      expect(call?.caller).toBeInstanceOf(SystemCaller);
      expect(call?.caller.subject()?.uuid).toBe(MARAT);
      expect(stand.recorded()).toMatchObject([
        { kind: 'stopped', by: MARAT, reason: basis, became: kind },
      ]);
      const now = stand.repo.restoredOrThrow(PROJECT).snapshot();
      expect(now).toMatchObject({
        state: 'stopped',
        closed: { by: MARAT, at: T1, became: kind, reason: { text: basis } },
      });
      expect(now.stages).toEqual(before.stages);
    },
  );

  it.each([
    ['нет', () => undefined],
    [
      'закрыто раньше',
      () => {
        stand.seed('accepted', { ownPolisId: TEAM });
        stand.given((p) => p.complete(VERA, T0));
      },
    ],
    [
      'цель и чужой проект — не его',
      () => {
        stand.seed();
        const own = { ownPolisId: testUuid('next-team') };
        stand.seedOther({ ...own, name: 'Соседняя' });
      },
    ],
  ])('дела %s — меняется только полис', async (_, given) => {
    given();
    expectOk(await change());
    expect(settings()).toHaveLength(1);
    stand.expectNothingWritten();
  });

  it('открытое внутри не мешает: ни дело, ни полис не спрашивают', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    stand.seedOther({ polisId: TEAM });
    const shop = { polisId: testUuid('shop'), name: 'Касса' };
    const inside = [{ ...shop, kind: 'project', parentId: TEAM }];
    stand.team(VERA, 'project', POLIS, { organizers: BOTH, inside });
    expectOk(await change());
    expect(stand.recorded()).toHaveLength(1);
  });

  it('вид уже такой: дело открыто — довести до конца, нет — POLIS_KIND_SAME', async () => {
    stand.polis.answer(SetPolisKindUcDef, () => ok({ changed: false }));
    expectErr(await change(), 'POLIS_KIND_SAME');
    stand.expectNothingWritten();

    stand.seed('next', { ownPolisId: TEAM });
    expectOk(await change());
    expect(stand.recorded()).toMatchObject([{ became: 'department' }]);
    stand.repo.seed(stand.repo.restoredOrThrow(PROJECT).snapshot());
    expectErr(await change(), 'POLIS_KIND_SAME');
    expect(stand.recorded()).toHaveLength(1);
  });

  it.each([
    PolisErrors.CLOSED,
    PolisErrors.KIND_FINAL,
    PolisErrors.PLACE_FORBIDDEN,
  ])('«Полис» отказал — дело открыто, записи нет: %#', async (error) => {
    stand.seed('next', { ownPolisId: TEAM });
    const refused = error.err();
    stand.polis.answer(SetPolisKindUcDef, () => refused);
    expect(await change()).toMatchObject({ error: refused.error });
    stand.expectNothingWritten();
    expect(stand.repo.restoredOrThrow(PROJECT).isOpen).toBe(true);
  });

  it.each([
    ['организатор только полиса', VERA],
    ['организатор только родителя', LEADER],
    ['член обоих', OLEG],
    ['посторонний', ALIEN],
  ])('%s — отказ раньше всего, что скажет полис', async (_, by) => {
    stand.seed('next', { ownPolisId: TEAM });
    const res = await change({}, by);
    const { payload } = expectErr(res, 'ACCESS_DENIED');
    expect(payload).toMatchObject({ rule: 'canChangeKind' });
    expect(settings()).toEqual([]);
    stand.expectNothingWritten();
  });

  it('стоит сам — POLIS_PARENT_ABSENT, и тому, кто его ведёт; полиса нет — POLIS_NOT_FOUND', async () => {
    const alone = { polisId: POLIS };
    expectErr(await change(alone, LEADER), 'POLIS_PARENT_ABSENT');
    expectErr(await change(alone, ALIEN), 'POLIS_PARENT_ABSENT');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: TEAM }),
    );
    expectErr(await change(), 'POLIS_NOT_FOUND');
    expect(settings()).toEqual([]);
  });

  it('проектом не сделать, причина обязательна — INPUT_VALIDATION', async () => {
    for (const wrong of [{ kind: 'project' }, { basis: ' ' }]) {
      expectErr(await change(wrong), 'INPUT_VALIDATION');
    }
    expect(settings()).toEqual([]);
  });
});

describe('дело, чей полис стал компанией', () => {
  // О людях вложенной компании «Полис» без `nested` не говорит.
  const answer = () => {
    const head = { polisId: POLIS, name: 'u7-dev' };
    const team = { polisId: TEAM, name: 'Команда', kind: 'company' };
    const leader = { personId: VERA };
    stand.polis.answer(GetPolisUcDef, (input) =>
      polisAnswer(
        head,
        [LEADER],
        [LEADER],
        [
          {
            ...{ ...team, parentId: POLIS },
            ...(input.nested && { leader, members: [] }),
          },
        ],
      ),
    );
  };
  const ask = (uc: string, input: object) =>
    createProjectsModule(stand.deps).dispatch(
      { uc, input } as never,
      as(ALIEN),
      TEST_TRACE,
    );

  it('читается и само, и в списке: кто ведёт полис и кем он стал', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    expectOk(await change({ kind: 'company' }));
    answer();
    const said = {
      manager: { personId: VERA },
      state: 'stopped',
      closed: { became: 'company', by: { personId: MARAT } },
    };

    const project = await ask('getProject', { projectId: PROJECT });
    expect(expectOk(project)).toMatchObject(said);
    const list = await ask('listProjects', { polisId: POLIS });
    expect(expectOk(list)).toMatchObject([said]);
  });
});
