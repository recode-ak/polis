import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { Acceptors, Company } from './company';
import { ProjectAr } from './project.ar';
import { ProjectPolicy } from './project.policy';

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const MARAT = testUuid('marat');

/** Компания с названными членами; Нурболат и Марат в ней — организаторы. */
const company = (...members: string[]) =>
  new Company({
    members: [
      ...members.map((personId) => ({ personId, organizerSince: undefined })),
      { personId: LEADER, organizerSince: 0 },
      { personId: MARAT, organizerSince: 1 },
    ].map(({ personId, organizerSince }) => ({
      person: { personId },
      since: 0,
      voice: false,
      organizerSince,
    })),
  });

/** Проект, который ведёт Вера. */
const project = expectOk(
  ProjectAr.create(
    {
      uuid: testUuid('project'),
      polisId: testUuid('polis'),
      name: 'open-polis',
      result: 'Работает',
      managerId: VERA,
    },
    LEADER,
    0,
  ),
);

const { canAccept, canChangeKind, canManage, canOrganize, canTransfer } =
  ProjectPolicy.rules;

describe('ProjectPolicy.canOrganize', () => {
  it('организатор, и не руководитель, — можно; день 0 — тоже день', () => {
    const ctx = { company: company(VERA) };
    for (const uuid of [LEADER, MARAT]) {
      expect(canOrganize.evaluate({ uuid }, ctx)).toEqual(allowed);
    }
  });

  it('другой член, хоть он и ведёт проект, — отказ правилом canOrganize', () => {
    const ctx = { company: company(VERA), project };
    expect(canOrganize.evaluate({ uuid: VERA }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canOrganize',
      denyMessage:
        'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
    });
  });
});

describe('ProjectPolicy.canManage', () => {
  it('организатор и руководитель проекта, член компании, — можно', () => {
    const ctx = { company: company(VERA), project };
    for (const uuid of [LEADER, MARAT, VERA]) {
      expect(canManage.evaluate({ uuid }, ctx)).toEqual(allowed);
    }
  });

  it.each([
    ['руководитель проекта, который вышел из компании', VERA, company(OLEG)],
    ['член компании, который проект не ведёт', OLEG, company(VERA, OLEG)],
  ])('%s — отказ правилом canManage', (_, uuid, of) => {
    expect(
      canManage.evaluate({ uuid }, { company: of, project }),
    ).toMatchObject({
      allowed: false,
      rule: 'canManage',
      denyMessage:
        'Это может только организатор полиса, который управляет делом, или руководитель проекта. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.',
    });
  });
});

describe('ProjectPolicy.canTransfer', () => {
  const SAULE = testUuid('saule');
  /** Полис, где Марат — организатор, а Нурболат и Вера — просто члены. */
  const other = new Company({
    members: [LEADER, VERA, MARAT, SAULE].map((personId) => ({
      person: { personId },
      since: 0,
      voice: true,
      ...([MARAT, SAULE].includes(personId) && { organizerSince: 0 }),
    })),
  });
  const own = company(VERA);

  it('организатор обоих полисов — можно, в обе стороны', () => {
    for (const ctx of [
      { from: own, to: other },
      { from: other, to: own },
    ]) {
      expect(canTransfer.evaluate({ uuid: MARAT }, ctx)).toEqual(allowed);
    }
  });

  it.each([
    ['организатор только прежнего', LEADER],
    ['организатор только нового', SAULE],
    ['руководитель проекта, член обоих, но не организатор', VERA],
    ['посторонний', OLEG],
  ])('%s — отказ правилом canTransfer', (_, uuid) => {
    const ctx = { from: own, to: other };
    expect(canTransfer.evaluate({ uuid }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canTransfer',
      denyMessage:
        'Передать цель может только организатор обоих полисов: того, где она стоит, и того, куда её передают. Кто организатор, скажет getPolis: пусть передаст тот, кто ведёт оба, или стань организатором второго. Проект со своим полисом не передают никому.',
    });
  });
});

describe('ProjectPolicy.canChangeKind', () => {
  const SAULE = testUuid('saule');
  /** Родитель: Марат и Сауле — организаторы, Нурболат и Вера — члены. */
  const parent = new Company({
    members: [LEADER, VERA, MARAT, SAULE].map((personId) => ({
      person: { personId },
      since: 0,
      voice: true,
      ...([MARAT, SAULE].includes(personId) && { organizerSince: 0 }),
    })),
  });
  const ctx = { polis: company(VERA), parent };

  it('организатор обоих — можно', () => {
    expect(canChangeKind.evaluate({ uuid: MARAT }, ctx)).toEqual(allowed);
  });

  it.each([
    ['организатор только полиса', LEADER],
    ['организатор только родителя', SAULE],
    ['член обоих', VERA],
    ['посторонний', OLEG],
  ])('%s — отказ говорит, кто может и как им стать', (_, uuid) => {
    expect(canChangeKind.evaluate({ uuid }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canChangeKind',
      denyMessage:
        'Сменить вид полиса может только организатор обоих: его самого и полиса, в котором он прямо стоит. Кто организатор, скажет getPolis. Организатор родителя входит во внутренний сам, enterPolis; организатора внутреннего в родителе берёт организатор родителя.',
    });
  });
});

