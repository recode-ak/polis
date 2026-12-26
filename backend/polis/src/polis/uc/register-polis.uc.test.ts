import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import {
  as,
  LEADER,
  MARAT,
  OLEG,
  PolisUcStand,
  T1,
  VERA,
} from './polis-uc.fixture';
import { RegisterPolisUc } from './register-polis.uc';

let stand: PolisUcStand;
let uc: RegisterPolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new RegisterPolisUc(stand.deps, stand.module);
});

/** Заводит Марат: сам он в компанию не входит, пока себя не назвал. */
const VALID = { name: 'u7-dev', leaderId: LEADER, basis: 'делаем приложения' };
const register = (input = {}) =>
  uc.handle({ ...VALID, ...input }, as(MARAT), TEST_TRACE);

describe('RegisterPolisUc', () => {
  it('компания записана: ведёт названный, автор — вызывающий, день — часы; события', async () => {
    const res = await register({
      ...{ name: ' u7-dev ', description: 'Приложения' },
      organizerIds: [VERA],
    });

    const { polisId } = expectOk(res);
    const polis = stand.repo.restoredOrThrow(polisId);
    expect(polis.details()).toMatchObject({
      ...{ name: 'u7-dev', kind: 'company', parentId: undefined },
      description: { text: 'Приложения', since: T1 },
      leaderId: LEADER,
      since: T1,
      members: [
        { personId: LEADER, voice: true, organizerSince: T1 },
        { personId: VERA, voice: true, organizerSince: T1 },
      ],
    });
    const { basis } = VALID;
    const said = { at: T1, by: MARAT };
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'polis.polis.registered',
        payload: { ...said, personId: LEADER, basis },
      },
      { name: 'polis.polis.described', payload: said },
      { name: 'polis.polis.accepted', payload: { ...said, personId: VERA } },
      {
        name: 'polis.polis.organizerAdded',
        payload: { ...said, personId: VERA, basis },
      },
    ]);
  });

  it('кого-то из названных сервис людей не знает — POLIS_PERSON_UNKNOWN', async () => {
    for (const input of [
      { leaderId: OLEG },
      { organizerIds: [VERA, OLEG, OLEG] },
    ]) {
      const error = expectErr(await register(input), 'POLIS_PERSON_UNKNOWN');
      expect(error.payload).toEqual({ personIds: [OLEG] });
    }
    stand.expectNothingWritten();
  });

  it('сервис людей молчит — SERVICE_UNAVAILABLE, компании нет', async () => {
    stand.silence();
    expectErr(await register(), 'SERVICE_UNAVAILABLE');
    stand.expectNothingWritten();
  });

  it('хозяин назван — у полиса и в первой записи; не назван — поля нет', async () => {
    const owned = expectOk(await register({ ownerApp: 'u7-dev' }));
    const plain = expectOk(await register({ name: 'gis-expert' }));

    const ownerOf = (id: string) =>
      stand.repo.restoredOrThrow(id).details().ownerApp;
    expect(ownerOf(owned.polisId)).toBe('u7-dev');
    expect(ownerOf(plain.polisId)).toBeUndefined();
    const [first, second] = stand.ctx.published.map(({ payload }) => payload);
    expect(first).toMatchObject({ no: 1, ownerApp: 'u7-dev' });
    expect(second).not.toHaveProperty('ownerApp');
  });

  it('имени хозяина нет в списке — отказ называет верные', async () => {
    const res = await register({ ownerApp: 'openschool' });
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'ownerApp',
        message:
          'Нужно одно из значений: polis, open-users, open-school, u7-dev',
      },
    ]);
    stand.expectNothingWritten();
  });

  it('руководитель или причина не названы, причина пустая — INPUT_VALIDATION', async () => {
    const rejected = [
      [{ leaderId: undefined }, 'leaderId'],
      [{ basis: undefined }, 'basis'],
      [{ basis: '  ' }, 'basis'],
      [{ kind: 'project' }, 'kind'],
    ] as const;
    for (const [input, path] of rejected) {
      const res = await register(input);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toMatchObject([
        { path },
      ]);
    }
    stand.expectNothingWritten();
  });

  it('имя у другой компании — POLIS_NAME_TAKEN', async () => {
    stand.seed('u7-dev');
    expectErr(await register({ name: 'U7-DEV' }), 'POLIS_NAME_TAKEN');
    stand.expectNothingWritten();
  });

  it('имя, которое другая компания оставила, — POLIS_NAME_TAKEN', async () => {
    const polis = stand.seed('u7-dev');
    expectOk(polis.rename('u7', LEADER, T1));
    stand.repo.seed(polis.snapshot());
    expectErr(await register(), 'POLIS_NAME_TAKEN');
    stand.expectNothingWritten();
  });

  it('имя у полиса внутри другого — не помеха', async () => {
    stand.seed('gis-expert');
    stand.seedInside('u7-dev');
    expectOk(await register());
  });

  it('служебный знак в описании — INPUT_VALIDATION', async () => {
    const res = await register({ description: 'Приложения\u001b[1A' });
    expectErr(res, 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });
});
