import {
  AcceptMemberUcDef,
  type CreatePolis,
  FoundPolisUcDef,
  PolisAr,
  PolisErrors,
  type PolisKind,
  PolisRules,
  RegisterPolisUcDef,
  SetVoicePathUcDef,
} from '@polis/domain/polis';
import { type AppName, PersonVo } from '@polis/kernel';
import { type DomainError, F, type Result, type Timestamp } from 'dmg-core';
import * as v from 'valibot';

/** Человек примера. */
export type PersonExample = {
  readonly personId: string;
  /** Нет — такой, кого сервис людей не знает: в ответе он без имени. */
  readonly name?: string;
};

/** Компания или полис внутри неё — для разработки и тестов приложения. */
export type CompanyExample = {
  readonly polisId: string;
  readonly name: string;
  /** Вид полиса внутри другого — вместе с `parentId`; нет — стоит сама. */
  readonly kind?: PolisKind;
  /** Внутри кого: `polisId` примера, что стоит в списке выше. */
  readonly parentId?: string;
  readonly description?: string;
  /** Как здесь получают голос. */
  readonly voicePath?: string;
  /** Приложение, которое ведёт компанию; нет — не названо. */
  readonly ownerApp?: AppName;
  readonly leader: PersonExample;
  /** Кроме руководителя: он организатор и с голосом всегда. */
  readonly members?: readonly (PersonExample & {
    readonly voice: boolean;
    /**
     * Ведёт компанию наравне с руководителем, и только с `voice: true`; нет —
     * не организатор.
     */
    readonly organizer?: boolean;
  })[];
  /** День регистрации, мс; им же датированы все записи. Нет — день сборки. */
  readonly since?: Timestamp;
};

const EXTRA = 'поля нет либо оно лишнее';
const { name, description, ownerApp } = RegisterPolisUcDef.input.entries;

/** Поля — из входов операций: пример не мягче того, что примет сервис. */
const Example = v.strictObject(
  {
    polisId: SetVoicePathUcDef.input.entries.polisId,
    name,
    kind: v.optional(FoundPolisUcDef.input.entries.kind),
    parentId: v.optional(FoundPolisUcDef.input.entries.parentId),
    description,
    voicePath: v.optional(SetVoicePathUcDef.input.entries.text),
    ownerApp,
    leader: v.strictObject(PersonVo.entries, EXTRA),
    members: v.optional(
      v.array(
        v.strictObject(
          {
            ...PersonVo.entries,
            voice: AcceptMemberUcDef.input.entries.voice,
            organizer: v.optional(F.boolean('Организатор'), false),
          },
          EXTRA,
        ),
      ),
      [],
    ),
    since: v.optional(F.timestamp('регистрации')),
  },
  EXTRA,
);

type Example = v.InferOutput<typeof Example>;
type Place = CreatePolis['place'];

const badExample = (company: string, reason: string) =>
  new Error(`open-polis: негодный пример «${company}»: ${reason}`);

/** Примеры → то, что лежало бы у сервисов: компании и люди. */
export class CompanyExamples {
  readonly companies: readonly PolisAr[];
  readonly people: readonly { readonly uuid: string; readonly name: string }[];

  /** Негодный пример — исключение (ошибка сборки, ERR-01). */
  constructor(examples: readonly CompanyExample[], now: Timestamp) {
    const companies: PolisAr[] = [];
    const names = new Map<string, string>();
    for (const raw of examples) {
      const example = CompanyExamples.parse(raw);
      const place = CompanyExamples.placeOf(example, companies);
      CompanyExamples.checkFree(example, companies);
      CompanyExamples.collectNames(example, names);
      companies.push(CompanyExamples.register(example, place, now));
    }
    this.companies = companies;
    this.people = [...names].map(([uuid, name]) => ({ uuid, name }));
  }

  private static parse(raw: CompanyExample): Example {
    const parsed = v.safeParse(Example, raw);
    if (parsed.success) return parsed.output;
    const reasons = parsed.issues.map(
      (issue) => `${v.getDotPath(issue)} — ${issue.message}`,
    );
    throw badExample(raw.name, reasons.join('; '));
  }

  /** Те же правила, что у заведения внутри в сервисе. */
  private static placeOf(
    { name, kind, parentId }: Example,
    companies: readonly PolisAr[],
  ): Place {
    if (kind === undefined && parentId === undefined) return undefined;
    if (kind === undefined || parentId === undefined) {
      throw badExample(name, 'kind и parentId — только вместе');
    }
    const polis = companies.find(({ uuid }) => uuid === parentId);
    if (!polis) throw badExample(name, 'parentId — такой компании выше нет');
    const allowed = PolisRules.rules.placeAllowed.check({ kind, polis });
    if (!allowed.ok) throw badExample(name, `kind — ${allowed.error.code}`);
    return { kind, parent: { polisId: parentId, name: polis.details().name } };
  }

  /** Двух с одним uuid или одним именем рядом сервис не отдал бы никогда. */
  private static checkFree(
    { polisId, name, parentId }: Example,
    companies: readonly PolisAr[],
  ): void {
    if (companies.some((polis) => polis.uuid === polisId)) {
      throw badExample(name, 'polisId — уже у другой компании');
    }
    const beside = companies.filter((polis) => polis.parentId === parentId);
    if (beside.some((polis) => polis.hasHeldName(name))) {
      throw badExample(name, `name — ${PolisErrors.NAME_TAKEN.code}`);
    }
  }

  private static collectNames(
    { name: company, leader, members }: Example,
    names: Map<string, string>,
  ): void {
    for (const { personId, name } of [leader, ...members]) {
      if (name === undefined) continue;
      const known = names.get(personId) ?? name;
      if (known !== name) {
        throw badExample(
          company,
          `человек ${personId} назван и «${known}», и «${name}»`,
        );
      }
      names.set(personId, name);
    }
  }

  private static register(
    example: Example,
    place: Place,
    now: Timestamp,
  ): PolisAr {
    const { polisId, name, description, voicePath, leader, members } = example;
    const { ownerApp } = example;
    const at = example.since ?? now;
    const by = leader.personId;
    const must = <T>(res: Result<T, DomainError>, field: string): T => {
      if (res.ok) return res.value;
      const { code, label } = res.error;
      throw badExample(name, `${field} — ${code}: ${label}`);
    };
    const basis = 'Пример';
    const input = { uuid: polisId, name, description, leaderId: by, basis };
    const made = PolisAr.create({ ...input, ownerApp, place }, by, at);
    const polis = must(made, 'name');
    if (voicePath !== undefined) {
      must(polis.setVoicePath(voicePath, by, at), 'voicePath');
    }
    for (const [i, { personId, voice, organizer }] of members.entries()) {
      const about = { personId, basis };
      const field = `members.${i}`;
      must(polis.accept({ ...about, voice }, by, at), `${field}.personId`);
      if (organizer) {
        must(polis.addOrganizer(about, by, at), `${field}.organizer`);
      }
    }
    return polis;
  }
}
