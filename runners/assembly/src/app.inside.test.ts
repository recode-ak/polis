import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetHistoryUcDef,
  HistoryModuleDef,
} from '@polis/domain/history/contract';
import {
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import { GuestCaller, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Полис внутри полиса — приложение целиком, данные на диске. Каждый шаг —
// новое приложение, как новый процесс.

const dir = useTempDir('app-inside-');
const T0 = Date.UTC(2026, 11, 26);
const T1 = Date.UTC(2026, 11, 27);
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
];

const makeApp = (at: number) =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  );

const act = (uc: string, input: object, by = LEADER, at = T1) =>
  makeApp(at).dispatchByName(
    PolisModuleDef.name,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
const made = async (uc: string, input: object, at = T1) =>
  (expectOk(await act(uc, input, LEADER, at)) as { polisId: string }).polisId;

const ask = async (input: { polisId: string; nested?: boolean }) =>
  expectOk(
    await makeApp(T1).dispatchByName(
      PolisModuleDef.name,
      GetPolisUcDef.command(input),
      new GuestCaller(),
      testTrace(),
    ),
  );
const list = async () =>
  expectOk(
    await makeApp(T1).dispatchByName(
      PolisModuleDef.name,
      ListPolisesUcDef.command({}),
      new GuestCaller(),
      testTrace(),
    ),
  );
const history = async (objectId: string): Promise<readonly object[]> =>
  expectOk(
    await makeApp(T1).dispatchByName(
      HistoryModuleDef.name,
      GetHistoryUcDef.command({ objectId }),
      new GuestCaller(),
      testTrace(),
    ),
  ).records;

const SCHOOL = {
  ...{ kind: 'project', name: 'U7 School', basis: 'учим людей' },
  leaderId: VERA,
};

let gis: string;
beforeEach(async () => {
  const input = { name: 'gis-expert', leaderId: LEADER, basis: 'своё дело' };
  gis = await made('registerPolis', input, T0);
});

describe('App: полис внутри полиса', () => {
  it('завели: у него — вид, родитель и названный руководитель, у родителя — он с людьми, но прав они там не имеют', async () => {
    const school = await made('foundPolis', { parentId: gis, ...SCHOOL });

    expect(await ask({ polisId: school })).toMatchObject({
      ...{ name: 'U7 School', kind: 'project', leader: vera, inside: [] },
      parent: { polisId: gis, name: 'gis-expert' },
      members: [{ person: vera, voice: true, organizerSince: T1 }],
    });
    const parent = await ask({ polisId: gis });
    expect(parent.members.map(({ person }) => person)).toEqual([leader]);
    expect(parent.inside).toMatchObject([
      { polisId: school, kind: 'project', parentId: gis },
    ]);
    expect(parent.inside[0]?.members).toMatchObject([{ person: vera }]);
    const rename = { polisId: gis, name: 'школа' };
    expectErr(await act('renamePolis', rename, VERA), 'ACCESS_DENIED');
    const own = { polisId: school, name: 'школа' };
    expectErr(await act('renamePolis', own, LEADER), 'ACCESS_DENIED');
  });

  it('подразделение в подразделении — в списке своего родителя; в файле родителя его нет', async () => {
    const place = { kind: 'department', leaderId: VERA, basis: 'своя работа' };
    const office = { ...place, parentId: gis, name: 'Бухгалтерия' };
    const officeId = await made('foundPolis', office);
    // Внутри заводит организатор родителя, а там он — Вера.
    const desk = { ...place, parentId: officeId, name: 'Касса' };
    const { polisId: deskId } = expectOk(
      await act('foundPolis', desk, VERA),
    ) as { polisId: string };

    const parent = await ask({ polisId: gis });
    expect(parent).toMatchObject({
      departments: [{ polisId: officeId, name: 'Бухгалтерия' }],
      companies: [],
    });
    expect(parent.inside.map(({ polisId }) => polisId)).toEqual([
      officeId,
      deskId,
    ]);
    expect((await ask({ polisId: officeId })).departments).toEqual([
      { polisId: deskId, name: 'Касса' },
    ]);
    const stored = await Bun.file(dir().file('polis.polis.json')).text();
    expect(stored).not.toMatch(/"(departments|companies)"/);
  });

  it('первая запись — кто, внутри кого и зачем; причину исправляет автор', async () => {
    const school = await made('foundPolis', { parentId: gis, ...SCHOOL });
    const first = {
      ...{ no: 1, kind: 'registered', at: T1, by: leader, person: vera },
      ...{ name: 'U7 School', polisKind: 'project' },
      parent: { polisId: gis, name: 'gis-expert' },
    };
    const said = { text: 'учим людей', at: T1 };
    expect(await history(school)).toEqual([{ ...first, basis: said }]);

    const basis = 'учим разработчиков';
    const fixed = { polisId: school, record: 1, basis };
    expectOk(await act('correctBasis', fixed, LEADER, T1 + 1));

    expect((await history(school))[0]).toEqual({
      ...first,
      basis: { text: basis, at: T1 + 1, previous: [said] },
    });
  });

  it('прежняя запись: файл от чтения не меняется, от заведения рядом — только прирастает', async () => {
    const file = Bun.file(dir().file('polis.polis.json'));
    const before = await file.text();
    expect(before).not.toMatch(/"(kind|parentId)"/);

    expect((await ask({ polisId: gis })).kind).toBe('company');
    expect(await list()).toMatchObject([{ polisId: gis, kind: 'company' }]);
    expect(await file.text()).toBe(before);

    await made('foundPolis', { parentId: gis, ...SCHOOL });
    const [old, added] = await file.json();
    expect(old).toEqual(JSON.parse(before)[0]);
    expect(added).toMatchObject({ kind: 'project', parentId: gis });
  });
});

/** Ответы, какими их ждёт приложение на теге `v0.7.0`: короткая копия схем. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const Edition = v.optional(v.object({ text: v.string(), since: v.number() }));
const OldPolis = v.object({
  polisId: v.string(),
  name: v.string(),
  description: Edition,
  since: v.number(),
  leader: Person,
  voicePath: Edition,
  members: v.array(
    v.object({
      person: Person,
      since: v.number(),
      voice: v.boolean(),
      voiceSince: v.optional(v.number()),
      organizerSince: v.optional(v.number()),
    }),
  ),
});
const OldList = v.array(
  v.object({
    polisId: v.string(),
    name: v.string(),
    since: v.number(),
    leader: Person,
    withVoice: v.number(),
    withoutVoice: v.number(),
  }),
);

describe('App: приложение на прежнем теге', () => {
  it('v0.7.0 читает полис и список как раньше: новых полей не видит, свои члены те же', async () => {
    const before = v.parse(OldPolis, await ask({ polisId: gis }));
    const school = await made('foundPolis', { parentId: gis, ...SCHOOL });

    const after = v.parse(OldPolis, await ask({ polisId: gis }));

    expect(after).toEqual(before);
    expect(after).not.toHaveProperty('inside');
    expect(v.parse(OldList, await list())).toEqual([
      {
        ...{ polisId: gis, name: 'gis-expert', since: T0, leader },
        ...{ withVoice: 1, withoutVoice: 0 },
      },
      {
        ...{ polisId: school, name: 'U7 School', since: T1, leader: vera },
        ...{ withVoice: 1, withoutVoice: 0 },
      },
    ]);
  });

  it('нынешний тег читает и прежний сервис: списков в ответе нет — полей нет', async () => {
    const { departments, companies, ...old } = await ask({ polisId: gis });
    expect([departments, companies]).toEqual([[], []]);
    expect(v.parse(GetPolisUcDef.output, old)).toStrictEqual(old);
  });

  it('вид, которого тег не знает, не ломает и нынешний', async () => {
    await made('foundPolis', { parentId: gis, ...SCHOOL });
    const kind = 'club';
    const { inside, ...polis } = await ask({ polisId: gis });
    const answer = {
      ...polis,
      kind,
      inside: inside.map((p) => ({ ...p, kind })),
    };
    expect(v.parse(GetPolisUcDef.output, answer)).toMatchObject(answer);
    const polises = (await list()).map((p) => ({ ...p, kind }));
    expect(v.parse(ListPolisesUcDef.output, polises)).toEqual(polises);
  });
});
