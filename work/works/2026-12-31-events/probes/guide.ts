/**
 * Проба фазы 4: примеры гайда `connect-activities.md` собираются и работают.
 * Код примеров — ниже, слово в слово: разошёлся с гайдом — проба падает.
 *
 *   bun work/works/2026-12-31-events/probes/guide.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  allowAll,
  type Caller,
  F,
  type Identified,
  ModuleDef,
  ok,
  UseCaseDef,
  UserCaller,
} from 'dmg-core';
import {
  ApiApp,
  type ModuleDeps,
  ModuleFromDef,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  expectOk,
  testAppContext,
  testTrace,
  testUuid,
} from 'dmg-core/testing';
import {
  ActivitiesModuleDef,
  CountActivitiesUcDef,
  GetActivityUcDef,
  MarkActivityUcDef,
  OpenActivityUcDef,
} from 'open-polis/activities';
import {
  activities,
  company,
  type OpenPolisSource,
  polis,
  project,
  projects,
} from 'open-polis/connect';
import { PolisModuleDef } from 'open-polis/polis';
import {
  ListAppTasksUcDef,
  OpenAppTaskUcDef,
  ProjectsModuleDef,
} from 'open-polis/projects';

const ROOT = join(import.meta.dir, '../../../..');
const [anna, personId, polisId, projectId, activityId] = [
  testUuid('anna'),
  testUuid('boris'),
  testUuid('polis'),
  testUuid('project'),
  testUuid('activity'),
];
const personIds = [personId];

const calls = [
  OpenActivityUcDef,
  MarkActivityUcDef,
  CountActivitiesUcDef,
  GetActivityUcDef,
  OpenAppTaskUcDef,
  ListAppTasksUcDef,
];
const InspectUcDef = UseCaseDef.define({
  ...{ name: 'inspect', label: 'Проверить', type: 'command' },
  description: 'Примеры гайда подряд.',
  aggregate: ProjectsModuleDef.aggregates[0],
  callers: ['user'],
  ...{ policy: allowAll, calls },
  input: F.string('Ничего'),
  output: F.string('Что вышло'),
  errors: [...calls.flatMap(({ errors }) => errors)],
});
const ShopModuleDef = ModuleDef.define({
  ...{ name: 'shop', label: 'Магазин', description: 'Пример.' },
  dependsOn: [PolisModuleDef, ProjectsModuleDef, ActivitiesModuleDef],
  ...{ aggregates: [], useCases: [InspectUcDef], reactions: [], jobs: [] },
});

class InspectUc extends UseCaseFromDef<
  typeof InspectUcDef,
  ModuleDeps,
  object,
  Identified
> {
  constructor(deps: ModuleDeps, module: typeof ShopModuleDef) {
    super(InspectUcDef, deps, module);
  }

  protected async load() {
    return ok({});
  }

  protected async execute(
    _said: string,
    _: object,
    _uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore format: текст примера — как в гайде
    const peer = { code: 'peer', label: 'сосед по мастерской' };
    // biome-ignore format: текст примера — как в гайде
    const opened = await this.call(OpenActivityUcDef, {
      activityId,                                  // выведен из повода
      about: { kind: 'project', id: projectId },   // или { kind: 'task', id: taskId }
      kind: 'inspection',
      title: 'Проверить стол перед отправкой',
      people: [{ personId, as: peer }],
    }, caller, trace);
    if (!opened.ok) return opened;

    // biome-ignore format: текст примера — как в гайде
    const task = await this.call(OpenAppTaskUcDef, {
      kind: 'shop.inspect', key: `${activityId}:${personId}`, text: 'Проверь стол', refs: { activityId },
      personIds: [personId], polisId, since: opened.value.openedAt,
    }, caller, trace);
    if (!task.ok) return task;

    // biome-ignore format: текст примера — как в гайде
    const marked = await this.call(MarkActivityUcDef, {
      activityId, personId, state: 'done',
      answer: { code: 'fine', label: 'Можно отправлять' },
    }, caller, trace);
    if (!marked.ok) return marked;

    // biome-ignore format: текст примера — как в гайде
    const counted = await this.call(CountActivitiesUcDef, { personIds, kinds: ['inspection'] }, caller, trace);
    if (!counted.ok) return counted;
    const seen = {
      ...{ opened: opened.value, marked: marked.value },
      ...{ task: task.value, counted: counted.value },
    };
    return ok(JSON.stringify(seen, null, 1));
  }
}

/** Код без пояснений и пробелов: перенос строки и отступ значения не имеют. */
const bare = (code: string) =>
  code.replaceAll(/\/\/.*$/gm, '').replaceAll(/\s+/g, '');
const guide = readFileSync(join(ROOT, 'docs/guides/connect-activities.md'));
const own = bare(readFileSync(import.meta.path, 'utf8'));
const blocks = [...`${guide}`.matchAll(/^```ts\n([\s\S]*?)^```/gm)];
for (const [, block = ''] of blocks) {
  // Пример сверяем по кускам: между ними проба проверяет ответы.
  for (const part of block.split('\n\n')) {
    if (!own.includes(bare(part))) throw new Error(`нет в пробе:\n${part}`);
  }
}
console.log(`примеров в гайде — ${blocks.length}, все в пробе`);

const source: OpenPolisSource = {
  companies: [
    company({
      ...{ polisId, name: 'Мастерская', ownerApp: 'open-school' },
      leader: { personId: anna, name: 'Анна' },
      members: [{ personId, name: 'Борис', voice: true }],
    }),
  ],
  projects: [
    project({
      ...{ projectId, polisId, name: 'Стол', result: 'Стол у заказчика' },
      manager: anna,
    }),
  ],
  app: 'open-school',
};
const { app } = testAppContext({ mode: 'test' });
const api = new ApiApp<Identified>(app, [
  polis(source),
  projects(source),
  activities(source),
  {
    def: ShopModuleDef,
    create: (deps: ModuleDeps) =>
      new ModuleFromDef<typeof ShopModuleDef, ModuleDeps, Identified>(
        ShopModuleDef,
        { useCases: { inspect: InspectUc }, reactions: {}, jobs: {} },
        deps,
      ),
  },
]);
const by = new UserCaller<Identified>({ uuid: anna });
const run = () =>
  api.dispatch(ShopModuleDef, InspectUcDef.command('x'), by, testTrace());
console.log(expectOk(await run()));
console.log('повтор', expectOk(await run()));
