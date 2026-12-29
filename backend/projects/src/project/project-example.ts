import {
  AssignManagerUcDef,
  CreateProjectUcDef,
  GetProjectUcDef,
  ProjectAr,
  ProjectErrors,
} from '@polis/domain/projects';
import { F, IssueText, type Timestamp } from 'dmg-core';
import * as v from 'valibot';

const EXTRA = 'поля нет либо оно лишнее';
const { polisId, name, result, customer, due } =
  CreateProjectUcDef.input.entries;

/** Поля — из входов операций: пример не мягче того, что примет сервис. */
const Example = v.strictObject(
  {
    projectId: GetProjectUcDef.input.entries.projectId,
    polisId,
    name,
    result,
    manager: AssignManagerUcDef.input.entries.managerId,
    customer,
    due,
    since: v.optional(F.timestamp('заведения')),
  },
  EXTRA,
);

type Example = v.InferOutput<typeof Example>;

/** Проект для разработки и тестов приложения. */
export type ProjectExample = {
  readonly projectId: string;
  /** Компания из примеров. */
  readonly polisId: string;
  readonly name: string;
  readonly result: string;
  /** Кто ведёт: `personId` руководителя или члена компании. */
  readonly manager: string;
  readonly customer?: string;
  /** Срок, день в виде ГГГГ-ММ-ДД. */
  readonly due?: string;
  /** День заведения, мс; им же датированы все записи. Нет — день сборки. */
  readonly since?: Timestamp;
};

/** Что проекту нужно знать о компаниях примеров. */
type Company = {
  readonly polisId: string;
  readonly leader: { readonly personId: string };
  readonly members?: readonly { readonly personId: string }[];
};

const badExample = (project: string, reason: string) =>
  new Error(`open-polis: негодный пример проекта «${project}»: ${reason}`);

/** Примеры → то, что лежало бы у сервиса: проекты с историей. */
export class ProjectExamples {
  readonly projects: readonly ProjectAr[];

  /** Негодный пример — исключение (ошибка сборки, ERR-01). */
  constructor(
    examples: readonly ProjectExample[],
    companies: readonly Company[],
    now: Timestamp,
  ) {
    const projects: ProjectAr[] = [];
    for (const raw of examples) {
      const example = ProjectExamples.parse(raw);
      const company = ProjectExamples.companyOf(example, companies);
      ProjectExamples.checkFree(example, projects);
      const at = example.since ?? now;
      projects.push(ProjectExamples.create(example, company, at));
    }
    this.projects = projects;
  }

  private static parse(raw: ProjectExample): Example {
    const parsed = v.safeParse(Example, raw);
    if (parsed.success) return parsed.output;
    const reasons = parsed.issues.map(
      (issue) => `${v.getDotPath(issue)} — ${IssueText.of(Example, issue)}`,
    );
    throw badExample(raw.name, reasons.join('; '));
  }

  private static companyOf(
    { name, polisId, manager }: Example,
    companies: readonly Company[],
  ): Company {
    const company = companies.find((known) => known.polisId === polisId);
    if (!company) throw badExample(name, 'polisId — такой компании нет');
    const { leader, members = [] } = company;
    if ([leader, ...members].every((one) => one.personId !== manager)) {
      const { code } = ProjectErrors.MANAGER_NOT_MEMBER;
      throw badExample(name, `manager — ${code}`);
    }
    return company;
  }

  private static checkFree(
    { projectId, polisId, name }: Example,
    projects: readonly ProjectAr[],
  ): void {
    if (projects.some((project) => project.uuid === projectId)) {
      throw badExample(name, 'projectId — уже у другого проекта');
    }
    const taken = projects.some(
      (project) => project.polisId === polisId && project.hasHeldName(name),
    );
    if (taken) {
      throw badExample(name, `name — ${ProjectErrors.NAME_TAKEN.code}`);
    }
  }

  private static create(
    example: Example,
    { leader }: Company,
    at: Timestamp,
  ): ProjectAr {
    const { projectId, manager, since: _, ...content } = example;
    const input = { uuid: projectId, ...content, managerId: manager };
    const res = ProjectAr.create(input, leader.personId, at);
    // Отказывать `create` нечем: тип ошибки — `never`.
    return res.ok ? res.value : res.error;
  }
}
