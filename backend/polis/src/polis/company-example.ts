import {
  AcceptMemberUcDef,
  PolisAr,
  PolisErrors,
  RegisterPolisUcDef,
  SetVoicePathUcDef,
} from '@polis/domain/polis';
import { PersonVo } from '@polis/kernel';
import { type DomainError, F, type Result, type Timestamp } from 'dmg-core';
import * as v from 'valibot';

/** Человек примера. */
export type PersonExample = {
  readonly personId: string;
  /** Нет — такой, кого сервис людей не знает: в ответе он без имени. */
  readonly name?: string;
};

/** Компания для разработки и тестов приложения. */
export type CompanyExample = {
  readonly polisId: string;
  readonly name: string;
  readonly description?: string;
  /** Как здесь получают голос. */
  readonly voicePath?: string;
  readonly leader: PersonExample;
  /** Кроме руководителя: он организатор и член с голосом всегда. */
  readonly members?: readonly (PersonExample & {
    readonly voice: boolean;
    /** Ведёт компанию наравне с руководителем; нет — не организатор. */
    readonly organizer?: boolean;
  })[];
  /** День регистрации, мс; им же датированы все записи. Нет — день сборки. */
  readonly since?: Timestamp;
};

const EXTRA = 'поля нет либо оно лишнее';
const { name, description } = RegisterPolisUcDef.input.entries;

/** Поля — из входов операций: пример не мягче того, что примет сервис. */
const Example = v.strictObject(
  {
    polisId: SetVoicePathUcDef.input.entries.polisId,
    name,
    description,
    voicePath: v.optional(SetVoicePathUcDef.input.entries.text),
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
      CompanyExamples.checkFree(example, companies);
      CompanyExamples.collectNames(example, names);
      companies.push(CompanyExamples.register(example, now));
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

  /** Двух компаний с одним uuid или именем сервис не отдал бы никогда. */
  private static checkFree(
    { polisId, name }: Example,
    companies: readonly PolisAr[],
  ): void {
    if (companies.some((polis) => polis.uuid === polisId)) {
      throw badExample(name, 'polisId — уже у другой компании');
    }
    if (companies.some((polis) => polis.hasHeldName(name))) {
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

  private static register(example: Example, now: Timestamp): PolisAr {
    const { polisId, name, description, voicePath, leader, members } = example;
    const at = example.since ?? now;
    const by = leader.personId;
    const must = <T>(res: Result<T, DomainError>, field: string): T => {
      if (res.ok) return res.value;
      throw badExample(name, `${field} — ${res.error.code}`);
    };
    const basis = 'Пример';
    const input = { uuid: polisId, name, description, leaderId: by, basis };
    const polis = must(PolisAr.create(input, by, at), 'name');
    if (voicePath !== undefined) {
      must(polis.setVoicePath(voicePath, by, at), 'voicePath');
    }
    for (const [i, { personId, voice, organizer }] of members.entries()) {
      const about = { personId, basis };
      const field = `members.${i}.personId`;
      must(polis.accept({ ...about, voice }, by, at), field);
      if (organizer) must(polis.addOrganizer(about, by, at), field);
    }
    return polis;
  }
}
