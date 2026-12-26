import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';
import type { CreatePolis } from './polis.ar.types';

const ID = testUuid('polis');
const LEADER = testUuid('nurbolat');
/** Кто завёл полис: сам он в нём не член. */
const FOUNDER = testUuid('asem');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);

const basis = 'делаем приложения';
const create = (input: Partial<CreatePolis> = {}) =>
  expectOk(
    PolisAr.create(
      { uuid: ID, name: 'u7-dev', leaderId: LEADER, basis, ...input },
      FOUNDER,
      T0,
    ),
  );

const REGISTERED = {
  ...{ no: 1, kind: 'registered', at: T0, by: FOUNDER },
  ...{ name: 'u7-dev', personId: LEADER, basis },
};

describe('PolisAr.create', () => {
  it('названный — руководитель, организатор и член с голосом; кто завёл — только в записи 1', () => {
    const polis = create();

    expect(polis.details()).toEqual({
      polisId: ID,
      name: 'u7-dev',
      description: undefined,
      kind: 'company',
      parentId: undefined,
      ownerApp: undefined,
      closed: undefined,
      since: T0,
      leaderId: LEADER,
      voicePath: undefined,
      members: [
        {
          personId: LEADER,
          since: T0,
          voice: true,
          voiceSince: T0,
          organizerSince: T0,
        },
      ],
    });
    expect(said(polis)).toEqual([REGISTERED]);
  });

  it('с описанием — запись 2 того же дня и автора', () => {
    const polis = create({ description: 'Приложения' });

    expect(polis.details().description).toEqual({
      text: 'Приложения',
      since: T0,
    });
    expect(said(polis)).toEqual([
      REGISTERED,
      {
        ...{ no: 2, kind: 'described', at: T0, by: FOUNDER },
        ...{ description: 'Приложения', was: { description: null } },
      },
    ]);
  });
});

describe('PolisAr.create: названы организаторы', () => {
  const group = (polis: PolisAr) =>
    polis.details().members.map(({ personId }) => personId);

  it('каждый — член с голосом и организатор с того же дня; две записи после описания', () => {
    const description = 'Приложения';
    const polis = create({ description, organizerIds: [VERA, OLEG] });

    const day = { since: T0, voice: true, voiceSince: T0, organizerSince: T0 };
    expect(polis.details()).toMatchObject({
      leaderId: LEADER,
      members: [LEADER, VERA, OLEG].map((personId) => ({ personId, ...day })),
    });
    const said1 = { at: T0, by: FOUNDER, basis };
    expect(said(polis)).toEqual([
      REGISTERED,
      expect.objectContaining({ no: 2, kind: 'described' }),
      { no: 3, kind: 'accepted', ...said1, personId: VERA, voice: true },
      { no: 4, kind: 'organizerAdded', ...said1, personId: VERA },
      { no: 5, kind: 'accepted', ...said1, personId: OLEG, voice: true },
      { no: 6, kind: 'organizerAdded', ...said1, personId: OLEG },
    ]);
    expect(polis.snapshot().lastRecord).toBe(6);
  });

  it('повтор и сам руководитель в списке — не в счёт', () => {
    const polis = create({ organizerIds: [VERA, LEADER, VERA] });

    expect(group(polis)).toEqual([LEADER, VERA]);
    expect(said(polis)).toMatchObject([{ no: 1 }, { no: 2 }, { no: 3 }]);
  });

  it('заводящий: назвал себя — в группе, не назвал — не член и прав нет', () => {
    const named = create({ organizerIds: [FOUNDER] });
    expect(named.isOrganizedBy(FOUNDER)).toBe(true);

    const silent = create();
    expect(silent.hasMember(FOUNDER)).toBe(false);
    expect(silent.isOrganizedBy(FOUNDER)).toBe(false);
  });
});

describe('PolisAr.create: внутри другого полиса', () => {
  const parent = { polisId: testUuid('gis'), name: 'gis-expert' };
  const found = (kind: 'project' | 'department' | 'company') =>
    create({ name: 'U7 School', place: { kind, parent } });

  it.each(['project', 'department', 'company'] as const)(
    '%s: вид и родитель — в состоянии и в записи 1',
    (kind) => {
      const polis = found(kind);

      const place = { kind, parentId: parent.polisId };
      expect(polis.snapshot()).toMatchObject(place);
      expect(polis.details()).toMatchObject({ ...place, leaderId: LEADER });
      expect(polis.summary()).toMatchObject({ ...place, withVoice: 1 });
      expect(said(polis)).toEqual([
        {
          ...{ ...REGISTERED, name: 'U7 School' },
          ...{ polisKind: kind, parent },
        },
      ]);
    },
  );

  it('компания, что стоит сама, — записана как раньше: без вида и родителя', () => {
    const polis = create();
    expect(polis.snapshot()).not.toHaveProperty('kind');
    expect(polis.snapshot()).not.toHaveProperty('parentId');
    expect(polis.kind).toBe('company');
    expect(polis.parentId).toBeUndefined();
  });
});

