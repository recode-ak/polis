import { beforeEach, describe, expect, it } from 'bun:test';
import type { GetPolisUcDef } from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, type InputOf, ok } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetPolisUc } from './get-polis.uc';
import {
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  T0,
  T1,
  VERA,
} from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: GetPolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new GetPolisUc(stand.deps, stand.module);
});

const get = (input: InputOf<typeof GetPolisUcDef>) =>
  uc.handle(input, new GuestCaller(), TEST_TRACE);

describe('GetPolisUc', () => {
  it('компания с именами людей, действующими описанием и путём', async () => {
    const polis = stand.seedWithVera(false);
    expectOk(polis.describe('Приложения', LEADER, T0));
    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T1));
    stand.repo.seed(polis.snapshot());

    const leader = { personId: LEADER, name: 'Нурболат' };
    expect(expectOk(await get({ polisId: POLIS }))).toEqual({
      polisId: POLIS,
      name: 'u7-dev',
      kind: 'company',
      departments: [],
      companies: [],
      inside: [],
      description: { text: 'Приложения', since: T0 },
      since: T0,
      leader,
      voicePath: { text: 'Сдать стадию.', since: T1 },
      members: [
        {
          person: leader,
          since: T0,
          voice: true,
          voiceSince: T0,
          organizerSince: T0,
        },
        { person: { personId: VERA, name: 'Вера' }, since: T0, voice: false },
      ],
    });
  });

  it('организаторы — с днём; у прочих поля нет; руководитель — новый', async () => {
    const polis = stand.seedOrganized();
    const change = { personId: MARAT, basis: 'решили' };
    expectOk(polis.changeLeader(change, VERA, T1));
    const again = { personId: VERA, basis: 'отпуск' };
    expectOk(polis.removeOrganizer(again, MARAT, T1));
    expectOk(polis.addOrganizer(again, MARAT, T1));
    stand.repo.seed(polis.snapshot());

    const { leader, members } = expectOk(await get({ polisId: POLIS }));

    expect(leader.personId).toBe(MARAT);
    const since = members.map(({ person, organizerSince }) => [
      person.personId,
      organizerSince,
    ]);
    expect(since).toEqual([
      [LEADER, T0],
      [VERA, T1],
      [MARAT, T0],
      [OLEG, undefined],
    ]);
  });

  it('по имени — без регистра и лишних пробелов', async () => {
    stand.seed('gis-expert', testUuid('gis'));
    stand.seed();
    expect(expectOk(await get({ name: ' U7-Dev ' })).polisId).toBe(POLIS);
  });

  it('по прежнему имени — та же компания с нынешним', async () => {
    const polis = stand.seed();
    expectOk(polis.rename('u7', LEADER, T1));
    stand.repo.seed(polis.snapshot());
    const found = expectOk(await get({ name: ' U7-Dev ' }));
    expect(found).toMatchObject({ polisId: POLIS, name: 'u7' });
  });

  it('имена спрашивает о руководителе и нынешних членах, о вышедшем — нет', async () => {
    const polis = stand.seedWithVera(false);
    const oleg = { personId: OLEG, voice: false, basis: 'код' };
    expectOk(polis.accept(oleg, LEADER, T1));
    expectOk(polis.leave(undefined, VERA, T1));
    stand.repo.seed(polis.snapshot());
    const asked: string[] = [];
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(...userIds);
      return ok({ users: [], unavailable: [] });
    });

    expectOk(await get({ polisId: POLIS }));

    expect(new Set(asked)).toEqual(new Set([LEADER, OLEG]));
  });

  it('у вложенного — вид и родитель под нынешним именем', async () => {
    const parent = stand.seed();
    stand.seedInside('школа', 'project');
    expectOk(parent.rename('u7', LEADER, T1));
    stand.repo.seed(parent.snapshot());

    const school = expectOk(await get({ polisId: testUuid('школа') }));

    expect(school).toMatchObject({
      kind: 'project',
      parent: { polisId: POLIS, name: 'u7' },
    });
  });

  it('хозяин — у самого полиса и у вложенных; не назван — поля нет', async () => {
    const parent = stand.seed();
    const school = stand.seedInside('школа', 'project');
    stand.seedInside('отдел', 'department');
    const choice = { ownerApp: 'open-school', basis: 'ведём там' };
    expectOk(school.setOwnerApp(choice, LEADER, T1));
    stand.repo.seed(school.snapshot());

    const before = expectOk(await get({ polisId: POLIS }));
    expect(before.ownerApp).toBeUndefined();
    const owners = before.inside.map(({ name, ownerApp }) => [name, ownerApp]);
    expect(owners).toEqual([
      ['школа', 'open-school'],
      ['отдел', undefined],
    ]);

    expectOk(parent.setOwnerApp({ ...choice, ownerApp: 'polis' }, LEADER, T1));
    stand.repo.seed(parent.snapshot());
    const after = expectOk(await get({ polisId: POLIS }));
    expect(after.ownerApp).toBe('polis');
    expect(after.inside).toEqual(before.inside);
  });

  it('по имени — только стоящая сама: вложенный с этим именем не найден', async () => {
    stand.seedInside('u7-dev', 'project', {
      ...{ polisId: testUuid('gis'), name: 'gis-expert' },
    });
    expectErr(await get({ name: 'u7-dev' }), 'POLIS_NOT_FOUND');
    stand.seed();
    expect(expectOk(await get({ name: 'u7-dev' })).polisId).toBe(POLIS);
  });

  describe('кто внутри', () => {
    /** u7-dev: отдел Веры, в нём группа; дочерняя компания, в ней цех. */
    beforeEach(() => {
      stand.seed();
      const child = (name: string) => ({ polisId: testUuid(name), name });
      const design = stand.seedInside('отдел', 'department');
      const vera = { personId: VERA, voice: false, basis: 'дизайн' };
      expectOk(design.accept(vera, LEADER, T1));
      stand.repo.seed(design.snapshot());
      stand.seedInside('группа', 'project', child('отдел'));
      stand.seedInside('дочерняя', 'company');
      const shop = stand.seedInside('цех', 'department', child('дочерняя'));
      const oleg = { personId: OLEG, voice: false, basis: 'код' };
      expectOk(shop.accept(oleg, LEADER, T1));
      stand.repo.seed(shop.snapshot());
    });

    const shown = (polis: {
      inside: { name: string; members?: { person: object }[] }[];
    }) =>
      polis.inside.map(({ name, members }) => [
        name,
        members?.map(({ person }) => person),
      ]);
    const nurbolat = { personId: LEADER, name: 'Нурболат' };
    const vera = { personId: VERA, name: 'Вера' };

    it('люди отделов и проектов — под своим полисом, компании — без людей; среди членов их нет', async () => {
      const polis = expectOk(await get({ polisId: POLIS }));

      expect(shown(polis)).toEqual([
        ['отдел', [nurbolat, vera]],
        ['группа', [nurbolat]],
        ['дочерняя', undefined],
      ]);
      expect(polis.inside[0]).toEqual({
        ...{ polisId: testUuid('отдел'), name: 'отдел', kind: 'department' },
        parentId: POLIS,
        leader: nurbolat,
        members: [
          {
            ...{ person: nurbolat, since: T0, voice: true, voiceSince: T0 },
            organizerSince: T0,
          },
          { person: vera, since: T1, voice: false },
        ],
      });
      expect(polis.inside[2]).not.toHaveProperty('members');
      expect(polis.inside[2]).not.toHaveProperty('leader');
      expect(polis.members.map(({ person }) => person)).toEqual([nurbolat]);
    });

    it('nested — и люди вложенной компании, и всё внутри неё; по имени — так же', async () => {
      const polis = expectOk(await get({ polisId: POLIS, nested: true }));

      expect(shown(polis)).toEqual([
        ['отдел', [nurbolat, vera]],
        ['группа', [nurbolat]],
        ['дочерняя', [nurbolat]],
        ['цех', [nurbolat, { personId: OLEG }]],
      ]);
      expect(polis.inside.map(({ leader }) => leader)).toEqual(
        Array(4).fill(nurbolat),
      );
      const named = await get({ name: 'u7-dev', nested: true });
      expect(expectOk(named)).toEqual(polis);
    });

    it('руководитель вложенного — его собственный, а не руководитель компании', async () => {
      const design = stand.repo.restoredOrThrow(testUuid('отдел'));
      const decision = { personId: VERA, basis: 'дизайн' };
      expectOk(design.grantVoice(decision, LEADER, T1));
      expectOk(design.addOrganizer(decision, LEADER, T1));
      expectOk(design.changeLeader(decision, LEADER, T1));
      stand.repo.seed(design.snapshot());
      const polis = expectOk(await get({ polisId: POLIS }));
      expect(polis.leader).toEqual(nurbolat);
      expect(polis.inside[0]?.leader).toEqual(vera);
    });

    it('списки — id и имя стоящих прямо здесь; с nested те же', async () => {
      const listed = (name: string) => ({ polisId: testUuid(name), name });
      const lists = {
        departments: [listed('отдел')],
        companies: [listed('дочерняя')],
      };
      for (const nested of [false, true]) {
        const polis = expectOk(await get({ polisId: POLIS, nested }));
        expect(polis).toMatchObject(lists);
      }
    });

    it('у подразделения нет companies, у проекта — обоих; подразделение в подразделении — и в списке, и в inside с людьми', async () => {
      const parent = { polisId: testUuid('отдел'), name: 'отдел' };
      stand.seedInside('макеты', 'department', parent);

      const design = expectOk(await get({ polisId: parent.polisId }));
      expect(design.departments).toEqual([
        { polisId: testUuid('макеты'), name: 'макеты' },
      ]);
      expect(design).not.toHaveProperty('companies');
      expect(shown(design)).toEqual([
        ['группа', [nurbolat]],
        ['макеты', [nurbolat]],
      ]);

      const team = expectOk(await get({ polisId: testUuid('группа') }));
      expect(team).not.toHaveProperty('departments');
      expect(team).not.toHaveProperty('companies');
    });

    it('nested: false — то же, что не назвать; не флаг — отказ', async () => {
      const silent = expectOk(await get({ polisId: POLIS }));
      const said = expectOk(await get({ polisId: POLIS, nested: false }));
      expect(said).toEqual(silent);
      const wrong = { polisId: POLIS, nested: 'да' } as never;
      expectErr(await get(wrong), 'INPUT_VALIDATION');
    });
  });

  it('пустое имя — нужен текст', async () => {
    for (const name of ['', '   ']) {
      const res = await get({ name });
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        { path: 'name', message: 'Нужен текст: пустое не подходит' },
      ]);
    }
  });

  it('сервис людей человека не знает или молчит — без имени, а не отказ', async () => {
    stand.seed();
    stand.know({});
    const unknown = expectOk(await get({ polisId: POLIS }));
    stand.silence();
    const silent = expectOk(await get({ polisId: POLIS }));
    for (const { leader, members } of [unknown, silent]) {
      expect(leader).toStrictEqual({ personId: LEADER });
      expect(members[0]?.person).toStrictEqual({ personId: LEADER });
    }
  });

  it('нет компании — POLIS_NOT_FOUND с тем, что искали', async () => {
    for (const input of [{ polisId: testUuid('missing') }, { name: 'нет' }]) {
      const asked = { ...input, nested: true };
      const error = expectErr(await get(asked), 'POLIS_NOT_FOUND');
      expect(error.payload).toEqual(input);
    }
  });

  it('оба поля, ни одного, лишнее, опечатка, не объект — отказ говорит, что нужно одно', async () => {
    const both = { polisId: POLIS, name: 'u7-dev' };
    const extra = { name: 'u7-dev', at: 0 };
    for (const input of [both, extra, {}, { nmae: 'u7-dev' }, 'u7-dev']) {
      const res = await uc.handle(
        input as { name: string },
        new GuestCaller(),
        TEST_TRACE,
      );
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        {
          path: '',
          message: 'Нужно одно из двух: идентификатор компании или имя',
        },
      ]);
    }
  });

  it('сервис людей сломался — его отказ как есть', async () => {
    stand.seed();
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await get({ polisId: POLIS }), 'SERVER_INTERNAL');
  });
});