describe('права после смены руководителя проекта', () => {
  const ALIEN = testUuid('stranger');
  const SAULE = testUuid('saule');
  /** Вела Вера, теперь ведёт Олег. */
  const handed = expectOk(
    ProjectAr.create(
      {
        uuid: testUuid('handed'),
        polisId: testUuid('polis'),
        name: 'open-school',
        result: 'Работает',
        managerId: VERA,
      },
      LEADER,
      0,
    ),
  );
  const change = { managerId: OLEG, reason: 'так' };
  expectOk(handed.assignManager(change, LEADER, 2));
  const all = company(VERA, OLEG, SAULE);

  it.each([
    ['руководитель компании', LEADER, all, true, true],
    ['организатор, не руководитель', MARAT, all, true, true],
    ['руководитель проекта', OLEG, all, false, true],
    ['бывший руководитель проекта', VERA, all, false, false],
    ['член компании', SAULE, all, false, false],
    ['посторонний', ALIEN, all, false, false],
    [
      'руководитель проекта, который вышел',
      OLEG,
      company(VERA, SAULE),
      false,
      false,
    ],
  ])('%s', (_, uuid, of, organize, manage) => {
    const ctx = { company: of, project: handed };
    expect(canOrganize.evaluate({ uuid }, ctx).allowed).toBe(organize);
    expect(canManage.evaluate({ uuid }, ctx).allowed).toBe(manage);
  });
});

describe('ProjectPolicy.canCorrect', () => {
  const evaluate = (uuid: string, record: { by?: string; app?: string }) =>
    ProjectPolicy.rules.canCorrect.evaluate({ uuid }, { record });

  it('автор записи — можно; ни о проекте, ни о компании право не спрашивает', () => {
    expect(evaluate(VERA, { by: VERA })).toEqual(allowed);
  });

  it('чужая запись, а не то и записанная приложением, — отказ', () => {
    for (const record of [{ by: OLEG }, { app: 'open-school' }]) {
      expect(evaluate(VERA, record)).toMatchObject({
        allowed: false,
        rule: 'canCorrect',
        denyMessage: 'Исправить можно только свои слова.',
      });
    }
  });
});

describe('ProjectPolicy.canAccept', () => {
  const GULNARA = testUuid('gulnara');
  const DANA = testUuid('dana');
  const people = company(VERA, OLEG);
  /** Гульнара — участница, Дана ушла; у обеих есть и прежний период. */
  const participants = [
    { person: { personId: GULNARA }, periods: [{ gone: {} }, {}] },
    { person: { personId: DANA }, periods: [{}, { gone: {} }] },
  ];
  const acceptors = new Acceptors(people, participants);
  /** Право при названном принимающем; нет — не назван. */
  const decide = (uuid: string, acceptorId?: string) => {
    const of = ProjectAr.restore({ ...project.snapshot(), acceptorId });
    const ctx = { company: people, project: of, acceptors };
    return canAccept.evaluate({ uuid }, ctx);
  };

  it('не назван — любой организатор, прочим — прежний отказ canOrganize', () => {
    for (const uuid of [LEADER, MARAT]) {
      expect(decide(uuid)).toEqual(allowed);
    }
    for (const uuid of [VERA, OLEG, GULNARA, DANA]) {
      expect(decide(uuid)).toMatchObject({
        ...{ allowed: false, rule: 'canOrganize' },
        denyMessage: canOrganize.texts().denyMessage,
      });
    }
  });

  it.each([
    ['участница', GULNARA],
    ['организатор', MARAT],
  ])(
    'названа %s — только она; прочим, и организатору, — isAcceptor',
    (_, named) => {
      expect(decide(named, named)).toEqual(allowed);
      const others = [LEADER, VERA, OLEG, DANA, GULNARA, MARAT];
      for (const uuid of others.filter((one) => one !== named)) {
        expect(decide(uuid, named)).toMatchObject({
          ...{ allowed: false, rule: 'isAcceptor' },
          denyMessage:
            'Принимает, возвращает и закрывает выполненным только названный принимающий. Кто это, сказано в деле — поле acceptor. Сменить или снять его может организатор полиса, который управляет делом, с причиной.',
        });
      }
    },
  );

  it.each([
    ['ушедшая участница', DANA],
    ['член без группы организаторов', OLEG],
    ['посторонний', testUuid('stranger')],
  ])(
    'названный — %s: отказ всем, и ему, — зовёт назвать другого',
    (_, named) => {
      for (const uuid of [named, LEADER, GULNARA]) {
        expect(decide(uuid, named)).toMatchObject({
          ...{ allowed: false, rule: 'acceptorHere' },
          denyMessage:
            'Принимать некому: названный принимающий больше не организатор и не участник полиса, который управляет делом. Организатор этого полиса может назвать другого или снять его, с причиной; кто назван, сказано в деле — поле acceptor.',
        });
      }
    },
  );
});