describe('PolisAr.setVoicePath', () => {
  it('первый путь — запись 2 с днём и автором', () => {
    const polis = create();

    expectOk(polis.setVoicePath('Полгода в компании.', LEADER, T1));

    expect(polis.details().voicePath).toEqual({
      text: 'Полгода в компании.',
      since: T1,
    });
    expect(said(polis).at(-1)).toEqual({
      ...{ no: 2, kind: 'voicePath', at: T1, by: LEADER },
      ...{ voicePath: 'Полгода в компании.', was: { voicePath: null } },
    });
  });

  it('новая редакция действует со своего дня, прежняя — в записи о ней', () => {
    const polis = create();
    expectOk(polis.setVoicePath('Полгода в компании.', LEADER, T1));

    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T2));

    expect(polis.details().voicePath).toEqual({
      text: 'Сдать стадию.',
      since: T2,
    });
    expect(said(polis).at(-1)).toMatchObject({
      ...{ no: 3, at: T2, voicePath: 'Сдать стадию.' },
      was: { voicePath: 'Полгода в компании.' },
    });
  });

  it('тот же текст, что действует, — отказ без записи; вернуть прежний можно', () => {
    const polis = create();
    expectOk(polis.setVoicePath('Полгода.', LEADER, T1));
    polis.pullEvents();

    expectErr(
      polis.setVoicePath('Полгода.', LEADER, T2),
      'POLIS_VOICE_PATH_SAME',
    );
    expectUntouched(polis, 2);

    expectOk(polis.setVoicePath('Стадия.', LEADER, T2));
    expectOk(polis.setVoicePath('Полгода.', LEADER, T2));
    expect(said(polis)).toMatchObject([{ no: 3 }, { no: 4 }]);
  });
});

/** Компания, где Вера — член со дня T1. */
const withVera = (voice = false) => {
  const polis = create();
  expectOk(
    polis.accept({ personId: VERA, voice, basis: 'ведёт стадию' }, LEADER, T1),
  );
  polis.pullEvents();
  return polis;
};

const about = (personId: string) => ({ personId, basis: 'так решил' });

/** Отказ ничего не оставил: ни события, ни занятого номера. */
function expectUntouched(polis: PolisAr, records: number) {
  expect(polis.snapshot().lastRecord).toBe(records);
  expect(polis.pullEvents()).toEqual([]);
}

describe('PolisAr.accept', () => {
  it.each([false, true])('член со дня записи, голос: %p; запись', (voice) => {
    const polis = create();
    const accepted = { personId: VERA, voice, basis: 'ведёт стадию' };

    expectOk(polis.accept(accepted, LEADER, T1));

    expect(polis.details().members).toEqual([
      {
        personId: LEADER,
        since: T0,
        voice: true,
        voiceSince: T0,
        organizerSince: T0,
      },
      {
        personId: VERA,
        since: T1,
        voice,
        voiceSince: voice ? T1 : undefined,
        organizerSince: undefined,
      },
    ]);
    expect(said(polis).at(-1)).toEqual({
      ...{ no: 2, kind: 'accepted', at: T1, by: LEADER },
      ...accepted,
    });
  });

  it('уже член, в том числе руководитель, — POLIS_ALREADY_MEMBER без записи', () => {
    const polis = withVera();
    for (const personId of [VERA, LEADER]) {
      const again = { personId, voice: true, basis: 'ещё раз' };
      expectErr(polis.accept(again, LEADER, T2), 'POLIS_ALREADY_MEMBER');
    }
    expectUntouched(polis, 2);
  });
});

describe('PolisAr.grantVoice, revokeVoice', () => {
  it('голос дан: запись, день вступления прежний', () => {
    const polis = withVera();

    expectOk(polis.grantVoice(about(VERA), LEADER, T2));

    expect(polis.details().members.at(-1)).toEqual({
      personId: VERA,
      since: T1,
      voice: true,
      voiceSince: T2,
      organizerSince: undefined,
    });
    expect(said(polis)).toEqual([
      { no: 3, kind: 'voiceGranted', at: T2, by: LEADER, ...about(VERA) },
    ]);
  });

  it('голос снят: человек остаётся членом; запись', () => {
    const polis = withVera(true);

    expectOk(polis.revokeVoice(about(VERA), LEADER, T2));

    expect(polis.details().members.at(-1)).toEqual({
      personId: VERA,
      since: T1,
      voice: false,
      voiceSince: undefined,
      organizerSince: undefined,
    });
    expect(said(polis)).toEqual([
      { no: 3, kind: 'voiceRevoked', at: T2, by: LEADER, ...about(VERA) },
    ]);
  });

  it('голос дан снова — день последнего, а не первого', () => {
    const polis = withVera(true);
    expectOk(polis.revokeVoice(about(VERA), LEADER, T1));
    expectOk(polis.grantVoice(about(VERA), LEADER, T2));
    expect(polis.details().members.at(-1)).toMatchObject({
      since: T1,
      voiceSince: T2,
    });
  });

  it('голос уже есть — POLIS_VOICE_ALREADY, и у руководителя', () => {
    const polis = withVera(true);
    for (const personId of [VERA, LEADER]) {
      const res = polis.grantVoice(about(personId), LEADER, T2);
      expectErr(res, 'POLIS_VOICE_ALREADY');
    }
    expectUntouched(polis, 2);
  });

  it('голоса и так нет — POLIS_VOICE_ABSENT', () => {
    const polis = withVera();
    const res = polis.revokeVoice(about(VERA), LEADER, T2);
    expectErr(res, 'POLIS_VOICE_ABSENT');
    expectUntouched(polis, 2);
  });
});

