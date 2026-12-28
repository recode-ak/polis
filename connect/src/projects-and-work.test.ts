import { describe, expect, it } from 'bun:test';
import { HistoryModuleDef as InnerHistoryDef } from '@polis/domain/history/contract';
import { LaborModuleDef as InnerLaborDef } from '@polis/domain/labor/contract';
import { ProjectsModuleDef as InnerProjectsDef } from '@polis/domain/projects/contract';
import { ReportsModuleDef as InnerReportsDef } from '@polis/domain/reports/contract';
import { expectErr, expectOk, TEST_NOW, testUuid } from 'dmg-core/testing';
import { consumer } from './consumer.fixture';
import { HistoryModuleDef } from './history';
import { type CompaniesSource, company, project } from './index';
import { LaborModuleDef } from './labor';
import { ProjectsModuleDef } from './projects';
import { ReportsModuleDef } from './reports';

// Приложение на проектах и работе в памяти. Что пример значит — тесты примеров
// в `backend/projects` и `backend/labor`, поведение операций — там же.

const POLIS = testUuid('polis');
const [ANNA, BORIS] = [testUuid(1), testUuid(2)];
const SITE = testUuid('site');
const [FORM, PAY] = [testUuid('form'), testUuid('pay')];
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const companies = [
  company({
    polisId: POLIS,
    name: 'Мастерская',
    leader: { personId: ANNA, name: 'Анна' },
    members: [{ personId: BORIS, name: 'Борис', voice: true }],
  }),
];
const site = project({
  projectId: SITE,
  polisId: POLIS,
  name: 'Сайт',
  result: 'Заказы приходят с сайта',
  manager: BORIS,
  stages: [
    {
      name: 'Форма заказа',
      result: 'Заказ приходит письмом',
      check: 'Отправить пробный',
      state: 'started',
    },
  ],
  work: [
    {
      workId: FORM,
      person: BORIS,
      at: TEST_NOW - 3 * HOUR,
      minutes: 40,
      topic: 'Форма заказа',
      phrase: 'Форма отправляет заказ',
      stage: 1,
    },
    {
      workId: PAY,
      person: ANNA,
      at: TEST_NOW - HOUR,
      minutes: 10,
      topic: 'Оплата',
      phrase: 'Выбрали, кто принимает оплату',
      blocker: 'Нет договора с банком',
    },
  ],
});
const source = { companies, projects: [site] };

const boris = { personId: BORIS, name: 'Борис' };
const stageOne = { stage: 1, name: 'Форма заказа' };

describe('open-polis/projects, /labor, /reports и /history — договоры', () => {
  it.each([
    {
      def: ProjectsModuleDef,
      inner: InnerProjectsDef,
      needs: ['polis'],
      closed: [
        'transferProject',
        'listOpenProjects',
        'listDeals',
        'listDoneTasks',
      ],
    },
    {
      def: LaborModuleDef,
      inner: InnerLaborDef,
      needs: ['polis', 'projects'],
      closed: ['hideWork', 'listDoneWork'],
    },
    {
      def: ReportsModuleDef,
      inner: InnerReportsDef,
      needs: ['polis', 'projects'],
      closed: [],
    },
    { def: HistoryModuleDef, inner: InnerHistoryDef, needs: [], closed: [] },
  ])(
    'внешний модуль: никого не зовёт, с экрана — $needs; закрыто — $closed',
    ({ def, inner, needs, closed }) => {
      const { external, dependsOn, useCases, jobs, reactions } = def;

      // Отказы соседа называют его в `dependsOn`: иначе ARC-04 у приложения.
      expect(dependsOn.map(({ name }) => String(name))).toEqual([...needs]);
      expect({ external, jobs, reactions }).toEqual({
        external: true,
        jobs: [],
        reactions: [],
      });
      const open = inner.useCases
        .map(({ name }) => String(name))
        .filter((name) => !closed.some((one) => one === name));
      expect(useCases.map(({ name }) => String(name)).sort()).toEqual(
        open.sort(),
      );
      for (const uc of useCases) {
        expect(uc).toMatchObject({ visible: true, calls: [] });
      }
    },
  );

  it('договор «Проектов» говорит, чем проект отличить от цели', () => {
    expect(ProjectsModuleDef.description).toContain(
      'Дело с `ownPolisId` — проект',
    );
  });
});

