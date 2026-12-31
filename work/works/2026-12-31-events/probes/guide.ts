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
  type OutputOf,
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
import { consumer } from '../../../../connect/src/consumer.fixture';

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

// — Сверка: задачи открыты и закрыты по гайду, и она ничего не меняет.

type ActivityView = OutputOf<typeof GetActivityUcDef>;
type Rule = (person: ActivityView['people'][number]) => number | undefined;
const WAITED = ['invited', 'taken', 'again'];
const ON_TAKEN = 'гайд, задача с «взял»';
/** Последнее «сделал» или «отказался» и миг первой отметки после него. */
const waitOf = ({ marks }: Parameters<Rule>[0]) => {
  const ended = marks.findLastIndex(
    (mark) => mark.state === 'done' || mark.state === 'declined',
  );
  return { ended, first: marks[ended + 1]?.at };
};
/** Ждут ли человека, и с какого мига: `undefined` — в список не берём. */
const RULES: Record<string, Rule> = {
  'since человека, все подряд': ({ since }) => since,
  'since человека, только кого ждут': ({ state, since }) =>
    WAITED.includes(state) ? since : undefined,
  'последнее again или приглашение': ({ state, marks, invitedAt }) =>
    WAITED.includes(state)
      ? (marks.findLast((mark) => mark.state === 'again')?.at ??
        invitedAt ??
        marks[0]?.at)
      : undefined,
  гайд: (person) => {
    const { ended, first } = waitOf(person);
    if (!WAITED.includes(person.state)) return undefined;
    return ended < 0 ? (person.invitedAt ?? first) : first;
  },
  [ON_TAKEN]: (person) =>
    ['taken', 'again'].includes(person.state)
      ? waitOf(person).first
      : undefined,
};

type Task = { app?: { key: string; since?: number } };
const TASK = 'shop.inspect';
const as = { code: 'peer', label: 'сосед' };

