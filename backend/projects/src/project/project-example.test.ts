import { describe, expect, it } from 'bun:test';
import type { ProjectAr } from '@polis/domain/projects';
import { testUuid } from 'dmg-core/testing';
import { type ProjectExample, ProjectExamples } from './project-example';

const POLIS = testUuid('polis');
const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const NOW = Date.UTC(2027, 0, 1);
const SINCE = Date.UTC(2026, 5, 1);

const workshop = {
  polisId: POLIS,
  leader: { personId: ANNA },
  members: [{ personId: BORIS }],
};
const bakery = { polisId: testUuid('bakery'), leader: { personId: BORIS } };

const minimal: ProjectExample = {
  projectId: testUuid('site'),
  polisId: POLIS,
  name: 'Сайт',
  result: 'Заказы приходят с сайта',
  manager: BORIS,
};
const read = (...examples: ProjectExample[]) =>
  new ProjectExamples(examples, [workshop, bakery], NOW);

/** Что записано о проекте: вид, кто и когда. */
const recorded = (project?: ProjectAr) =>
  project
    ?.pullEvents()
    .map(({ name, payload }) => [
      name.split('.').at(-1),
      ...('no' in payload ? [payload.by, payload.at] : []),
    ]);

describe('ProjectExamples: пример → проект', () => {
  it('только обязательное — открытый проект, заведён руководителем компании в день сборки', () => {
    const [project] = read(minimal).projects;

    expect(project?.details()).toMatchObject({
      projectId: minimal.projectId,
      polisId: POLIS,
      name: 'Сайт',
      managerId: BORIS,
      since: NOW,
      state: 'open',
    });
    expect(recorded(project)).toEqual([['created', ANNA, NOW]]);
  });

  it('заказчик, срок и день заведения — названные', () => {
    const [project] = read({
      ...minimal,
      customer: 'Частная клиника',
      due: '2027-06-01',
      since: SINCE,
    }).projects;

    expect(project?.details()).toMatchObject({
      since: SINCE,
      customer: 'Частная клиника',
      due: '2027-06-01',
    });
    expect(recorded(project)).toEqual([['created', ANNA, SINCE]]);
  });

  it('руководитель компании ведёт и сам; разные имена в компании и одно в разных — можно', () => {
    const other = {
      ...minimal,
      projectId: testUuid('second'),
      polisId: bakery.polisId,
    };
    const shop = { ...minimal, projectId: testUuid('shop'), name: 'Касса' };

    const { projects } = read({ ...minimal, manager: ANNA }, other, shop);

    expect(projects.map((project) => project.name)).toEqual([
      'Сайт',
      'Сайт',
      'Касса',
    ]);
  });

  it.each<[string, object, RegExp]>([
    ['поля нет', { result: undefined }, /«Сайт»: result —/],
    ['поле лишнее', { owner: BORIS }, /«Сайт»: owner —/],
    ['имя пустое', { name: '  ' }, /name —/],
    ['uuid не тот', { projectId: 'p-1' }, /«Сайт»: projectId —/],
    ['день не тот', { due: 'в июне' }, /due — Нужен день в виде ГГГГ-ММ-ДД/],
    [
      'дня нет в календаре',
      { due: '2027-02-30' },
      /due — Такого дня нет в календаре/,
    ],
    [
      'текст длиннее предела',
      { result: 'я'.repeat(4001) },
      /result — Слишком длинно: можно до 4000 знаков/,
    ],
    ['стадии: их больше нет', { stages: [] }, /«Сайт»: stages —/],
    ['компании нет', { polisId: testUuid('nowhere') }, /«Сайт»: polisId —/],
    [
      'руководитель проекта не в компании',
      { manager: VERA },
      /«Сайт»: manager —/,
    ],
  ])('%s — исключение с именем и полем', (_, broken, message) => {
    const example = { ...minimal, ...broken } as ProjectExample;

    expect(() => read(example)).toThrow(message);
    expect(() => read(example)).toThrow('open-polis: негодный пример проекта');
  });

  it.each<[string, Partial<ProjectExample>, RegExp]>([
    ['projectId занят', { name: 'Другой' }, /projectId —/],
    [
      'имя в компании занято',
      { projectId: testUuid('second'), name: 'сайт' },
      /name — PROJECT_NAME_TAKEN/,
    ],
  ])('%s — отказ', (_, second, message) => {
    expect(() => read(minimal, { ...minimal, ...second })).toThrow(message);
  });
});