describe('PolisAr.exclude, leave', () => {
  it('исключён: в составе нет; запись', () => {
    const polis = withVera(true);

    expectOk(polis.exclude(about(VERA), LEADER, T2));

    expect(polis.details().members.map((m) => m.personId)).toEqual([LEADER]);
    expect(said(polis)).toEqual([
      { no: 3, kind: 'excluded', at: T2, by: LEADER, ...about(VERA) },
    ]);
  });

  it.each(['переезд', undefined])(
    'вышел сам, причина: %p; автор записи — вышедший',
    (basis) => {
      const polis = withVera();

      expectOk(polis.leave(basis, VERA, T2));

      expect(polis.details().members.map((m) => m.personId)).toEqual([LEADER]);
      expect(said(polis)).toEqual([
        { no: 3, kind: 'left', at: T2, by: VERA, personId: VERA, basis },
      ]);
    },
  );

  it('не член — POLIS_NOT_MEMBER: ни голоса, ни исключения', () => {
    const polis = create();
    polis.pullEvents();
    const vera = about(VERA);
    expectErr(polis.grantVoice(vera, LEADER, T1), 'POLIS_NOT_MEMBER');
    expectErr(polis.revokeVoice(vera, LEADER, T1), 'POLIS_NOT_MEMBER');
    expectErr(polis.exclude(vera, LEADER, T1), 'POLIS_NOT_MEMBER');
    expectUntouched(polis, 1);
  });

  it('руководитель остаётся членом с голосом: не снять, не исключить, не выйти', () => {
    const polis = create();
    polis.pullEvents();
    const revoked = polis.revokeVoice(about(LEADER), LEADER, T1);
    expectErr(revoked, 'POLIS_LEADER_PROTECTED');
    const excluded = polis.exclude(about(LEADER), LEADER, T1);
    expectErr(excluded, 'POLIS_LEADER_PROTECTED');
    const left = polis.leave('устал', LEADER, T1);
    expectErr(left, 'POLIS_LEADER_CANNOT_LEAVE');
    expectUntouched(polis, 1);
  });
});

describe('PolisAr: вернувшийся', () => {
  /** Вера: приём с голосом → выход → снова приём, без голоса; рядом — Олег. */
  const returned = () => {
    const polis = withVera(true);
    expectOk(polis.leave(undefined, VERA, T1));
    const oleg = { personId: OLEG, voice: true, basis: 'дизайн' };
    expectOk(polis.accept(oleg, LEADER, T1));
    const vera = { personId: VERA, voice: false, basis: 'вернулась' };
    expectOk(polis.accept(vera, LEADER, T2));
    return polis;
  };

  it('принят снова: день новый, место — последнее, прежнего голоса нет', () => {
    const polis = returned();

    expect(polis.details().members).toEqual([
      {
        personId: LEADER,
        since: T0,
        voice: true,
        voiceSince: T0,
        organizerSince: T0,
      },
      {
        personId: OLEG,
        since: T1,
        voice: true,
        voiceSince: T1,
        organizerSince: undefined,
      },
      {
        personId: VERA,
        since: T2,
        voice: false,
        voiceSince: undefined,
        organizerSince: undefined,
      },
    ]);
    expect(polis.summary()).toMatchObject({ withVoice: 2, withoutVoice: 1 });
  });
});

describe('PolisAr: чужая строка в хранилище', () => {
  const stored = create({ description: 'Приложения' }).snapshot();
  const [leader] = stored.members;
  const newer = { text: 'Приложения', since: T0, by: LEADER };
  const restore = (row: object) => () =>
    PolisAr.restore({ ...stored, ...row } as typeof stored);

  it.each([
    ['компании', { share: 1 }],
    ['члена', { members: [{ ...leader, share: 1 }] }],
    ['описания', { description: newer }],
  ])('поле новой версии у %s — исключение: молча стёрлось бы', (_, row) => {
    expect(restore({})).not.toThrow();
    expect(restore(row)).toThrow();
  });
});