/** Все случаи по одному правилу; ответ — что сверка сделала лишнего. `atOnce` — задача с приглашения. */
async function reconcile(rule: Rule, atOnce: boolean): Promise<string[]> {
  const shop = consumer(source);
  let now = Date.UTC(2026, 11, 31);
  const tick = () => {
    now += 60_000;
    shop.setNow(now);
  };
  const say = async <T>(module: string, uc: string, input: object) =>
    expectOk(await shop.alone(module, uc, input)) as T;
  const open = (id: string, person: string, since: number) =>
    say('projects', 'openAppTask', {
      ...{ kind: TASK, key: `${id}:${person}`, text: 'Проверь', refs: {} },
      ...{ personIds: [person], polisId, since },
    });
  const end = (id: string, person: string, outcome: string) =>
    say('projects', 'closeAppTask', {
      ...{ kind: TASK, key: `${id}:${person}`, outcome },
    });
  const tasks = () =>
    say<Task[]>('projects', 'listAppTasks', { app: source.app, kind: TASK });

  /** Задание `connect-app-sync.md`: `closePast`, потом `syncAppTasks`. */
  const sync = async () => {
    const items: { key: string; since: number }[] = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page: { items: ActivityView[]; next?: number } = await say(
        ...['activities', 'listActivities'],
        { app: source.app, open: true, limit: 1, offset },
      );
      for (const { activityId: id, polisId, people } of page.items) {
        for (const person of people) {
          const since = rule(person);
          if (since === undefined) continue;
          const { personId } = person;
          const row = { key: `${id}:${personId}`, text: 'Проверь', refs: {} };
          items.push({ ...row, ...{ personIds: [personId], polisId, since } });
        }
      }
      offset = page.next;
    }
    const waits = new Map(items.map(({ key, since }) => [key, since]));
    let past = 0;
    for (const { app } of await tasks()) {
      const since = app && waits.get(app.key);
      if (!app || since === undefined || since === app.since) continue;
      await say('projects', 'closeAppTask', {
        ...{ kind: TASK, key: app.key, outcome: 'done' },
      });
      past += 1;
    }
    const done = await say<{ opened: number; closed: number }>(
      ...['projects', 'syncAppTasks'],
      { kind: TASK, items },
    );
    return { past, opened: done.opened, closed: done.closed };
  };

  const extra: string[] = [];
  const check = async (what: string) => {
    const before = await tasks();
    const { past, opened, closed } = await sync();
    if (past + opened + closed > 0 || !Bun.deepEquals(before, await tasks())) {
      const did = `сменила ${past}, открыла ${opened}, закрыла ${closed}`;
      extra.push(`${what}: ${did}`);
    }
  };
  const start = async (id: string, people: string[]) => {
    tick();
    const { openedAt } = await say<{ openedAt: number }>(
      ...['activities', 'openActivity'],
      {
        ...{ activityId: id, about: { kind: 'project', id: projectId } },
        ...{ kind: 'inspection', title: 'Проверить' },
        people: people.map((personId) => ({ personId, as })),
      },
    );
    if (!atOnce) return;
    for (const person of people) await open(id, person, openedAt);
  };
  /** Отметка и задача к ней — как велит «Отметить». */
  const mark = async (id: string, person: string, state: string) => {
    tick();
    const known = (await tasks()).some(
      ({ app }) => app?.key === `${id}:${person}`,
    );
    const { since } = await say<{ since: number }>(
      ...['activities', 'markActivity'],
      { activityId: id, personId: person, state, as },
    );
    if (state === 'done') await end(id, person, 'done');
    else if (state === 'declined') await end(id, person, 'cancelled');
    else if (!known) await open(id, person, since);
  };

  const [one, two] = [testUuid('one'), testUuid('two')];
  const cases: [string, string[]][] = [
    ['приглашён', []],
    ['взял', ['taken']],
    ['сделал', ['taken', 'done']],
    ['отказался', ['declined']],
    ['снова', ['taken', 'done', 'again']],
    ['снова и взял', ['taken', 'done', 'again', 'taken']],
    ['снова, сделал, снова', ['done', 'again', 'done', 'again']],
    ['отказался, потом взял', ['declined', 'taken']],
    ['снова, отказался, взял', ['done', 'again', 'declined', 'taken']],
  ];
  const guests: [string, string[]][] = [
    ['незваный взял', ['taken']],
    ['незваный сделал', ['taken', 'done']],
    ['незваного просят снова', ['done', 'again']],
  ];
  await start(two, []);
  await start(
    one,
    cases.map(([name]) => testUuid(name)),
  );
  await check('начало');
  for (const [name, states] of [...cases, ...guests]) {
    for (const state of states) {
      await mark(one, testUuid(name), state);
      await check(`${name} — ${state}`);
    }
  }
  tick();
  await say('activities', 'inviteToActivity', {
    ...{ activityId: two, people: [{ personId, as }] },
  });
  const late = await say<ActivityView>('activities', 'getActivity', {
    activityId: two,
  });
  if (atOnce) await open(two, personId, late.people[0]?.since ?? 0);
  await check('дозванный');
  await mark(two, personId, 'taken');
  await check('дозванный — taken');
  return extra;
}

for (const [name, rule] of Object.entries(RULES)) {
  const extra = await reconcile(rule, name !== ON_TAKEN);
  console.log(`\n«${name}» — лишнего ${extra.length}`);
  for (const line of extra) console.log(`  ${line}`);
  if (name.startsWith('гайд') !== (extra.length === 0)) {
    throw new Error(`не то, чего ждали: ${name}`);
  }
}

// — База пропала: тот же вызов заводит мероприятие другим мигом (`restore.md`).
const openedAt = async (now: number) => {
  const shop = consumer(source);
  shop.setNow(now);
  const input = {
    ...{ activityId, about: { kind: 'project', id: projectId } },
    ...{ kind: 'inspection', title: 'Проверить' },
  };
  const res = await shop.alone('activities', 'openActivity', input);
  return (expectOk(res) as { openedAt: number }).openedAt;
};
const day = Date.UTC(2026, 11, 31);
const [was, again] = [await openedAt(day), await openedAt(day + 60_000)];
if (was === again) throw new Error('openedAt прежний');
console.log('\nповтор на пустой базе — openedAt новый');
