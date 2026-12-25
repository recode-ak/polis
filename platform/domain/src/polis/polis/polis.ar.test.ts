import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';

const ID = testUuid('polis');
const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 1, 1);
const T2 = Date.UTC(2027, 2, 1);

const create = (description?: string) =>
  expectOk(
    PolisAr.create(
      { uuid: ID, name: 'u7-dev', description, leaderId: LEADER },
      T0,
    ),
  );

const REGISTERED = { no: 1, kind: 'registered', at: T0, by: LEADER } as const;

describe('PolisAr.create', () => {
  it('кто зарегистрировал — руководитель, организатор и член с голосом; запись 1 и событие', () => {
    const polis = create();

    expect(polis.details()).toEqual({
      polisId: ID,
      name: 'u7-dev',
      description: undefined,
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
    expect(polis.history()).toEqual([
      { ...REGISTERED, personId: LEADER, text: 'u7-dev' },
    ]);
    expect(polis.pullEvents()).toEqual([
      {
        name: 'polis.polis.registered',
        payload: { polisId: ID, leaderId: LEADER },
      },
    ]);
  });

  it('с описанием — запись 2 того же дня и автора; событие одно', () => {
    const polis = create('Приложения');

    expect(polis.details().description).toEqual({
      text: 'Приложения',
      since: T0,
    });
    expect(polis.history()).toEqual([
      { ...REGISTERED, personId: LEADER, text: 'u7-dev' },
      { no: 2, kind: 'described', at: T0, by: LEADER, text: 'Приложения' },
    ]);
    expect(polis.pullEvents()).toHaveLength(1);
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
    expect(polis.history().at(-1)).toEqual({
      no: 2,
      kind: 'voicePath',
      at: T1,
      by: LEADER,
      text: 'Полгода в компании.',
    });
  });

  it('новая редакция действует со своего дня, прежняя остаётся в истории', () => {
    const polis = create();
    expectOk(polis.setVoicePath('Полгода в компании.', LEADER, T1));

    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T2));

    expect(polis.details().voicePath).toEqual({
      text: 'Сдать стадию.',
      since: T2,
    });
    expect(polis.history().map((r) => [r.no, r.at, r.text])).toEqual([
      [1, T0, 'u7-dev'],
      [2, T1, 'Полгода в компании.'],
      [3, T2, 'Сдать стадию.'],
    ]);
  });

  it('тот же текст, что действует, — отказ без записи; вернуть прежний можно', () => {
    const polis = create();
    expectOk(polis.setVoicePath('Полгода.', LEADER, T1));

    expectErr(
      polis.setVoicePath('Полгода.', LEADER, T2),
      'POLIS_VOICE_PATH_SAME',
    );
    expect(polis.history()).toHaveLength(2);

    expectOk(polis.setVoicePath('Стадия.', LEADER, T2));
    expectOk(polis.setVoicePath('Полгода.', LEADER, T2));
    expect(polis.history()).toHaveLength(4);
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
const VERA_REF = { polisId: ID, personId: VERA };

/** Отказ ничего не оставил: ни записи, ни события. */
function expectUntouched(polis: PolisAr, records: number) {
  expect(polis.history()).toHaveLength(records);
  expect(polis.pullEvents()).toEqual([]);
}

describe('PolisAr.accept', () => {
  it.each([false, true])(
    'член со дня записи, голос: %p; запись и событие',
    (voice) => {
      const polis = create();
      polis.pullEvents();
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
      expect(polis.history().at(-1)).toEqual({
        no: 2,
        kind: 'accepted',
        at: T1,
        by: LEADER,
        personId: VERA,
        voice,
        text: 'ведёт стадию',
      });
      expect(polis.pullEvents()).toEqual([
        {
          name: 'polis.polis.memberAccepted',
          payload: { ...VERA_REF, voice },
        },
      ]);
    },
  );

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
  it('голос дан: запись и событие, день вступления прежний', () => {
    const polis = withVera();

    expectOk(polis.grantVoice(about(VERA), LEADER, T2));

    expect(polis.details().members.at(-1)).toEqual({
      personId: VERA,
      since: T1,
      voice: true,
      voiceSince: T2,
      organizerSince: undefined,
    });
    expect(polis.history().at(-1)).toEqual({
      no: 3,
      kind: 'voiceGranted',
      at: T2,
      by: LEADER,
      personId: VERA,
      text: 'так решил',
    });
    expect(polis.pullEvents()).toEqual([
      { name: 'polis.polis.voiceGranted', payload: VERA_REF },
    ]);
  });

  it('голос снят: человек остаётся членом; запись и событие', () => {
    const polis = withVera(true);

    expectOk(polis.revokeVoice(about(VERA), LEADER, T2));

    expect(polis.details().members.at(-1)).toEqual({
      personId: VERA,
      since: T1,
      voice: false,
      voiceSince: undefined,
      organizerSince: undefined,
    });
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'voiceRevoked',
      at: T2,
      personId: VERA,
      text: 'так решил',
    });
    expect(polis.pullEvents()).toEqual([
      { name: 'polis.polis.voiceRevoked', payload: VERA_REF },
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
  it('исключён: в составе нет; запись и событие', () => {
    const polis = withVera(true);

    expectOk(polis.exclude(about(VERA), LEADER, T2));

    expect(polis.details().members.map((m) => m.personId)).toEqual([LEADER]);
    expect(polis.history().at(-1)).toMatchObject({
      kind: 'excluded',
      at: T2,
      by: LEADER,
      personId: VERA,
      text: 'так решил',
    });
    expect(polis.pullEvents()).toEqual([
      { name: 'polis.polis.memberExcluded', payload: VERA_REF },
    ]);
  });

  it.each(['переезд', undefined])(
    'вышел сам, причина: %p; автор записи — вышедший',
    (basis) => {
      const polis = withVera();

      expectOk(polis.leave(basis, VERA, T2));

      expect(polis.details().members.map((m) => m.personId)).toEqual([LEADER]);
      expect(polis.history().at(-1)).toEqual({
        no: 3,
        kind: 'left',
        at: T2,
        by: VERA,
        personId: VERA,
        text: basis,
      });
      expect(polis.pullEvents()).toEqual([
        { name: 'polis.polis.memberLeft', payload: VERA_REF },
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

describe('PolisAr: состав и история людей', () => {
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

  it('принят снова: день новый, прежнего голоса нет, прежние записи на месте', () => {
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
    expect(polis.history().map((r) => r.kind)).toEqual([
      'registered',
      'accepted',
      'left',
      'accepted',
      'accepted',
    ]);
  });

  it('история одного человека — записи о нём с прежними номерами', () => {
    const polis = returned();
    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T2));
    expectOk(polis.describe('Приложения', LEADER, T2));
    const numbers = (id: string) => polis.history(id).map((r) => r.no);

    expect(numbers(VERA)).toEqual([2, 3, 5]);
    expect(numbers(LEADER)).toEqual([1]);
    expect(numbers(testUuid('stranger'))).toEqual([]);
  });

  it('peopleIds называет и того, кого в составе уже нет', () => {
    const polis = withVera();
    expectOk(polis.exclude(about(VERA), LEADER, T2));
    expect(new Set(polis.peopleIds())).toEqual(new Set([LEADER, VERA]));
  });
});

describe('PolisAr: чужая запись в хранилище', () => {
  const stored = create().snapshot();
  const restore = (row: object) => () =>
    PolisAr.restore({ ...stored, ...row } as typeof stored);

  it('поле новой версии — исключение: молча стёрлось бы при записи', () => {
    expect(restore({ parentId: ID })).toThrow();
  });

  it('поле новой версии в записи любого вида — исключение', () => {
    const polis = withVera();
    expectOk(polis.setVoicePath('Полгода.', LEADER, T1));
    expectOk(polis.describe('Приложения', LEADER, T1));
    expectOk(polis.grantVoice(about(VERA), LEADER, T1));
    expectOk(polis.revokeVoice(about(VERA), LEADER, T1));
    expectOk(polis.exclude(about(VERA), LEADER, T1));
    const again = { personId: VERA, voice: false, basis: 'вернулась' };
    expectOk(polis.accept(again, LEADER, T1));
    expectOk(polis.leave(undefined, VERA, T1));
    const { records } = polis.snapshot();
    expect(restore({ records })).not.toThrow();

    for (const record of records) {
      const newer = records.map((r) => (r === record ? { ...r, extra: 1 } : r));
      expect(restore({ records: newer }), record.kind).toThrow();
    }
  });

  it('незнакомый вид записи и история без регистрации — исключение', () => {
    const [first] = stored.records;
    const unknown = { ...REGISTERED, no: 2, kind: 'merged' };
    const path = { ...REGISTERED, kind: 'voicePath', text: 'Полгода.' };

    expect(restore({ records: [first, unknown] })).toThrow();
    expect(restore({ records: [] })).toThrow();
    expect(restore({ records: [path] })).toThrow();
  });
});
