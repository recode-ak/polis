import { WorkText } from '@polis/domain/artifacts/contract';
import { GetWorkUcDef, WorkAr } from '@polis/domain/labor';
import { TextFields } from '@polis/kernel';
import { F, type Timestamp } from 'dmg-core';
import * as v from 'valibot';

const EXTRA = 'поля нет либо оно лишнее';
const MINUTE = 60_000;

const NOT_MINUTES = 'Нужно целое число минут, не меньше нуля';

const Example = v.strictObject(
  {
    workId: GetWorkUcDef.input.entries.workId,
    person: F.uuid('человека'),
    at: F.timestamp('начала работы'),
    minutes: v.pipe(
      v.number(NOT_MINUTES),
      v.integer(NOT_MINUTES),
      v.minValue(0, NOT_MINUTES),
    ),
    topic: TextFields.line('Тема'),
    phrase: TextFields.line('Что изменилось'),
    blocker: v.optional(TextFields.line('Что мешает')),
    stage: v.optional(F.int('Номер стадии')),
  },
  EXTRA,
);

type Example = v.InferOutput<typeof Example>;

/** Запись работы для разработки и тестов приложения. */
export type WorkExample = {
  readonly workId: string;
  /** Кто работал: `personId` руководителя или члена компании. */
  readonly person: string;
  /** Начало работы, мс. */
  readonly at: Timestamp;
  /** Сколько минут работал агент. */
  readonly minutes: number;
  readonly topic: string;
  readonly phrase: string;
  readonly blocker?: string;
  /** Номер стадии проекта; нет — «без стадии». */
  readonly stage?: number;
};

/** Проект с записями — то, что записям нужно о нём знать. */
export type ProjectWorkExamples = {
  readonly projectId: string;
  readonly name: string;
  /** Кто мог работать: руководитель и члены компании. */
  readonly people: readonly string[];
  /** Стадии плана по порядку: начинали ли её. */
  readonly stages: readonly boolean[];
  readonly work: readonly WorkExample[];
};

const badExample = (project: string, reason: string) =>
  new Error(`open-polis: негодный пример записи «${project}»: ${reason}`);

/** Примеры → то, что лежало бы у «Труда»: записи работы. */
export class WorkExamples {
  readonly works: readonly WorkAr[];

  /** Негодный пример — исключение (ошибка сборки, ERR-01). */
  constructor(projects: readonly ProjectWorkExamples[]) {
    const works: WorkAr[] = [];
    for (const project of projects) {
      for (const raw of project.work) {
        const example = WorkExamples.parse(raw, project.name);
        WorkExamples.check(example, project, works);
        works.push(WorkExamples.record(example, project.projectId));
      }
    }
    this.works = works;
  }

  private static parse(raw: WorkExample, project: string): Example {
    const parsed = v.safeParse(Example, raw);
    if (parsed.success) return parsed.output;
    const reasons = parsed.issues.map(
      (issue) => `${v.getDotPath(issue)} — ${issue.message}`,
    );
    throw badExample(project, reasons.join('; '));
  }

  private static check(
    example: Example,
    { name, people, stages }: ProjectWorkExamples,
    works: readonly WorkAr[],
  ): void {
    const { workId, person, stage } = example;
    if (works.some((work) => work.uuid === workId)) {
      throw badExample(name, 'workId — уже у другой записи');
    }
    if (!people.includes(person)) {
      throw badExample(name, 'person — не член компании');
    }
    if (stage !== undefined) {
      const started = stages[stage - 1];
      if (started === undefined) {
        throw badExample(name, 'stage — такой стадии в плане нет');
      }
      if (!started) throw badExample(name, 'stage — эту стадию не начинали');
    }
    WorkExamples.checkWords(example, name);
  }

  /** Пределы и пробелы — те, с какими слова записывает сервис. */
  private static checkWords(
    { topic, phrase, blocker }: Example,
    name: string,
  ): void {
    const words = { topic, phrase, blocker };
    const written = WorkText.from(words);
    for (const field of ['topic', 'phrase', 'blocker'] as const) {
      if (written.ok && written.value[field] === words[field]) continue;
      throw badExample(
        name,
        `${field} — сервис так не запишет: длиннее его предела либо пробелы не одиночные обычные`,
      );
    }
  }

  /**
   * Один ход с репликой человека: его время «Труд» считает по своему правилу.
   * Когда разобрано и записано — в момент конца работы.
   */
  private static record(example: Example, projectId: string): WorkAr {
    const { workId, person, at, minutes, stage, ...text } = example;
    const endedAt = at + minutes * MINUTE;
    const created = WorkAr.create(
      {
        uuid: workId,
        sessionId: workId,
        personId: person,
        projectId,
        agent: 'claude-code',
        turns: [{ startedAt: at, endedAt, reply: 'human' }],
        parsedAt: endedAt,
        model: 'пример',
        text,
        cut: [],
        stage,
      },
      endedAt,
    );
    // Отказывать `create` нечем: тип ошибки — `never`.
    return created.ok ? created.value : created.error;
  }
}