describe('projects({ companies, projects }) — в памяти', () => {
  it('гость читает проект, список и историю', async () => {
    const app = consumer(source);

    const found = expectOk(await app.project(SITE));
    const [listed, ...others] = expectOk(await app.projects(POLIS));
    const { records } = expectOk(await app.history(SITE));

    expect(found).toMatchObject({
      name: 'Сайт',
      polis: { polisId: POLIS, name: 'Мастерская' },
      manager: boris,
      managerLeft: false,
      state: 'open',
      since: TEST_NOW,
      stages: [{ stage: 1, state: 'started' }],
    });
    expect(listed).toMatchObject({ projectId: SITE, manager: boris });
    expect(others).toEqual([]);
    expect(records.map(({ kind }) => kind)).toEqual([
      'created',
      'stageAdded',
      'stageStarted',
    ]);
    expect(app.logs).toEqual([]);
    expect(app.operations).toEqual([]);
  });

  it('сводка: темы с затором и стадией, время человека и агентов', async () => {
    const app = consumer(source);

    const summary = expectOk(await app.projectWork(SITE));

    expect(summary).toMatchObject({
      running: false,
      movedAt: TEST_NOW - HOUR + 10 * MINUTE,
      time: { human: 30 * MINUTE, agents: 25 * MINUTE, replies: 2 },
      people: [{ personId: ANNA, name: 'Анна' }, boris],
      late: 0,
    });
    expect(summary.topics).toMatchObject([
      {
        topic: 'Оплата',
        blocker: 'Нет договора с банком',
        works: [{ workId: PAY }],
      },
      { topic: 'Форма заказа', works: [{ workId: FORM, stage: stageOne }] },
    ]);
    app.setNow(TEST_NOW - HOUR + 20 * MINUTE);
    expect(expectOk(await app.projectWork(SITE)).running).toBe(true);
  });

  it('записи проекта, новые сверху, и одна целиком', async () => {
    const app = consumer(source);

    const list = expectOk(await app.works(SITE));
    const one = expectOk(await app.work(FORM));

    expect(list.map(({ workId, person }) => [workId, person.name])).toEqual([
      [PAY, 'Анна'],
      [FORM, 'Борис'],
    ]);
    expect(one).toMatchObject({
      project: { projectId: SITE, name: 'Сайт' },
      person: boris,
      stage: stageOne,
      time: { human: 15 * MINUTE, agents: 25 * MINUTE },
      text: { phrase: 'Форма отправляет заказ' },
    });
  });

  it('проектов в источнике нет — список пуст; нет проекта и записи — отказы', async () => {
    const app = consumer({ companies });

    expect(expectOk(await app.projects(POLIS))).toEqual([]);
    expectErr(await app.project(SITE), 'PROJECT_NOT_FOUND');
    expectErr(await app.projectWork(SITE), 'PROJECT_NOT_FOUND');
    expectErr(await app.works(SITE), 'PROJECT_NOT_FOUND');
    expectErr(await app.work(FORM), 'WORK_NOT_FOUND');
  });

  it('down — «недоступен» и проектам, и работе; починили — отвечают', async () => {
    const broken: CompaniesSource = { ...source, down: true };
    const app = consumer(broken);

    for (const [module, res] of [
      ['projects', await app.project(SITE)],
      ['labor', await app.works(SITE)],
    ] as const) {
      const { payload } = expectErr(res, 'SERVICE_UNAVAILABLE');
      expect(payload).toEqual({ service: module });
    }

    broken.down = false;
    expectOk(await app.project(SITE));
    expectOk(await app.works(SITE));
  });

  it('негодный пример проекта или записи — отказ сборки, поле названо', () => {
    const stranger = { ...site, manager: testUuid(9) };
    expect(() => consumer({ companies, projects: [stranger] })).toThrow(
      'open-polis: негодный пример проекта «Сайт»: manager',
    );
    // Стадия в плане одна: второй нет.
    const [first] = site.work ?? [];
    const work = [{ ...first, stage: 2 }] as typeof site.work;
    expect(() =>
      consumer({ companies, projects: [{ ...site, work }] }),
    ).toThrow('open-polis: негодный пример записи «Сайт»: stage — такой');
  });

  it.each(['next' as const, undefined])(
    'запись по стадии, которую не начинали (state: %p), — отказ сборки',
    (state) => {
      const [first] = site.stages ?? [];
      const stages = [{ ...first, state }] as typeof site.stages;
      expect(() =>
        consumer({ companies, projects: [{ ...site, stages }] }),
      ).toThrow('open-polis: негодный пример записи «Сайт»: stage — эту');
    },
  );
});
